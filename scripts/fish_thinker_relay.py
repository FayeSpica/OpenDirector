"""Loopback-only OpenDirector relay to an isolated Thinker container, no credential handling."""
import http.server
import json
import os
import re
import shlex
import subprocess
import threading

MODEL = 'fishaudio/realtime1-mini-thinker'
HOST = '127.0.0.1:18080'
ORIGIN = 'http://127.0.0.1:18001'
ROUTES = {'/health', '/v1/models', '/v1/chat/completions'}
LIMIT = 2_000_000
REMOTE = """
import http.client,json,sys
for line in sys.stdin.buffer:
    request=json.loads(line)
    path=request['path']
    httpc=http.client.HTTPConnection('127.0.0.1',18080,timeout=65)
    try:
        payload=request.get('payload')
        httpc.request('POST' if payload else 'GET',path,json.dumps(payload) if payload else None,{'Content-Type':'application/json'})
        res=httpc.getresponse()
        data=res.read(2000000)
        print(json.dumps([res.status,json.loads(data) if res.status==200 and data and path!='/health' else {}]),flush=True)
    except Exception:
        print('[502,{}]',flush=True)
    finally:
        httpc.close()
"""
alias = os.environ.get("OPENDIRECTOR_THINKER_SSH_HOST", "")
container = os.environ.get("OPENDIRECTOR_THINKER_CONTAINER", "")
if not all(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}", v) for v in (alias, container)):
    raise SystemExit("Set OPENDIRECTOR_THINKER_SSH_HOST and OPENDIRECTOR_THINKER_CONTAINER")

SSH = ['/usr/bin/ssh', '-T', '-oBatchMode=yes', '-oStrictHostKeyChecking=yes',
       '-oUpdateHostKeys=no', '-oClearAllForwardings=yes', '-oForwardAgent=no',
       '-oControlMaster=no', '-oControlPath=none', '-oConnectTimeout=8',
       '-oServerAliveInterval=15', '-oServerAliveCountMax=2', alias,
       f'docker exec -i {container} python3 -u -c ' + shlex.quote(REMOTE)]
lock = threading.Lock()
worker = None


def dispatch(path, payload):
    global worker
    if not lock.acquire(timeout=2):
        return 503, {}
    try:
        if worker is None or worker.poll() is not None:
            worker = subprocess.Popen(SSH, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                      stderr=subprocess.DEVNULL, env={'HOME': os.path.expanduser('~'), 'PATH': '/usr/bin:/bin'})
        deadline = threading.Timer(80, worker.kill)
        deadline.start()
        try:
            worker.stdin.write(json.dumps(dict(path=path, payload=payload)).encode() + b'\n')
            worker.stdin.flush()
            status, result = json.loads(worker.stdout.readline(LIMIT))
            if status != 200:
                return status, {}
            if path == '/health':
                return 200, {'status': 'ok'}
            if path == '/v1/models':
                return 200, {'data': [{'id': MODEL} for row in result['data'] if row['id'] == MODEL]}
            return 200, {'choices': result['choices']}
        except Exception:
            worker.kill()
            worker.wait()
            return 502, {}
        finally:
            deadline.cancel()
    finally:
        lock.release()


class Relay(http.server.BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(12)

    def log_message(self, *args):
        pass

    def reply(self, status, data=None):
        body = json.dumps(data).encode() if data is not None else b''
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        if self.headers.get('Origin') == ORIGIN:
            self.send_header('Access-Control-Allow-Origin', ORIGIN)
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        self.wfile.write(body)

    def run_request(self):
        if self.headers.get('Host') != HOST or self.headers.get('Origin', ORIGIN) != ORIGIN:
            return self.reply(403)
        if self.path not in ROUTES:
            return self.reply(404)
        if self.command == 'OPTIONS':
            return self.reply(204)
        payload = None
        if self.path == '/v1/chat/completions':
            if self.command != 'POST' or self.headers.get_content_type() != 'application/json':
                return self.reply(405)
            try:
                size = int(self.headers.get('Content-Length', 0))
                if not 0 < size <= LIMIT:
                    return self.reply(413)
                doc = json.loads(self.rfile.read(size))
                if not isinstance(doc, dict) or doc.get('model') != MODEL or doc.get('stream'):
                    return self.reply(400)
                payload = dict(model=MODEL, messages=doc['messages'], temperature=0, max_tokens=512, stream=False)
                if doc.get('tools'):
                    payload['tools'] = doc['tools']
                for message in payload['messages']:
                    content = message.get('content')
                    if content is None or isinstance(content, str):
                        continue
                    for part in content:
                        if part.get('type') not in ('input_audio','text'):
                            return self.reply(400)
            except (ValueError, TypeError, KeyError, AttributeError):
                return self.reply(400)
        elif self.command != 'GET':
            return self.reply(405)
        self.reply(*dispatch(self.path, payload))

    do_GET = do_POST = do_OPTIONS = run_request


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', 18080), Relay).serve_forever()
