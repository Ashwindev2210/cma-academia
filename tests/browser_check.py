"""Optional end-to-end check. Uses temporary data and a loopback Ollama stand-in."""

import json
import shutil
import tempfile
import threading
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright
from werkzeug.serving import make_server

from tests.test_app import create_app, db, fixture


class Handler(BaseHTTPRequestHandler):
    available = True

    def do_GET(self):
        assert self.path == "/api/tags"
        if not self.available:
            return self.send_error(503)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"models":[{"name":"test-only"}]}')

    def do_POST(self):
        assert self.path == "/api/chat"
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert payload["stream"] and payload["model"] == "test-only"
        self.send_response(200)
        self.end_headers()
        for text in (
            "Synthetic answer ",
            (
                "**bold** $x^2$\n\n"
                "|a|b|\n|---|---|\n|1|2|\n\n```\n42\n```\n\n"
                "<img src=x onerror=alert(1)><script>alert(1)</script>"
            ),
        ):
            self.wfile.write(json.dumps({"message": {"content": text}}).encode() + b"\n")
            self.wfile.flush()
            time.sleep(0.25)
        self.wfile.write(b'{"done":true}\n')


@contextmanager
def running(server):
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def exercise(browser, url):
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on(
        "request", lambda req: errors.append(req.url) if not req.url.startswith(url + "/") else None
    )
    page.on(
        "dialog",
        lambda d: d.accept() if d.type == "confirm" else (errors.append(d.message), d.dismiss()),
    )
    page.goto(url)
    loc = page.locator

    def click(key):
        loc(f'[data-do="{key}"]:visible').first.click()

    def submit(key):
        loc(f"#{key} button:not([type=button])").first.click()

    def screen(name):
        page.wait_for_selector("main." + name)
        assert page.evaluate("document.body.scrollWidth <= innerWidth"), name

    screen("dashboard")
    click("theme")
    click("menu")
    expect(loc("aside")).to_be_hidden()
    click("menu")
    click("settings")
    loc('[name="model"] option[value="test-only"]').wait_for(state="attached")
    loc('[name="model"]').select_option("test-only")
    loc('[name="name"]').fill("Student")
    submit("profile")
    expect(loc("#toast")).to_have_text("Settings saved")
    click("dashboard")
    expect(loc("h1")).to_contain_text("Student")
    click("planner")
    loc('[name="available"]').fill("70")
    submit("planner")
    expect(loc("fieldset")).to_have_count(2)
    loc("fieldset input[name=done]").first.check()
    loc("fieldset input[name=task]").first.fill("Own review")
    submit("blocks")
    page.wait_for_timeout(250)
    click("dashboard")
    expect(loc("[data-task='0']")).to_be_checked()
    click("timer")
    click("preset/45")
    expect(loc("#count")).to_have_text("45:00")
    loc("#start select").select_option("FA")
    submit("start")
    page.wait_for_selector("#count")
    click("pause")
    page.wait_for_selector("[data-do=resume]")
    page.reload()
    click("resume")
    click("end")
    expect(loc("#sessions")).to_contain_text("FA")
    click("library")
    loc("#upload select[name=subject]").select_option("FA")
    loc("#kind select").select_option("Study material")
    loc("#upload input").set_input_files(
        {
            "name": "Sample.pdf",
            "mimeType": "application/pdf",
            "buffer": fixture("cover", "unicorn test"),
        }
    )
    submit("upload")
    expect(loc(".doc")).to_contain_text("Sample.pdf")
    loc("#search input").fill("unicorn")
    submit("search")
    expect(loc("#results")).to_contain_text("PDF page 2")
    click("new")
    click("new/FA")
    click("calc")
    loc("#calculate input").fill("500 * 18 / 100")
    submit("calculate")
    expect(loc("output")).to_have_text("= 90")
    click("close")
    loc("#composer textarea").fill("Explain unicorn")
    submit("composer")
    expect(loc("#stream")).to_contain_text("Synthetic")
    expect(loc(".markdown table")).to_have_count(1)
    expect(loc(".markdown pre")).to_have_count(1)
    expect(loc(".markdown .katex")).to_have_count(1)
    expect(loc(".markdown img, .markdown script")).to_have_count(0)
    loc(".sources summary").click()
    expect(loc(".sources")).to_contain_text("Sample.pdf · PDF page 2")
    page.reload()
    expect(loc(".markdown table")).to_have_count(1)
    Handler.available = False
    loc("#composer textarea").fill("Retry me")
    submit("composer")
    expect(loc("#toast")).to_contain_text("Ollama")
    expect(loc("#composer textarea")).to_have_value("Retry me")
    click("library")
    click("index/1")
    expect(loc("#toast")).to_contain_text("Index rebuilt")
    click("delete/1")
    expect(loc("#toast")).to_contain_text("Document deleted")
    page.set_viewport_size({"width": 360, "height": 780})
    for route in ["dashboard", "planner", "timer", "library", "settings", "tutors"]:
        click("menu")
        loc(f'aside nav [data-do="{route}"],aside footer [data-do="{route}"]').first.click()
        screen(route)
    click("new/DITX")
    screen("chat")
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with (
        tempfile.TemporaryDirectory() as tmp,
        running(ThreadingHTTPServer(("127.0.0.1", 0), Handler)) as endpoint,
    ):
        app = create_app({"OLLAMA_URL": endpoint}, instance_path=tmp)
        with (
            running(make_server("127.0.0.1", 0, app, threaded=True)) as url,
            sync_playwright() as p,
        ):
            exercise(p.chromium.launch(executable_path=shutil.which("chromium")), url)
        with app.app_context():
            db.engine.dispose()
    print("Browser workflow passed.")
