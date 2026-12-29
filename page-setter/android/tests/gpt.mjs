// OpenAI, as an app meets it that asks with the user's own ChatGPT account ("Sign in with ChatGPT"): the page to sign in, the keys, the models and the answers. Not the real one.
// It is as strict as OpenAI's own rules for this are: what they do not name is refused, and stands in "wrong". The same as fakegpt.py of the tests for Windows.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

const RIGHT = 'chatgpt.tokens.use.direct', SCOPE = 'openid profile email offline_access resource.invoke ' + RIGHT, RESOURCE = 'https://api.openai.com/v1';
export const MODELS = [
  { slug: 'gpt-5.5', display_name: 'GPT-5.5', visibility: 'list', input_modalities: ['text', 'image'], supported_reasoning_levels: ['low', 'medium', 'high'].map((effort) => ({ effort })) },
  { slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide', input_modalities: ['text'], supported_reasoning_levels: [] },
  { slug: 'gpt-5.5-mini', display_name: 'GPT-5.5 mini', visibility: 'list', input_modalities: ['text'], supported_reasoning_levels: [] }];
const word = () => randomBytes(24).toString('base64url'), rest = (ms) => new Promise((r) => setTimeout(r, ms));

export class Gpt {
  got = []; wrong = []; calls = [];                                             // the questions; what was not as it has to be; the paths of all that came
  says = {};                                                                    // by what is in the question: the parts of the answer, a number is a wait in ms, 'web' a look on the web, 'cut' or 'fail' the end; or an error: { status, code }
  now = { plan: 'Plus', mail: 'asha@example.com', deny: false, life: 3600, web: true, scope: true, down: 0, models: MODELS };        // who signs in, and how OpenAI is; down: answers nothing but this status
  apps = new Map(); codes = new Map(); keys = new Map(); renew = new Map(); used = new Set();                // app -> the phone it was given to; code -> its request; key -> [app, until]; what gets the next key -> app; those that were used

  need(ok, what) { if (!ok) this.wrong.push(what); return !!ok; }

  /** Begins. at: the address under which the app sees it. */
  async open(port = 0, at) {
    this.server = createServer((q, a) => this.come(q, a).catch((e) => { this.wrong.push(String(e.stack)); a.destroy(); }));
    await new Promise((ok) => this.server.listen(port, ok));
    this.at = at ?? 'http://127.0.0.1:' + this.server.address().port;
    return this;
  }
  close() { this.server.closeAllConnections(); this.server.close(); }

  async come(q, a) {
    const { need, now, at } = this, url = new URL(q.url, at), path = url.pathname, give = (status, what, head = {}) => { const text = typeof what === 'string'; a.writeHead(status, { 'content-type': text ? 'text/html' : 'application/json', ...head }); a.end(text ? what : JSON.stringify(what)); };
    let body = '';
    for await (const x of q.setEncoding('utf8')) body += x;
    if (path === '/favicon.ico') { give(404, ''); return; }
    this.calls.push(path);
    if (now.down) { give(now.down, '<html>Bad gateway</html>'); return; }
    const names = (all) => { all = [...all]; const o = Object.fromEntries(all); this.need(all.length === Object.keys(o).length, ['twice', all]); return o; };
    if (q.method === 'GET') {
      if (path === '/.well-known/openid-configuration') { const u = at + '/api/accounts/'; give(200, { issuer: at, authorization_endpoint: u + 'authorize', token_endpoint: u + 'oauth/token', revocation_endpoint: u + 'oauth/revoke' }); return; }
      if (path === '/api/accounts/authorize') { this.signIn(names(url.searchParams), give); return; }
      if (path === '/v1/models') { if (this.key(q, give)) give(200, { object: 'list', models: now.models }); return; }
    } else if (path === '/v1/responses') { if (this.key(q, give)) await this.answer(JSON.parse(body), q, a, give); return; }
    else if (/^\/api\/accounts\/oauth\/(token|revoke)$/.test(path)) { this.need(q.headers['content-type'] === 'application/x-www-form-urlencoded', q.headers['content-type']); const f = names(new URLSearchParams(body)); if (path.endsWith('token')) this.token(f, give); else this.revoke(f, give); return; }
    this.need(false, [q.method, path]); give(404, {});
  }

  /** The browser comes with what the app has sent it with, and is sent back. */
  signIn(q, give) {
    const fresh = q.client_id === 'dynamic_agent_client', names = ['client_id', 'response_type', 'redirect_uri', 'scope', 'resource', 'state', 'nonce', 'code_challenge_method', 'code_challenge', 'ext_agent_host_id', ...(fresh ? ['agent_name_hint'] : [])];
    const same = (x, y) => [...x].sort().join() === [...y].sort().join();
    const ok = [this.need(same(Object.keys(q).filter((n) => n !== 'prompt'), names), ['names', Object.keys(q)]), this.need(fresh || this.apps.has(q.client_id), ['unknown app', q.client_id]), this.need(q.response_type === 'code' && q.code_challenge_method === 'S256', q), this.need(q.resource === RESOURCE, q.resource),
      this.need(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/.test(q.redirect_uri), q.redirect_uri), this.need(same((q.scope ?? '').split(' '), SCOPE.split(' ')), q.scope), this.need(['state', 'nonce', 'code_challenge'].every((n) => q[n]?.length >= 43), 'too short'),
      this.need(/^urn:uuid:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(q.ext_agent_host_id), q.ext_agent_host_id), this.need(!fresh || q.agent_name_hint === 'Page Setter', q.agent_name_hint)];
    if (!ok.every(Boolean)) { give(400, '<h1>Something went wrong</h1>'); return; }
    const back = { state: q.state };
    if (this.now.deny) back.error = 'access_denied';
    else {
      const app = fresh ? [...this.apps].find(([, host]) => host === q.ext_agent_host_id)?.[0] ?? 'oaiapp_' + word() : q.client_id, code = 'ac_' + word();
      this.apps.set(app, q.ext_agent_host_id); this.codes.set(code, { ...q, app }); Object.assign(back, { code, client_id: app });
    }
    const to = q.redirect_uri + '?' + new URLSearchParams(back);
    if (this.page) give(200, `<!doctype html><meta name=viewport content="width=device-width"><title>Sign in</title><p style="font:20px sans-serif">Test sign in, not OpenAI</p><a style="display:block;padding:30px;font:24px sans-serif;background:#ddd" href="${to.replaceAll('&', '&amp;')}">Allow Page Setter</a>`);
    else give(302, '', { location: to });
  }

  /** An answer with new keys. */
  pair(app) {
    const access = 'at_' + word(), refresh = 'rt_' + word(), { life, scope } = this.now;
    this.keys.set(access, [app, Date.now() + life * 1000]); this.renew.set(refresh, app);
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: life, scope: scope ? SCOPE : SCOPE.replace(' ' + RIGHT, '') };
  }

  token(q, give) {
    const { now } = this, names = (...n) => this.need(Object.keys(q).sort().join() === n.sort().join(), ['names', Object.keys(q)]);
    if (q.grant_type === 'authorization_code') {
      const c = this.codes.get(q.code); this.codes.delete(q.code);
      names('grant_type', 'client_id', 'code', 'code_verifier', 'redirect_uri', 'resource');
      if (!this.need(c && c.app === q.client_id && c.redirect_uri === q.redirect_uri && q.resource === RESOURCE, ['code', q])) { give(400, { error: 'invalid_grant' }); return; }
      this.need(createHash('sha256').update(q.code_verifier).digest('base64url') === c.code_challenge && q.code_verifier.length >= 43, 'verifier');
      if (now.plan === 'Free') { give(400, { error: 'invalid_grant', error_description: 'This account cannot be used.' }); return; }
      const claims = { iss: this.at, aud: [c.app], sub: 'user-1', nonce: c.nonce, email: now.mail, exp: Math.floor(Date.now() / 1000) + 3600 };
      give(200, { ...this.pair(c.app), id_token: [{ alg: 'RS256' }, claims, 'signature'].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') });
      return;
    }
    const r = q.refresh_token;
    names('grant_type', 'client_id', 'refresh_token', 'resource');
    if (this.used.has(r)) { this.need(false, 'a key was asked for twice with the same one'); this.renew.clear(); give(400, { error: 'refresh_token_reused' }); return; }
    if (!this.renew.has(r) || this.renew.get(r) !== q.client_id) { give(400, { error: { code: 'refresh_token_invalidated', message: 'Your session has ended.' } }); return; }
    const app = this.renew.get(r); this.renew.delete(r); this.used.add(r); give(200, this.pair(app));
  }

  revoke(q, give) {
    this.need(Object.keys(q).sort().join() === 'client_id,token,token_type_hint' && q.token_type_hint === 'refresh_token' && this.renew.get(q.token) === q.client_id, ['revoke', q]);
    this.renew.delete(q.token); for (const [k, [app]] of this.keys) if (app === q.client_id) this.keys.delete(k);
    give(200, {});
  }

  key(q, give) {
    const k = this.keys.get((q.headers.authorization ?? '').replace(/^Bearer /, '')), ok = k && k[1] > Date.now();
    if (!ok) give(401, { error: { message: 'Your authentication token is not valid.', type: 'invalid_request_error', code: 'invalid_token' } });
    return ok;
  }

  /** What the answer to a question is. */
  find(text) { return Object.entries(this.says).find(([k]) => text.includes(k))?.[1] ?? ['?']; }

  async answer(q, { headers }, a, give) {
    const m = this.now.models.find((x) => x.slug === q.model), [first, ...photos] = q.input[0].content, x = { model: q.model, text: first.text, photos: photos.map((p) => p.image_url), web: 'tools' in q, free: 'instructions' in q, whole: false };
    this.got.push(x);
    if (!m) { give(400, { error: { message: 'The model does not exist.', type: 'invalid_request_error', code: 'model_not_found' } }); return; }
    this.need(Object.keys(q).every((n) => ['model', 'input', 'store', 'stream', 'instructions', 'tools', 'reasoning'].includes(n)) && q.store === false && q.stream === true, ['names', Object.keys(q)]);
    this.need(headers.accept === 'text/event-stream' && headers['content-type'] === 'application/json', headers);
    this.need(q.input.length === 1 && q.input[0].role === 'user' && first.type === 'input_text' && photos.every((p) => p.type === 'input_image' && p.detail === 'high' && /^data:image\/(jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+=*$/.test(p.image_url)), 'input');
    this.need(!photos.length || m.input_modalities.includes('image'), 'a picture for a model that sees none');
    this.need(!q.reasoning || m.supported_reasoning_levels.some((l) => l.effort === q.reasoning.effort), ['effort', q.reasoning]);
    if (q.tools && !(this.need(JSON.stringify(q.tools) === '[{"type":"web_search"}]', q.tools) && this.now.web)) { give(400, { error: { message: 'This feature is not available.', type: 'invalid_request_error', code: 'subscription_sharing_unsupported_capability' } }); return; }
    const says = this.find(x.text);
    if (!Array.isArray(says)) { give(says.status, { error: { message: 'Refused by the test.', type: 'x', code: says.code } }); return; }
    a.writeHead(200, { 'content-type': 'text/event-stream' });
    const tell = (type, more) => a.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`), message = () => tell('response.output_item.added', { item: { type: 'message', role: 'assistant', content: [] } });
    tell('response.created', { response: { status: 'in_progress' } }); tell('response.output_item.added', { item: { type: 'reasoning', summary: [] } }); message();
    for (const s of says) {
      if (a.destroyed) return;
      if (typeof s === 'number') await rest(s);
      else if (s === 'web') { tell('response.output_item.added', { item: { type: 'web_search_call' } }); await rest(400); message(); }
      else if (s === 'cut') { await rest(50); a.destroy(); return; }
      else if (s === 'fail') { tell('response.failed', { response: { status: 'failed', error: { code: 'server_error', message: 'An error occurred.' } } }); a.end(); return; }
      else { tell('response.output_text.delta', { delta: s }); await rest(20); }
    }
    tell('response.completed', { response: { status: 'completed' } }); a.end(); x.whole = true;
  }
}
