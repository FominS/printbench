"""Run from any directory: python tests/run.py [path-to-Chromium]."""
import functools
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]


class TestServer(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == "/tests/runner":
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(b'<pre id="results"></pre><script src="calculator.js" defer></script>')
        elif self.path == "/js/app.js":
            # Expose private pure calculations only inside this temporary test server.
            script = (ROOT / "js/app.js").read_text(encoding="utf8")
            before, end = script.rsplit("})();", 1)
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.end_headers()
            self.wfile.write((before + "window.testCalc={parseHours,calcPlan,calcItem};})();" + end).encode())
        else:
            super().do_GET()


def main():
    browser = sys.argv[1] if len(sys.argv) > 1 else next(
        (p for p in [shutil.which("google-chrome"), shutil.which("chromium"),
                     Path(os.getenv("ProgramFiles", "")) / "Google/Chrome/Application/chrome.exe"]
         if p and Path(p).is_file()), None)
    if not browser:
        sys.exit("Pass the path to Chrome or Chromium as the first argument.")
    handler = functools.partial(TestServer, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        result = subprocess.run([str(browser), "--headless", "--disable-gpu", "--no-first-run",
                                 "--user-data-dir=" + profile, "--dump-dom", "--virtual-time-budget=60000",
                                 f"http://127.0.0.1:{server.server_port}/tests/runner"],
                                capture_output=True, timeout=90, check=True)
        server.shutdown()
    match = re.search(r'<pre id="results">(.*?)</pre>', result.stdout.decode("utf8"), re.S)
    checks = json.loads(html.unescape(match[1])) if match and match[1] else []
    for check in checks:
        print(check)
    return 0 if checks and checks[-1] == "PASS suite complete" and all(c.startswith("PASS") for c in checks) else 1


if __name__ == "__main__":
    sys.exit(main())

