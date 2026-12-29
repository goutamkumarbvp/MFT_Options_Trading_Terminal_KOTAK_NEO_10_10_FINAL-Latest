"""An AI on this computer, as Ollama and as LM Studio talk."""
import http.server, json, threading, time
got = []                                                                        # the questions
SAYS = {}                                                                       # by what is in the question: the parts of the answer, a number is a wait; None: a mistake
class Ollama(http.server.BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s): s.send_response(200); s.end_headers(); s.wfile.write(json.dumps({'object': 'list', 'data': [{'id': x, 'object': 'model'} for x in ('nomic-embed-text:latest', 'gemma3:4b', 'qwen3:4b')]}).encode())
    def do_POST(s):
        q = json.loads(s.rfile.read(int(s.headers['Content-Length'])).decode('utf-8')); q['path'] = s.path; q['q'] = q['messages'][0]['content']; q['whole'] = False; got.append(q); parts = next((v for k, v in SAYS.items() if k in q['q']), ['?'])
        if parts is None: s.send_response(500); s.end_headers(); s.wfile.write(b'{"error":"model requires more system memory (5.6 GiB) than is available (3.1 GiB)"}'); return
        s.send_response(200); s.end_headers()
        try:
            for x in parts:
                if isinstance(x, float): time.sleep(x); continue
                s.wfile.write((json.dumps({'model': q['model'], 'message': {'role': 'assistant', 'content': x}, 'done': False}) + '\n').encode()); s.wfile.flush(); time.sleep(0.05)
            s.wfile.write(b'{"model":"x","message":{"role":"assistant","content":""},"done_reason":"stop","done":true}\n'); q['whole'] = True
        except OSError: pass
class Studio(Ollama):
    def do_POST(s):
        q = json.loads(s.rfile.read(int(s.headers['Content-Length'])).decode('utf-8')); q['path'] = s.path; q['q'] = q['messages'][0]['content']; got.append(q); s.send_response(200); s.send_header('Content-Type', 'text/event-stream'); s.end_headers()
        for x in ['', *next((v for k, v in SAYS.items() if k in q['q']), ['?'])]: s.wfile.write(('data: ' + json.dumps({'id': 'c1', 'object': 'chat.completion.chunk', 'choices': [{'index': 0, 'delta': {'role': 'assistant', 'content': x}, 'finish_reason': None}]}, ensure_ascii=False) + '\n\n').encode())
        s.wfile.write(b'data: {"id":"c1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
class Empty(Ollama):                                                            # as its setup leaves it: without a model
    have = []; pulls = []
    def do_GET(s): s.send_response(200); s.end_headers(); s.wfile.write(json.dumps({'object': 'list', 'data': [{'id': x, 'object': 'model'} for x in Empty.have] or None}).encode())
    def do_POST(s):
        if s.path != '/api/pull': return Ollama.do_POST(s)
        Empty.pulls.append(json.loads(s.rfile.read(int(s.headers['Content-Length'])))); s.send_response(200); s.end_headers(); n = 3338792448; big = [{'status': 'pulling aeda25e63ebd', 'digest': 'sha256:aeda25e63ebd', 'total': n, 'completed': n * i // 20} for i in range(21)]
        try:
            for x in [{'status': 'pulling manifest'}, *big[:9], *([] if len(Empty.pulls) > 1 else [{'error': 'max retries exceeded: no such host'}])]: s.wfile.write((json.dumps(x) + '\n').encode()); s.wfile.flush(); time.sleep(0.25)
            if len(Empty.pulls) == 1: return
            for x in [*big[9:], {'status': 'pulling e0a42594d802', 'digest': 'sha256:e0a42594d802', 'total': 358, 'completed': 358}, {'status': 'verifying sha256 digest'}, {'status': 'writing manifest'}]: s.wfile.write((json.dumps(x) + '\n').encode()); s.wfile.flush(); time.sleep(0.25)
            Empty.have = ['gemma3:4b']; s.wfile.write(b'{"status":"success"}\n')
        except OSError: pass
def serve(kind, port): server = http.server.ThreadingHTTPServer(('127.0.0.1', port), kind); threading.Thread(target=server.serve_forever, daemon=True).start()
