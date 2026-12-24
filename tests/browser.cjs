// Run against wrangler dev --local on a clean loopback port. External requests are blocked.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'), {execFileSync}=require('node:child_process');
const base='http://127.0.0.1:8796';
const shots=process.env.SHOTS;
const read=file=>fs.readFileSync(file,'utf8');
const errors=[];
const google='https://www.googletagmanager.com';
async function start(engine,width,{mock=true,ads=false,old=false,js=true,query=''}={}){
  const page=await engine.newPage({viewport:{width,height:width>700?900:844},reducedMotion:'reduce',javaScriptEnabled:js});
  page.setDefaultTimeout(4800);
  const state={page,posts:[],tags:[],mode:'success'};
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===google){
      state.tags.push(url.href);
      return route.fulfill({contentType:'text/javascript',body:'/* No external traffic in tests */'});
    }
    if(url.origin!==base)return route.abort();
    const file=url.pathname.slice(1)||'index.html';
    if(old&&['index.html','other-half.css','other-half.js'].includes(file)){
      return route.fulfill({contentType:file.endsWith('js')?'application/javascript':file.endsWith('css')?'text/css':'text/html',
        body:execFileSync('git',['show','344ddc4:'+file],{encoding:'utf8'})});
    }
    if(ads&&file==='enquiry.js')return route.fulfill({contentType:'application/javascript',body:read(file).replace("adsDestination = ''","adsDestination = 'AW-123456789/mock_1'")});
    if(file==='api/enquiry'){
      const data=req.postDataJSON();
      state.posts.push(data);
      if(!mock)return route.continue();
      if(state.mode==='offline')return route.abort();
      if(state.mode==='delay')await new Promise(resolve=>{state.finish=resolve;state.ready();});
      if(state.mode==='closed')return route.fulfill({status:503,json:{closed:true}});
      if(state.mode==='bad')return route.fulfill({json:{accepted:true,id:'wrong'}});
      if(typeof state.mode==='number')return route.fulfill({status:state.mode,json:{uncertain:true}});
      return route.fulfill({json:{accepted:true,id:data.id}});
    }
    return route.continue();
  });
  await page.goto(base+'/'+query+'#contact',{waitUntil:'load'});
  await page.evaluate(()=>document.fonts.ready);
  return state;
}
async function visual(engine,width,opts,key){
  const {page}=await start(engine,width,opts);
  const contact=page.locator('#contact');
  assert.ok(await contact.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await contact.screenshot({path:shots+'/'+key+width+'.png',animations:'disabled'});
  if(!opts.old){
    assert.ok(await page.isVisible('#prompt'));
    await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const result=await page.evaluate(async()=> (await axe.run('#contact',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
    console.log(key,width,'WCAG violations',JSON.stringify(result));
    if(result.length)errors.push(JSON.stringify(result));
  }
  await page.close();
}
async function testFlow(engine){
  const {page,posts,tags}=await start(engine,390,{mock:false,query:'?gclid=mock'});
  assert.ok(await page.locator('#measure-option').isHidden());
  await page.click('#send');
  assert.ok(await page.locator('#draft:focus').count());
  assert.equal(await page.getAttribute('#draft','aria-describedby'),'draft-hint send-error');
  await page.click('[data-route="quotes"]');
  assert.match(await page.inputValue('#draft'),/quote/i);
  await page.fill('#draft','Keep this synthetic test message');
  await page.click('[data-route="bookings"]');
  assert.equal(await page.inputValue('#draft'),'Keep this synthetic test message');
  await page.fill('#reply','bad');
  await page.click('#send');
  assert.equal(posts.length,0);
  assert.ok(await page.locator('#reply:focus').count());
  await page.fill('#reply','example@example.invalid');
  await page.click('#send');
  await page.waitForSelector('#sent');
  assert.equal(posts.length,1);
  assert.equal(tags.length,0);
  assert.ok((await page.innerText('#reference')).includes(posts[0].id.slice(0,8)));
  assert.ok(!(await page.getAttribute('#email','href')).includes('synthetic'));
  if(shots)await page.locator('#contact').screenshot({path:shots+'/sent390.png'});
  await page.close();
  console.log('PASS validation, task draft, real local Worker + simulated mail, unconfigured Ads');
}
async function testAds(engine){
  for (const [query,checked] of [['',false],['?gbraid=mock',false],['?gclid=mock',true]]){
    const state=await start(engine,1440,{ads:true,query});
    const {page,tags,posts}=state;
    assert.equal(await page.isVisible('#measure-option'),Boolean(query));
    await page.fill('#draft','Test only, not a lead.');
    await page.fill('#reply','example@example.invalid');
    if(checked){
      state.delayed=new Promise(resolve=>{state.ready=resolve;});
      await page.check('#measure');
      for (const mode of [429,503,'closed','bad','offline']){
        state.mode=mode;
        await page.click('#send');
        await page.waitForSelector('#send-error');
        if(mode==='closed')assert.match(await page.innerText('#send-error'),/can’t send messages right now/);
        assert.equal(await page.inputValue('#draft'),'Test only, not a lead.');
        assert.equal(await page.inputValue('#reply'),'example@example.invalid');
        assert.equal(tags.length,0);
        assert.ok(await page.isHidden('#sent'));
      }
      state.mode='delay';
      await page.click('#send');
      await page.waitForSelector('#send[aria-disabled=true]');
      await page.evaluate(()=>document.querySelector('#enquiry').requestSubmit());
      await page.waitForFunction(()=>document.querySelector('#enquiry').getAttribute('aria-busy')==='true');
      assert.equal(tags.length,0);
      await state.delayed;
      state.finish();
    }else await page.click('#send');
    await page.waitForSelector('#sent');
    assert.equal(posts.length,checked?6:1);
    assert.equal(new Set(posts.map(p=>p.id)).size,1);
    assert.deepEqual(Object.keys(posts[0]).sort(),['email','id','message','website']);
    const queue=await page.evaluate(()=>Array.from(window.dataLayer||[],it=>Array.from(it)));
    if(checked){
      assert.deepEqual(queue.filter(e=>e[0]==='event'),[['event','conversion',{send_to:'AW-123456789/mock_1',transaction_id:posts[0].id}]]);
      assert.doesNotMatch(JSON.stringify(queue),/example.invalid|Test only/);
      assert.equal(tags.length,1);
    }else{
      assert.equal(tags.length,0);assert.equal(queue.length,0);
    }
    await page.close();
  }
  console.log('PASS organic, no consent, failures, duplicate submit, accepted event and privacy');
}
async function run(){
  const browser=await chromium.launch();
  try{
    if(process.argv.includes('--render')){
      for(const width of process.argv.includes('--mobile-only') ? [390] : [1440,390]){
        if(!process.argv.includes('--mobile-only')) await visual(browser,width,{old:true},'before');
        await visual(browser,width,{},'after');
      }
      await visual(browser,390,{ads:true,query:'?wbraid=mock'},'optin');
    }else{
      await testFlow(browser);
      await testAds(browser);
    }
  }finally{await browser.close();}
  if(!process.argv.includes('--render')){
    const safari=await webkit.launch();
    try{
      const {page}=await start(safari,320,{js:false});
      assert.ok(await page.isHidden('#enquiry'));
      assert.ok(await page.isVisible('#email'));
      assert.match(await page.getAttribute('#email','href'),/^mailto:nigel@halfspaces.co/);
      await page.close();
      const {page:p}=await start(safari,390);
      await p.fill('#draft','WebKit test');await p.fill('#reply','test@example.invalid');
      await p.click('#send');await p.waitForSelector('#sent');
      console.log('PASS WebKit mobile and no-JS direct email');
    }finally{await safari.close();}
  }
  assert.deepEqual(errors,[]);
}
run().catch(e=>{console.error(e);process.exitCode=1;});
