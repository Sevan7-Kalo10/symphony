"""本地服务器：静态文件 + 指令队列。

页面每 400ms 拉一次 /api/commands，收到的指令直接执行到 window.symphony 上。
外部（我、以后的桥）往同一个地址 POST 指令即可。
"""
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading

PORT = 8123
os.chdir(os.path.dirname(os.path.abspath(__file__)))

_lock = threading.Lock()
_queue = []


def find_musescore():
    """找 MuseScore 4 的命令行。装了就用，没装返回 None。"""
    names = ["MuseScore4.exe", "MuseScore4"]
    for name in names:
        hit = shutil.which(name)
        if hit:
            return hit
    candidates = [
        r"C:\Program Files\MuseScore 4\bin\MuseScore4.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\MuseScore 4\bin\MuseScore4.exe"),
        r"C:\Program Files\MuseScore 3\bin\MuseScore3.exe",
    ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    return None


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
        if self.path == "/api/score-pdf":
            self._score_pdf()
            return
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

    def _score_pdf(self):
        """收 MusicXML，交给 MuseScore 排版导出 PDF。"""
        exe = find_musescore()
        if not exe:
            self._json(503, {"error": "没找到 MuseScore，装一个才能出正式谱面"})
            return
        length = int(self.headers.get("Content-Length") or 0)
        xml = self.rfile.read(length) if length else b""
        if not xml:
            self._json(400, {"error": "空的乐谱"})
            return
        tmp = tempfile.mkdtemp(prefix="symphony-")
        try:
            src = os.path.join(tmp, "score.musicxml")
            dst = os.path.join(tmp, "score.pdf")
            with open(src, "wb") as f:
                f.write(xml)
            try:
                subprocess.run(
                    [exe, "-o", dst, src],
                    cwd=tmp, timeout=180,
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                )
            except subprocess.TimeoutExpired:
                self._json(500, {"error": "MuseScore 超时了，换台快的或者关掉别的大程序"})
                return
            except Exception as e:
                self._json(500, {"error": f"MuseScore 跑不动：{e}"})
                return
            if not os.path.isfile(dst):
                self._json(500, {"error": "MuseScore 没生成 PDF"})
                return
            with open(dst, "rb") as f:
                pdf = f.read()
        finally:
            # MuseScore 偶尔还占着临时文件，清不掉就让它留在 temp 里
            shutil.rmtree(tmp, ignore_errors=True)
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(len(pdf)))
        self.end_headers()
        self.wfile.write(pdf)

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
