import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {EnquiryReceipt} from '../worker/enquiry.mjs';

const origin = 'https://halfspaces.co';
const fields = {id:crypto.randomUUID(), email:'team+orders@example.com', message:'Check orders & quotes <draft>.', website:''};
function fixture(send = async () => ({messageId:'test'})) {
  const mail = [], receipts = new Map();
  const env = {
    DAILY_LIMIT:20,
    MAIL:{send(m){ mail.push(m); return send(m); }},
    ENQUIRY_LIMIT:{limit: async () => ({success:true})},
    RECEIPTS:{
      idFromName:id=>id,
      get(id){
        if (!receipts.has(id)) {
          let queue = Promise.resolve();
          const storage = {
            async get(key){ return this.data?.[key]; }, async put(key,value){ this.data={...this.data,[key]:value}; },
            async setAlarm(t){ this.deadline=t; }, async deleteAll(){ delete this.data; }
          };
          const instance = new EnquiryReceipt({
            storage, blockConcurrencyWhile(fn){ return queue=queue.then(fn); }
          }, env);
          receipts.set(id, {storage,instance,fetch:(url,opts)=>instance.fetch(new Request(url,opts))});
        }
        return receipts.get(id);
      }
    }
  };
  const post = (data=fields, headers={}, method='POST')=>worker.fetch(new Request(origin+'/api/enquiry',{
    method,headers:{Origin:origin,'Content-Type':'application/json',...headers},
    body:method==='GET'?undefined:typeof data==='string'?data:JSON.stringify(data)
  }),env);
  return {env,mail,receipts,post};
}

test('simultaneous sends and lost-response retry share one accepted receipt',async()=>{
  const {mail,receipts,post}=fixture();
  const responses=await Promise.all([post(),post()]);
  responses.push(await post());
  for(const res of responses){
    assert.equal(res.status,200);
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.deepEqual(await res.json(),{accepted:true,id:fields.id});
  }
  assert.equal(mail.length,1);
  assert.equal(mail[0].replyTo,fields.email);
  assert.equal(mail[0].to,'nigel@halfspaces.co');
  assert.ok(mail[0].text.includes(fields.message));
  assert.equal(mail[0].html,undefined);
  const {storage,instance}=receipts.get(fields.id);
  assert.deepEqual(Object.keys(storage.data),['receipt']);
  assert.deepEqual(Object.keys(storage.data.receipt).sort(),['accepted','digest']);
  assert.ok(Math.abs(storage.deadline-Date.now()-86400000)<2000);
  assert.equal((await post({...fields,message:'changed'})).status,409);
  assert.equal(mail.length,1);
  await instance.alarm();
  assert.equal(storage.data,undefined);
});
test('reject invalid, empty, oversized and cross-origin input before creating receipts',async()=>{
  const {post,mail,receipts}=fixture();
  for (const invalid of [{message:' '},{email:'a@b.co\r\nBcc: a@b.co'},{email:'name@localhost'},{email:'t@b.co,other@b.co'},
    {id:'no'},{website:'spam'},{message:'x'.repeat(651)},{message:'hello\u0000'},{email:3}]) {
    assert.equal((await post({...fields,...invalid})).status,400);
  }
  for(const v of ['{','null',' '.repeat(8200)+JSON.stringify(fields)]) assert.equal((await post(v)).status,400);
  assert.equal((await post(fields,{Origin:'https://example.org'})).status,403);
  assert.equal((await post(fields,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await post(fields,{},'GET')).status,405);
  assert.equal(receipts.size+mail.length,0);
});
test('rate limit and missing binding fail closed',async()=>{
  const {env,mail,post}=fixture();
  env.ENQUIRY_LIMIT.limit=async()=>({success:false});
  assert.equal((await post()).status,429);
  delete env.ENQUIRY_LIMIT;
  assert.equal((await post()).status,503);
  assert.equal(mail.length,0);
});
test('missing mail ID or exception never produces a conversion or repeats uncertain mail',async()=>{
  for(const fn of [async()=>({}),async()=>{throw Error('private details');}]){
    const {post,mail}=fixture(fn);
    for(let n=0;n<2;n++){
      const res=await post();
      assert.equal(res.status,503);
      assert.deepEqual(await res.json(),{uncertain:true});
    }
    assert.equal(mail.length,1);
  }
});
test('independent enquiries keep distinct references and fixed recipients',async()=>{
  const {post,mail}=fixture();
  await post({...fields,to:'attacker@example.com',from:'other@example.org'});
  await post({...fields,id:crypto.randomUUID()});
  assert.equal(mail.length,2);
  assert.notEqual(mail[0].subject,mail[1].subject);
  assert.ok(mail.every(m=>m.to==='nigel@halfspaces.co' && m.from.email==='enquiries@mail.halfspaces.co' && m.from.name==='Halfspaces website'));
});
test('late mail acceptance after timeout is uncertain and never automatically resent',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let accept;
  const started=Promise.withResolvers();
  const {post,mail}=fixture(()=>new Promise(resolve=>{accept=resolve;started.resolve();}));
  const pending=post();
  await started.promise;
  t.mock.timers.tick(10001);
  const res=await pending;
  assert.equal(res.status,503);
  assert.deepEqual(await res.json(),{uncertain:true});
  accept({messageId:'late'});
  assert.equal((await post()).status,503);
  assert.equal(mail.length,1);
});
test('daily limit is exact under a burst, closes cleanly and keeps earlier receipts',async()=>{
  const {env,post,mail,receipts}=fixture();
  env.DAILY_LIMIT=3;
  const ids=Array.from({length:12},()=>crypto.randomUUID());
  const results=await Promise.all(ids.map(async id=>{const res=await post({...fields,id});return {id,status:res.status,body:await res.json()};}));
  assert.equal(mail.length,3);
  const refused=results.filter(r=>r.status!==200);
  assert.equal(refused.length,9);
  for(const r of refused){
    assert.equal(r.status,503);
    assert.deepEqual(r.body,{closed:true});
    assert.equal(receipts.get(r.id).storage.data,undefined);
  }
  const accepted=results.find(r=>r.status===200);
  assert.equal((await post({...fields,id:accepted.id})).status,200);
  assert.equal(mail.length,3);
  const day=[...receipts.keys()].find(k=>k.startsWith('day-'));
  assert.deepEqual(receipts.get(day).storage.data,{used:3});
});
test('a retry does not use up the daily limit and a missing limit fails closed',async()=>{
  const one=fixture(); one.env.DAILY_LIMIT=2;
  for(let n=0;n<4;n++) assert.equal((await one.post()).status,200);
  assert.equal((await one.post({...fields,id:crypto.randomUUID()})).status,200);
  assert.equal(one.mail.length,2);
  for(const limit of [undefined,0,'0','']){
    const off=fixture(); off.env.DAILY_LIMIT=limit;
    const res=await off.post();
    assert.equal(res.status,503);
    assert.equal(res.headers.get('x-content-type-options'),'nosniff');
    assert.deepEqual(await res.json(),{closed:true});
    assert.equal(off.mail.length,0);
  }
});
