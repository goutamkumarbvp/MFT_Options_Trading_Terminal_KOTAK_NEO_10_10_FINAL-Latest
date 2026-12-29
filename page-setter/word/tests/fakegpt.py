"""OpenAI, as a program meets it that asks with the user's own ChatGPT account ("Sign in with ChatGPT"): the page to sign in, the keys, the models and the answers.
A proxy, which this computer is told to use while the test runs, leads the two addresses here; the certificate is made here too, and trusted only as long.
It is as strict as OpenAI's own rules for this are: what they do not name is refused, and stands in "wrong"."""
import base64, ctypes, hashlib, http.server, json, os, re, secrets, ssl, threading, time, urllib.parse, winreg
from ctypes import wintypes
AUTH, API = 'auth.openai.com', 'api.openai.com'
got = []; wrong = []; calls = []                                               # the questions; what was not as it has to be; [host + path] of all that came
SAYS = {}                                                                       # by what is in the question: the parts of the answer, a number is a wait, 'web' a look on the web; or an error: (status, code)
now = dict(plan='Plus', mail='asha@example.com', deny=False, life=3600, web=True, scope=True, down=None)       # who signs in, and how OpenAI is; down: answers nothing but this status
MODELS = [dict(slug='gpt-5.5', display_name='GPT-5.5', visibility='list', input_modalities=['text', 'image'], supported_reasoning_levels=[dict(effort=x) for x in ('low', 'medium', 'high')]),
          dict(slug='gpt-hidden', display_name='Hidden', visibility='hide', input_modalities=['text'], supported_reasoning_levels=[]),
          dict(slug='gpt-5.5-mini', display_name='GPT-5.5 mini', visibility='list', input_modalities=['text'], supported_reasoning_levels=[])]
apps = {}; codes = {}; keys = {}; renew = {}; used = set()                      # app -> the computer it was given to; code -> its request; key -> (app, until); what gets the next key -> app; those that were used
RIGHT = 'chatgpt.tokens.use.direct'; SCOPE = 'openid profile email offline_access resource.invoke ' + RIGHT; RESOURCE = 'https://api.openai.com/v1'

# ---------- a certificate ----------
def der(tag, *parts): b = b''.join(parts); n = len(b); k = (n.bit_length() + 7) // 8; return bytes([tag]) + (bytes([n]) if n < 128 else bytes([128 | k]) + n.to_bytes(k, 'big')) + b
def number(n): return der(2, n.to_bytes(n.bit_length() // 8 + 1, 'big'))
def oid(s):
    a, b, *more = map(int, s.split('.')); out = bytes([40 * a + b])
    for x in more:
        p = [x & 127]
        while x := x >> 7: p.append(x & 127 | 128)
        out += bytes(reversed(p))
    return der(6, out)
def prime(bits):
    small = [p for p in range(3, 2000, 2) if all(p % q for q in range(3, int(p ** 0.5) + 1, 2))]
    while True:
        p = secrets.randbits(bits) | 3 << bits - 2 | 1
        if all(p % q for q in small) and (p - 1) % 65537 and pow(2, p - 1, p) == 1: return p
def certificate(path):
    """Writes one for both names, with its key, for two days. Returns it as Windows takes it."""
    p, q = prime(1024), prime(1024); n, e = p * q, 65537; d = pow(e, -1, (p - 1) * (q - 1)); none = der(5)
    sign = der(0x30, oid('1.2.840.113549.1.1.11'), none); name = der(0x30, der(0x31, der(0x30, oid('2.5.4.3'), der(12, b'Page Setter test'))))
    when = lambda t: der(23, time.strftime('%y%m%d%H%M%SZ', time.gmtime(t)).encode()); more = lambda id, value, *critical: der(0x30, oid(id), *critical, der(4, value))
    public = der(0x30, der(0x30, oid('1.2.840.113549.1.1.1'), none), der(3, b'\0', der(0x30, number(n), number(e))))
    extra = der(0xA3, der(0x30, more('2.5.29.19', der(0x30, der(1, b'\xff')), der(1, b'\xff')), more('2.5.29.17', der(0x30, *[der(0x82, x.encode()) for x in (AUTH, API)])), more('2.5.29.37', der(0x30, oid('1.3.6.1.5.5.7.3.1')))))
    body = der(0x30, der(0xA0, number(2)), number(secrets.randbits(120) | 1), sign, name, der(0x30, when(time.time() - 86400), when(time.time() + 86400)), name, public, extra)
    m = b'\0\1' + b'\xff' * (256 - 3 - 51) + b'\0' + bytes.fromhex('3031300d060960864801650304020105000420') + hashlib.sha256(body).digest()
    whole = der(0x30, body, sign, der(3, b'\0', pow(int.from_bytes(m, 'big'), d, n).to_bytes(256, 'big')))
    key = der(0x30, *map(number, (0, n, e, d, p, q, d % (p - 1), d % (q - 1), pow(q, -1, p)))); pem = lambda what, b: f'-----BEGIN {what}-----\n' + base64.encodebytes(b).decode() + f'-----END {what}-----\n'
    open(path, 'w').write(pem('CERTIFICATE', whole) + pem('RSA PRIVATE KEY', key)); return whole

# ---------- this computer: which proxy it uses, and whom it trusts ----------
WINE = hasattr(ctypes.windll.ntdll, 'wine_get_version')
def trust(cert):
    """Trusts this one, or with None none of ours any more. Wine has no store of the whole computer that a user can write; the one of the user asks first on Windows."""
    if cert:
        c = ctypes.WinDLL('crypt32', use_last_error=True); P, D = ctypes.c_void_p, wintypes.DWORD; c.CertOpenStore.restype = P; c.CertOpenStore.argtypes = [P, D, P, D, ctypes.c_wchar_p]; c.CertCloseStore.argtypes = [P, D]; c.CertAddEncodedCertificateToStore.argtypes = [P, D, ctypes.c_char_p, D, D, P]
        store = c.CertOpenStore(10, 0, None, 0x10000 if WINE else 0x20000, 'ROOT'); assert c.CertAddEncodedCertificateToStore(store, 1, cert, len(cert), 3, None), ctypes.get_last_error(); c.CertCloseStore(store, 0); return
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER if WINE else winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\Microsoft\SystemCertificates\ROOT\Certificates', 0, winreg.KEY_ALL_ACCESS) as k:
        for name in [winreg.EnumKey(k, i) for i in range(winreg.QueryInfoKey(k)[0])]:
            with winreg.OpenKey(k, name) as one: ours = b'Page Setter test' in winreg.QueryValueEx(one, 'Blob')[0]
            if ours: winreg.DeleteKey(k, name)
def proxy(address):
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion\Internet Settings', 0, winreg.KEY_WRITE) as k:
        winreg.SetValueEx(k, 'ProxyEnable', 0, winreg.REG_DWORD, int(bool(address))); winreg.SetValueEx(k, 'ProxyServer', 0, winreg.REG_SZ, address)
    for option in (39, 37): ctypes.windll.wininet.InternetSetOptionW(None, option, None, 0)        # they have changed; read them again

# ---------- OpenAI ----------
def need(ok, what):
    if not ok: wrong.append(what)
    return ok
def word(): return secrets.token_urlsafe(24)
def pair(app):
    """An answer with new keys."""
    a, r = 'at_' + word(), 'rt_' + word(); keys[a] = app, time.time() + now['life']; renew[r] = app
    return dict(access_token=a, refresh_token=r, token_type='Bearer', expires_in=now['life'], scope=SCOPE if now['scope'] else SCOPE.replace(' ' + RIGHT, ''))
def claims(**c): return '.'.join(base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=') for x in (dict(alg='RS256'), c, 'signature'))

class Web(http.server.BaseHTTPRequestHandler):
    """A line to one of the two addresses."""
    protocol_version = 'HTTP/1.1'
    def log_message(s, *a): pass
    def give(s, status, what, kind='application/json', **head):
        b = (what if isinstance(what, str) else json.dumps(what)).encode(); s.send_response(status); s.send_header('Content-Type', kind); s.send_header('Content-Length', str(len(b)))
        for k, v in head.items(): s.send_header(k, v)
        s.end_headers(); s.wfile.write(b)
    def names(s, text):
        """The names and values of a form; each only once."""
        all = urllib.parse.parse_qsl(text, keep_blank_values=True); need(len(all) == len(dict(all)), ('twice', text)); return dict(all)
    def begin(s):
        calls.append(s.host + s.path.split('?')[0]); need(s.headers['Host'] == s.host, ('host', s.headers['Host'])); return not now['down'] or s.give(now['down'], '<html>Bad gateway</html>', 'text/html')
    def do_GET(s):
        if not s.begin(): return
        at, _, more = s.path.partition('?')
        if s.host == AUTH and at == '/.well-known/openid-configuration':
            u = f'https://{AUTH}/api/accounts/'; return s.give(200, dict(issuer=f'https://{AUTH}', authorization_endpoint=u + 'authorize', token_endpoint=u + 'oauth/token', revocation_endpoint=u + 'oauth/revoke', jwks_uri=f'https://{AUTH}/.well-known/jwks.json'))
        if s.host == AUTH and at == '/api/accounts/authorize': return s.sign_in(s.names(more))
        if s.host == API and at == '/v1/models': return s.key() and s.give(200, dict(object='list', models=MODELS))
        need(False, ('GET', s.host + s.path)); s.give(404, dict(error=dict(message='Not found', type='invalid_request_error', code=None)))
    def do_POST(s):
        body = s.rfile.read(int(s.headers['Content-Length'])).decode('utf-8')
        if not s.begin(): return
        if s.host == API and s.path == '/v1/responses': return s.key() and s.answer(json.loads(body))
        if s.host == AUTH and s.path.startswith('/api/accounts/oauth/'): need(s.headers['Content-Type'] == 'application/x-www-form-urlencoded', s.headers['Content-Type']); return {'token': s.token, 'revoke': s.revoke}[s.path.split('/')[-1]](s.names(body))
        need(False, ('POST', s.host + s.path)); s.give(404, {})

    # signing in: the browser comes with what the program has sent it with, and is sent back
    def sign_in(s, q):
        new = q.get('client_id') == 'dynamic_agent_client'; names = {'client_id', 'response_type', 'redirect_uri', 'scope', 'resource', 'state', 'nonce', 'code_challenge_method', 'code_challenge', 'ext_agent_host_id'} | ({'agent_name_hint'} if new else set())
        ok = [need(set(q) - {'prompt'} == names, ('names', sorted(q))), need(new or q.get('client_id') in apps, ('unknown app', q.get('client_id'))), need(q.get('response_type') == 'code' and q.get('code_challenge_method') == 'S256', q), need(q.get('resource') == RESOURCE, q.get('resource')),
              need(re.fullmatch(r'http://127\.0\.0\.1:\d+/auth/callback', q.get('redirect_uri', '')), q.get('redirect_uri')), need(sorted(q.get('scope', '').split()) == sorted(SCOPE.split()), q.get('scope')), need(all(len(q.get(x, '')) >= 43 for x in ('state', 'nonce', 'code_challenge')), 'too short'),
              need(re.fullmatch(r'urn:uuid:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', q.get('ext_agent_host_id', '')), q.get('ext_agent_host_id')), need(not new or q.get('agent_name_hint') == 'Page Setter', q.get('agent_name_hint'))]
        if not all(ok): return s.give(400, '<h1>Something went wrong</h1>' + str(wrong), 'text/html')
        back = dict(state=q['state'])
        if now['deny']: back['error'] = 'access_denied'
        else:
            app = next((a for a, host in apps.items() if host == q['ext_agent_host_id']), None) if new else q['client_id']; app = app or 'oaiapp_' + word(); apps[app] = q['ext_agent_host_id']; c = 'ac_' + word(); codes[c] = dict(q, app=app); back.update(code=c, client_id=app)
        s.give(302, '', Location=q['redirect_uri'] + '?' + urllib.parse.urlencode(back))
    def token(s, q):
        if q.get('grant_type') == 'authorization_code':
            c = codes.pop(q.get('code'), None); need(set(q) == {'grant_type', 'client_id', 'code', 'code_verifier', 'redirect_uri', 'resource'}, ('names', sorted(q)))
            if not need(c and c['app'] == q['client_id'] and c['redirect_uri'] == q['redirect_uri'] and q['resource'] == RESOURCE, ('code', q, c)): return s.give(400, dict(error='invalid_grant'))
            need(base64.urlsafe_b64encode(hashlib.sha256(q['code_verifier'].encode()).digest()).decode().rstrip('=') == c['code_challenge'] and len(q['code_verifier']) >= 43, 'verifier')
            if now['plan'] == 'Free': return s.give(400, dict(error='invalid_grant', error_description='This account cannot be used.'))
            return s.give(200, dict(pair(c['app']), id_token=claims(iss=f'https://{AUTH}', aud=[c['app']], sub='user-1', nonce=c['nonce'], email=now['mail'], email_verified=True, exp=int(time.time()) + 3600)))
        r = q.get('refresh_token'); need(set(q) == {'grant_type', 'client_id', 'refresh_token', 'resource'} and q['grant_type'] == 'refresh_token', ('names', sorted(q)))
        if r in used: need(False, 'a key was asked for twice with the same one'); [renew.pop(x) for x in list(renew)]; return s.give(400, dict(error='refresh_token_reused'))
        if r not in renew or renew[r] != q.get('client_id'): return s.give(400, dict(error=dict(code='refresh_token_invalidated', message='Your session has ended.')))
        app = renew.pop(r); used.add(r); s.give(200, pair(app))
    def revoke(s, q):
        need(set(q) == {'token', 'token_type_hint', 'client_id'} and q['token_type_hint'] == 'refresh_token', ('names', sorted(q))); app = renew.pop(q['token'], None); need(app == q['client_id'], ('revoke', app)); [keys.pop(k) for k, v in list(keys.items()) if v[0] == app]; s.give(200, {})

    # the answers
    def key(s):
        k = s.headers['Authorization'] or ''; ok = k.startswith('Bearer ') and k[7:] in keys and keys[k[7:]][1] > time.time()
        return ok or s.give(401, dict(error=dict(message='Your authentication token is not valid.', type='invalid_request_error', code='invalid_token')))
    def answer(s, q):
        m = next((m for m in MODELS if m['slug'] == q.get('model')), None); parts = q['input'][0]['content']; text = parts[0]['text']; q.update(q=text, photos=[p['image_url'] for p in parts[1:]], web='tools' in q, whole=False); got.append(q)
        if not m: return s.give(400, dict(error=dict(message=f"The model '{q.get('model')}' does not exist.", type='invalid_request_error', code='model_not_found')))
        need(set(q) - {'q', 'photos', 'web', 'whole'} <= {'model', 'input', 'store', 'stream', 'instructions', 'tools', 'reasoning'} and q['store'] is False and q['stream'] is True, ('names', sorted(q))); need(s.headers['Accept'] == 'text/event-stream' and s.headers['Content-Type'] == 'application/json', dict(s.headers))
        need(len(q['input']) == 1 and q['input'][0]['role'] == 'user' and parts[0]['type'] == 'input_text' and all(set(p) == {'type', 'detail', 'image_url'} and p['type'] == 'input_image' and re.match(r'data:image/(jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+=*$', p['image_url']) for p in parts[1:]), 'input')
        need(not q['photos'] or 'image' in m['input_modalities'], 'a picture for a model that sees none'); need('reasoning' not in q or q['reasoning']['effort'] in [x['effort'] for x in m['supported_reasoning_levels']], ('effort', q.get('reasoning')))
        if 'tools' in q and not (need(q['tools'] == [dict(type='web_search')], q['tools']) and now['web']): return s.give(400, dict(error=dict(message='This feature is not available.', type='invalid_request_error', code='subscription_sharing_unsupported_capability')))
        says = next((v for k, v in SAYS.items() if k in text), ['?'])
        if isinstance(says, tuple): return s.give(says[0], dict(error=dict(message='Refused by the test.', type='x', code=says[1])))
        s.send_response(200); s.send_header('Content-Type', 'text/event-stream'); s.send_header('Transfer-Encoding', 'chunked'); s.end_headers(); full = ''
        def tell(kind, **more): b = f'event: {kind}\ndata: {json.dumps(dict(type=kind, **more), ensure_ascii=kind != "response.output_text.delta")}\n\n'.encode(); s.wfile.write(b'%x\r\n' % len(b) + b + b'\r\n')
        try:
            tell('response.created', response=dict(id='resp_1', status='in_progress')); tell('response.output_item.added', output_index=0, item=dict(type='reasoning', id='rs_1', summary=[])); tell('response.output_item.added', output_index=1, item=dict(type='message', id='msg_1', role='assistant', content=[]))
            for x in says:
                if isinstance(x, (int, float)): time.sleep(x)
                elif x == 'web': tell('response.output_item.added', output_index=2, item=dict(type='web_search_call', id='ws_1', status='in_progress')); time.sleep(0.5); full = ''; tell('response.output_item.added', output_index=3, item=dict(type='message', id='msg_2', role='assistant', content=[]))
                elif x == 'cut': s.close_connection = True; return s.connection.close()
                elif x == 'fail': return tell('response.failed', response=dict(status='failed', error=dict(code='server_error', message='An error occurred.')))
                else: full += x; tell('response.output_text.delta', item_id='msg_1', output_index=1, content_index=0, delta=x); time.sleep(0.03)
            tell('response.output_text.done', text=full); tell('response.completed', response=dict(id='resp_1', status='completed', usage=dict(total_tokens=10))); s.wfile.write(b'0\r\n\r\n'); q['whole'] = True
        except OSError: pass

class Proxy(http.server.BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_CONNECT(s):
        host = s.path.split(':')[0]
        if host not in (AUTH, API):                                             # what else this computer looks for meanwhile: some of it hangs up before it is told
            try: return s.send_error(403)
            except OSError: s.close_connection = True; return
        s.send_response(200); s.end_headers()
        try: line = s.server.secure.wrap_socket(s.connection, server_side=True)
        except (OSError, ssl.SSLError) as e: s.server.refused.append(repr(e)); return
        try: type('To', (Web,), dict(host=host))(line, s.client_address, s.server)
        except OSError: pass                                                    # the program has hung up
        finally: s.close_connection = True; line.close()
class Server(http.server.ThreadingHTTPServer): daemon_threads = True; refused = []

def serve(work):
    """Begins, and has this computer use it. Returns what ends that."""
    pem = os.path.join(work, 'gpt-%s.pem' % os.environ['PS_TEST']); cert = certificate(pem); server = Server(('127.0.0.1', 0), Proxy); server.secure = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); server.secure.load_cert_chain(pem)
    threading.Thread(target=server.serve_forever, daemon=True).start(); port = server.server_address[1]; json.dump(dict(port=port, cert=pem), open(os.path.join(work, 'gpt-%s.json' % os.environ['PS_TEST']), 'w'))
    def end(): proxy(''); trust(None); os.path.exists(pem) and os.remove(pem)
    trust(None); trust(cert); proxy(f'127.0.0.1:{port}'); end.server = server; return end
