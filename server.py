"""本地服务器：静态文件 + 指令队列。

页面每 400ms 拉一次 /api/commands，收到的指令直接执行到 window.symphony 上。
外部（我、以后的桥）往同一个地址 POST 指令即可。
"""
import http.server
import json
import os
import sys
import threading

PORT = 8123
os.chdir(os.path.dirname(os.path.abspath(__file__)))

_lock = threading.Lock()
_queue = []


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def _json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/api/commands":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"[]"
        try:
            commands = json.loads(raw.decode("utf-8"))
        except Exception:
            self._json(400, {"error": "bad json"})
            return
        if isinstance(commands, dict):
            commands = [commands]
        with _lock:
            _queue.extend(commands)
        self._json(200, {"queued": len(commands)})

    def do_GET(self):
        if self.path == "/api/commands":
            with _lock:
                commands = list(_queue)
                _queue.clear()
            self._json(200, {"commands": commands})
            return
        super().do_GET()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else PORT
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler) as httpd:
        print(f"serving on http://127.0.0.1:{port}/")
        httpd.serve_forever()
