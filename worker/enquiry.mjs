const inbox = 'nigel@halfspaces.co';
const sender = {name: 'Halfspaces website', email: 'enquiries@mail.halfspaces.co'};
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const address = /^[a-z\d!#$%&'*+/=?^_`{|}~.-]+@[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)+$/i;

function reply(status, fields = {}) {
  return Response.json(fields, {status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}});
}

async function readEnquiry(request) {
  const reader = request.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let bytes = 0, body = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 8192) { await reader.cancel(); return; }
    body += decoder.decode(value, {stream: true});
  }
  const {id, email, message, website} = JSON.parse(body + decoder.decode());
  if (website !== '' || typeof id !== 'string' || !uuid.test(id)) return;
  if (typeof email !== 'string' || email.length > 254 || !address.test(email)
      || email.startsWith('.') || email.includes('..') || email.includes('.@')
      || email.indexOf('@') > 64) return;
  if (typeof message !== 'string' || !message.trim() || message.length > 650 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message)) return;
  return {id, email, message: message.trim()};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (url.pathname !== '/api/enquiry' || url.search) return reply(404);
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('Origin') !== url.origin) return reply(403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return reply(415);
    let stage = 'rate-limit';
    try {
      const key = request.headers.get('CF-Connecting-IP') || 'local';
      if (!(await env.ENQUIRY_LIMIT.limit({key})).success) return reply(429);
      const data = await readEnquiry(request).catch(() => null);
      if (!data) return reply(400);
      stage = 'receipt';
      const receipt = env.RECEIPTS.get(env.RECEIPTS.idFromName(data.id));
      return await receipt.fetch('https://receipt.internal/submit', {
        method: 'POST', body: JSON.stringify(data)
      });
    } catch {
      console.error('enquiry', stage);
      return reply(503);
    }
  }
};

// A single writer per random submission ID. Only a digest and the outcome persist.
export class EnquiryReceipt {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/count') return this.count();
    const body = await request.text();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    const digest = Array.from(new Uint8Array(hash)).join('.');
    const {id, email, message} = JSON.parse(body);
    return this.ctx.blockConcurrencyWhile(async () => {
      const store = this.ctx.storage;
      const previous = await store.get('receipt');
      if (previous) {
        if (previous.digest !== digest) return reply(409);
        if (previous.accepted) return reply(200, {accepted: true, id});
        // A lost acknowledgement could mean mail already went out.
        return reply(503, {uncertain: true});
      }
      // The per-visitor limit is approximate. This count is exact and covers everyone.
      try {
        const day = 'day-' + new Date().toISOString().slice(0, 10);
        const count = this.env.RECEIPTS.get(this.env.RECEIPTS.idFromName(day));
        if (!(await count.fetch('https://receipt.internal/count', {method: 'POST'})).ok) {
          console.error('enquiry', 'daily-limit');
          return reply(503, {closed: true});
        }
      } catch {
        console.error('enquiry', 'daily-count');
        return reply(503, {closed: true});
      }
      await store.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
      await store.put('receipt', {digest, accepted: false});
      let timer;
      let stage = 'mail';
      try {
        const result = await Promise.race([
          this.env.MAIL.send({
            from: sender, to: inbox, replyTo: email,
            subject: 'Halfspaces enquiry [' + id.slice(0, 8) + ']',
            text: 'Reply to ' + email + '\n\n' + message + '\n\nReference ' + id
          }),
          new Promise(resolve => { timer = setTimeout(resolve, 10000); })
        ]);
        if (!result?.messageId) {
          console.error('enquiry', 'no-confirmation');
          return reply(503, {uncertain: true});
        }
        stage = 'receipt-update';
        await store.put('receipt', {digest, accepted: true});
        return reply(200, {accepted: true, id});
      } catch (err) {
        // Avoid logging error messages from the provider, which can include addresses.
        const code = /^E_[A-Z_]{1,48}$/.test(err?.code) ? err.code : 'unavailable';
        console.error('enquiry', stage, code);
        return reply(503, {uncertain: true});
      } finally {
        clearTimeout(timer);
      }
    });
  }

  // One instance per UTC day. Holds a number and nothing about the visitor.
  async count() {
    return this.ctx.blockConcurrencyWhile(async () => {
      const store = this.ctx.storage;
      const used = (await store.get('used')) || 0;
      if (!(used < Number(this.env.DAILY_LIMIT))) return reply(429);
      if (!used) await store.setAlarm(Date.now() + 48 * 60 * 60 * 1000);
      await store.put('used', used + 1);
      return reply(200);
    });
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
