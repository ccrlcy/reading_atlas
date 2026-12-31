#!/usr/bin/env python3
"""Playwright verification harness — Reading Atlas Core Gameplay v1 (Milestones 1–4).

Runs against the local built preview (`dist/`) served over http on 127.0.0.1.

Usage:
  python3 scripts/verify_core_gameplay_v1.py [--dist dist] [--out /workspace/browser]

Checks:
  Desktop A (1280×720, High shots):
    * default state starts on 01 Entrance orbit, WALK off
    * WALK toggles third-person follow mode; proximity prompt `[E] Read at Desk`
    * AABB collision stops the reader at the hero reading table edge
    * Book Reader opens, flips page, saves quote + margin note to
      localStorage `reading_atlas_journal_v1`
    * Contemplation timer durations 5/15/25, progress bar, journal seconds
    * MY STUDY lists the collected quote + note + quiet minutes; one-click
      Markdown export downloads a .md containing the note
  Desktop B (1280×720, High walk/atlas shots, Standard for frame-heavy checks):
    * WALK movement updates reader position, camera.position.y stays ≥ 0.55
    * presence halo reacts to the Wave chip; sound toggle works
    * ATLAS · 40 loads all 40 entries; LIVE=1 (Peabody) / Coming Soon=39;
      zero links; era filter + visited/saved persist to localStorage
    * WALK toggles back off to the orbit preset
  Mobile (360×640, touch, Standard):
    * default layout: zero overlapping controls / clipping
    * WALK: hairline joystick visible, presets hidden, Tap prompt visible,
      zero overlapping controls
    * dragging the joystick moves the reader; Book Reader opens full-width
  All contexts: 0 console errors, 0 page errors, 0 failed requests, 0 shader errors.

Screenshots (required):
  /workspace/browser/reading-atlas-v1-walk.png
  /workspace/browser/reading-atlas-v1-bookreader.png
  /workspace/browser/reading-atlas-v1-atlas.png
  /workspace/browser/reading-atlas-v1-mobile.png
"""
import argparse
import asyncio
import functools
import http.server
import json
import os
import threading

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

DEFAULT_DIST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dist")
LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]
MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
)
JOURNAL_KEY = "reading_atlas_journal_v1"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def start_static_server(dist_dir):
    handler = functools.partial(QuietHandler, directory=dist_dir)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


class Collector:
    def __init__(self):
        self.console_errors = []
        self.console_warnings = []
        self.page_errors = []
        self.failed_requests = []
        self.bad_responses = []
        self.shader_errors = []
        self.context_lost = []

    def attach(self, page):
        page.on("console", self._console)
        page.on("pageerror", lambda e: self.page_errors.append(str(e)))
        page.on("requestfailed", lambda r: self.failed_requests.append(f"{r.method} {r.url} :: {r.failure}"))
        page.on("response", self._response)

    def _response(self, r):
        if r.status >= 400:
            self.bad_responses.append(f"{r.status} {r.url}")

    def _console(self, m):
        text = m.text
        low = text.lower()
        if m.type == "error":
            self.console_errors.append(text)
            if "shader" in low or "glsl" in low or ("program" in low and "webgl" in low):
                self.shader_errors.append(text)
        elif m.type == "warning":
            if "CTX_LOST" in text or "CONTEXT_LOST_WEBGL" in text:
                self.context_lost.append(text)
            else:
                self.console_warnings.append(text)
                if "shader" in low or "glsl" in low:
                    self.shader_errors.append(text)

    def summary(self):
        return {
            "console_errors": self.console_errors,
            "console_warnings": self.console_warnings[:20],
            "page_errors": self.page_errors,
            "failed_requests": self.failed_requests,
            "bad_responses": self.bad_responses,
            "shader_errors": self.shader_errors,
            "swiftshader_context_lost": len(self.context_lost),
        }


OVERLAP_JS = """
() => {
  const sels = ['.plate', '.top-nav', '.presets', '.modes', '.presence__chips', '.prompt-chip',
                '.joystick__base', '.joystick__label'];
  const boxes = {};
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el) continue;
    const style = window.getComputedStyle(el);
    if (el.hidden || style.display === 'none' || style.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    boxes[s] = { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
                 right: +(r.x + r.width).toFixed(1), bottom: +(r.y + r.height).toFixed(1) };
  }
  const vw = window.innerWidth, vh = window.innerHeight;
  const overlaps = [];
  const keys = Object.keys(boxes);
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = boxes[keys[i]], b = boxes[keys[j]];
      const ix = Math.min(a.right, b.right) - Math.max(a.x, b.x);
      const iy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
      if (ix > 0.5 && iy > 0.5) overlaps.push({ a: keys[i], b: keys[j], ix: +ix.toFixed(1), iy: +iy.toFixed(1) });
    }
  }
  const outOfViewport = [];
  for (const [k, b] of Object.entries(boxes)) {
    if (b.x < -0.5 || b.y < -0.5 || b.right > vw + 0.5 || b.bottom > vh + 0.5) outOfViewport.push({ el: k, box: b });
  }
  const clipped = [];
  document.querySelectorAll('.preset, .seg__btn, .nav-btn, .presence-chip, .prompt-chip, .joystick__label').forEach(el => {
    const style = window.getComputedStyle(el);
    if (el.hidden || style.display === 'none' || style.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
      clipped.push({ text: (el.textContent || '').trim().slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth,
                     sh: el.scrollHeight, ch: el.clientHeight });
    }
  });
  return { viewport: [vw, vh], boxes, overlaps, outOfViewport, clipped };
}
"""


async def wait_ready(page, timeout=240000):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=timeout)
    await page.evaluate("() => window.__readingAtlas.waitReader()")
    await page.wait_for_function("() => window.__readingAtlas.stats().readerLoaded === 1", timeout=timeout)


async def frames(page, n):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def snap(page, path):
    """Freeze the render loop so the screenshot is a complete presented frame."""
    await page.evaluate("() => window.__readingAtlas.pause()")
    await page.wait_for_timeout(500)
    last_err = None
    for _ in range(4):
        try:
            await page.screenshot(path=path, type="png", timeout=25000, animations="disabled")
            last_err = None
            break
        except Exception as exc:  # SwiftShader compositor can be briefly busy
            last_err = exc
            await page.wait_for_timeout(800)
    await page.evaluate("() => window.__readingAtlas.resume()")
    await frames(page, 1)
    if last_err is not None:
        raise last_err


def check_scene_rendered(path, label):
    """Guard against a blank canvas (SwiftShader WebGL context loss): the scene crop
    must contain real pixel variance."""
    from PIL import Image, ImageStat

    im = Image.open(path).convert("RGB")
    w, h = im.size
    if w > h:
        region = (0, int(h * 0.22), int(w * 0.42), int(h * 0.80))
    else:
        region = (0, int(h * 0.22), w, int(h * 0.74))
    std = sum(ImageStat.Stat(im.crop(region)).stddev) / 3
    if std < 14:
        raise AssertionError(f"{label}: scene crop looks blank (stddev {std:.1f}) — WebGL context lost?")
    return round(std, 1)


def check_layout(layout, label):
    problems = []
    if layout["overlaps"]:
        problems.append(f"{label}: overlaps {layout['overlaps']}")
    if layout["outOfViewport"]:
        problems.append(f"{label}: outOfViewport {layout['outOfViewport']}")
    if layout["clipped"]:
        problems.append(f"{label}: clipped {layout['clipped']}")
    if problems:
        raise AssertionError("; ".join(problems))


# --------------------------------------------------------------------------- #
# Desktop A — Book Reader · quote + note · timer · MY STUDY · Markdown export
# --------------------------------------------------------------------------- #

async def desktop_a(p, url, out, collector, results):
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1, accept_downloads=True)
    page = await ctx.new_page()
    collector.attach(page)
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)

    a = results["desktopA"] = {}
    js = page.evaluate

    # default landing state
    initial = await js(
        """() => ({
            preset: document.querySelector('.preset.is-active')?.textContent ?? '',
            walkPressed: document.querySelector('#btn-walk')?.getAttribute('aria-pressed'),
            explore: window.__readingAtlas.exploreInfo(),
            quality: window.__readingAtlas.stats().quality,
            theme: window.__readingAtlas.stats().theme,
            frames: window.__readingAtlas.stats().frames
        })"""
    )
    assert "Entrance" in initial["preset"], initial
    assert initial["walkPressed"] == "false", initial
    assert initial["explore"]["active"] is False, initial
    assert initial["explore"]["following"] is False, initial
    a["initial"] = initial

    default_layout = await js(OVERLAP_JS)
    check_layout(default_layout, "desktop default layout")
    a["defaultLayout"] = default_layout

    # enter WALK (synthetic DOM click keeps the High-tier frame budget lean)
    await js("() => document.querySelector('#btn-walk').click()")
    await frames(page, 10)
    walk = await js(
        """() => ({
            explore: window.__readingAtlas.exploreInfo(),
            prompt: window.__readingAtlas.promptInfo(),
            walkPressed: document.querySelector('#btn-walk').getAttribute('aria-pressed'),
            walkingClass: document.body.classList.contains('is-walking'),
            joystickVisible: !document.querySelector('#joystick-root').hidden
        })"""
    )
    assert walk["walkPressed"] == "true" and walk["walkingClass"], walk
    assert walk["explore"]["active"] and walk["explore"]["following"], walk["explore"]
    assert walk["prompt"]["hidden"] is False and walk["prompt"]["label"] == "Read at Desk", walk["prompt"]
    assert walk["prompt"]["key"] == "E", walk["prompt"]
    assert walk["joystickVisible"] is False, "joystick should stay hidden on desktop"
    a["walkEnter"] = walk

    # press E (real key event) → Classic Book Reader opens at passage 01
    await page.keyboard.press("e")
    await page.wait_for_selector("#book-reader.is-open", timeout=10000)
    p1 = await js(
        """() => ({
            snap: window.__readingAtlas.bookReader.snapshot(),
            en: document.querySelector('[data-en]').textContent,
            ko: document.querySelector('[data-ko]').textContent,
            author: document.querySelector('[data-author]').textContent,
            work: document.querySelector('[data-work]').textContent,
            index: document.querySelector('[data-index]').textContent,
            prompt: window.__readingAtlas.promptInfo(),
            timer: window.__readingAtlas.bookReader.timer(),
            quoteCount: Object.keys(window.__readingAtlas.journal().quotes).length,
            hasDrawerClass: document.body.classList.contains('has-drawer'),
            frames: window.__readingAtlas.stats().frames
        })"""
    )
    assert p1["snap"]["index"] == 0 and p1["snap"]["quoteId"] == "aurelius-iv-7", p1["snap"]
    assert "Take away thy opinion" in p1["en"], p1["en"]
    assert "의견을 거두어" in p1["ko"], p1["ko"]
    assert "Marcus Aurelius" in p1["author"] and "Meditations" in p1["work"], p1["author"]
    assert p1["index"].startswith("01 / 12"), p1["index"]
    assert p1["prompt"]["hidden"] is True, "prompt should hide while a drawer is open"
    assert p1["hasDrawerClass"] is True, "body.has-drawer should clear lower chrome while a sheet is open"
    assert p1["quoteCount"] == 0, "journal should start empty"
    assert p1["timer"]["state"] == "idle" and p1["timer"]["durationMin"] == 5, p1["timer"]
    a["passage1"] = p1

    # flip page with the arrow → passage 02 (Seneca)
    await js("() => document.querySelector('#book-reader [data-next]').click()")
    p2 = await js(
        """() => ({
            snap: window.__readingAtlas.bookReader.snapshot(),
            en: document.querySelector('[data-en]').textContent,
            ko: document.querySelector('[data-ko]').textContent,
            author: document.querySelector('[data-author]').textContent,
            index: document.querySelector('[data-index]').textContent,
            saveLabel: document.querySelector('[data-save-label]').textContent,
            pagerCount: document.querySelector('[data-count]').textContent
        })"""
    )
    assert p2["snap"]["index"] == 1 and p2["snap"]["quoteId"] == "seneca-ep-2", p2["snap"]
    assert "craves more" in p2["en"] and "욕망" in p2["ko"], (p2["en"], p2["ko"])
    assert "Seneca" in p2["author"] and p2["index"].startswith("02 / 12"), p2
    assert p2["pagerCount"].startswith("02 / 12"), p2
    assert p2["saveLabel"] == "Save Quote", p2
    a["passage2"] = p2

    # save quote + write margin note → both land in localStorage
    note_text = "적게 가져도 충분히 부유할 수 있다."
    await js("() => document.querySelector('#book-reader [data-save]').click()")
    saved_state = await js("() => window.__readingAtlas.bookReader.snapshot()")
    assert saved_state["saved"] is True, saved_state
    await js(
        """(note) => {
            const t = document.querySelector('#book-reader [data-note-input]');
            t.value = note;
            t.dispatchEvent(new Event('input', { bubbles: true }));
        }""",
        note_text,
    )
    await js("() => document.querySelector('#book-reader [data-save-note]').click()")
    stored = await js("(k) => JSON.parse(localStorage.getItem(k))", JOURNAL_KEY)
    assert stored and "seneca-ep-2" in stored["quotes"], stored
    assert stored["quotes"]["seneca-ep-2"]["note"] == note_text, stored["quotes"]["seneca-ep-2"]
    assert stored["quotes"]["seneca-ep-2"]["savedAt"], stored["quotes"]["seneca-ep-2"]
    assert stored["quotes"]["seneca-ep-2"]["noteAt"], stored["quotes"]["seneca-ep-2"]
    a["storedQuote"] = stored["quotes"]["seneca-ep-2"]

    # contemplation timer: 5 / 15 / 25 selectable, start, progress bar, minutes recorded
    durations = {}
    for mins in (5, 15, 25):
        await js("(m) => document.querySelector(`#book-reader [data-min=\"${m}\"]`).click()", mins)
        durations[mins] = await js(
            """() => ({
                time: document.querySelector('[data-time]').textContent,
                active: document.querySelector('.contemplate__durations button.is-active')?.dataset.min,
                timer: window.__readingAtlas.bookReader.timer()
            })"""
        )
        assert durations[mins]["active"] == str(mins), durations[mins]
        assert durations[mins]["time"] == f"{mins:02d}:00", durations[mins]
    await js("() => document.querySelector('#book-reader [data-min=\"15\"]').click()")
    await js("() => document.querySelector('#book-reader [data-timer]').click()")
    timer_live = await js("() => window.__readingAtlas.bookReader.timer()")
    assert timer_live["state"] == "running" and timer_live["durationMin"] == 15, timer_live
    timer_ff = await js("() => window.__readingAtlas.bookReader.advanceTimer(240)")
    assert timer_ff["state"] == "running" and 235 <= timer_ff["elapsedSeconds"] <= 245, timer_ff
    assert abs(timer_ff["progress"] - 240 / 900) < 0.02, timer_ff
    assert timer_ff["journalContemplationSeconds"] == 240, timer_ff
    ui_timer = await js(
        """() => ({
            time: document.querySelector('[data-time]').textContent,
            fill: document.querySelector('[data-fill]').style.width,
            toggle: document.querySelector('[data-timer]').textContent,
            status: document.querySelector('[data-note-status]').textContent,
            frames: window.__readingAtlas.stats().frames
        })"""
    )
    assert ui_timer["time"].startswith("11:0") or ui_timer["time"].startswith("10:5"), ui_timer
    assert ui_timer["toggle"] == "Pause", ui_timer
    assert ui_timer["status"].startswith("Saved"), ui_timer
    a["durations"] = durations
    a["timer"] = {"live": timer_live, "afterFastForward": timer_ff, "ui": ui_timer}

    # screenshot: Book Reader open with EN/KO passage + timer + margin note (High)
    bookreader_shot = os.path.join(out, "reading-atlas-v1-bookreader.png")
    await snap(page, bookreader_shot)
    a["bookreaderShot"] = bookreader_shot
    a["bookreaderSceneStd"] = check_scene_rendered(bookreader_shot, "bookreader")

    # Remaining frame-heavy steps run on the Standard tier so SwiftShader cannot
    # drop the WebGL context mid-run.
    await js("() => window.__readingAtlas.setQuality('standard')")
    await frames(page, 2)

    # close reader → prompt returns (still at desk), lower chrome restored
    await js("() => document.querySelector('#book-reader [data-close]').click()")
    await frames(page, 2)
    after_close = await js(
        """() => ({
            open: window.__readingAtlas.bookReader.snapshot().open,
            prompt: window.__readingAtlas.promptInfo(),
            explore: window.__readingAtlas.exploreInfo(),
            hasDrawerClass: document.body.classList.contains('has-drawer')
        })"""
    )
    assert after_close["open"] is False, after_close
    assert after_close["hasDrawerClass"] is False, after_close
    assert after_close["prompt"]["hidden"] is False and after_close["prompt"]["label"] == "Read at Desk", after_close["prompt"]
    a["afterClose"] = after_close

    # desktop walk layout check (CSS only; walk mode active)
    walk_layout = await js(OVERLAP_JS)
    check_layout(walk_layout, "desktop walk layout")
    a["walkLayout"] = walk_layout

    # AABB collision: walking left (camera-relative) toward the hero table must be
    # stopped at its edge (table top max x = -1.07; with the 0.27 m player radius the
    # reader centre can never pass x = -0.80) and never penetrate the furniture.
    await page.keyboard.down("a")
    x_samples = []
    for _ in range(30):
        await frames(page, 2)
        sample = await js("() => window.__readingAtlas.exploreInfo()")
        x_samples.append({"x": sample["x"], "z": sample["z"], "speed": sample["speed"]})
        if sample["x"] <= -0.78:
            break
    await page.keyboard.up("a")
    await frames(page, 1)
    col = await js("() => window.__readingAtlas.exploreInfo()")
    min_x = min(s["x"] for s in x_samples)
    assert min_x >= -0.805, f"reader penetrated the hero reading table collider: min x {min_x}"
    assert min_x <= -0.77, f"reader should reach the table edge before being blocked: min x {min_x}"
    assert abs(col["z"] - 2.62) < 0.5, col
    a["collision"] = {"minX": min_x, "samples": x_samples, "final": {"x": col["x"], "z": col["z"]}}

    # MY STUDY — shows saved quote + note + quiet minutes; one-click Markdown export
    await js("() => document.querySelector('#btn-study').click()")
    study = await js(
        """() => ({
            open: document.querySelector('#journal-drawer').classList.contains('is-open'),
            text: document.querySelector('#journal-drawer').innerText,
            stats: {
                quotes: document.querySelector('[data-stat-quotes]').textContent,
                notes: document.querySelector('[data-stat-notes]').textContent,
                minutes: document.querySelector('[data-stat-minutes]').textContent
            },
            cards: document.querySelectorAll('.jcard').length,
            noteText: document.querySelector('.jcard__note p')?.textContent ?? ''
        })"""
    )
    assert study["open"] is True, study
    assert "Seneca" in study["text"] and "세네카" in study["text"], study["text"][:200]
    assert note_text in study["text"], "MY STUDY must display the saved margin note"
    assert study["noteText"] == note_text, study["noteText"]
    assert study["cards"] == 1, study["cards"]
    assert study["stats"]["quotes"] == "1" and study["stats"]["notes"] == "1", study["stats"]
    assert int(study["stats"]["minutes"]) >= 4, study["stats"]
    await frames(page, 2)
    study_shot = os.path.join(out, "reading-atlas-v1-study.png")
    await snap(page, study_shot)
    a["study"] = {k: study[k] for k in ("stats", "cards", "noteText")}
    a["studyShot"] = study_shot
    a["studySceneStd"] = check_scene_rendered(study_shot, "study")

    # one-click Markdown export → real download containing the note
    async with page.expect_download(timeout=15000) as dl_info:
        await js("() => document.querySelector('#journal-drawer [data-export]').click()")
    download = await dl_info.value
    dl_path = await download.path()
    md = open(dl_path, "r", encoding="utf-8").read()
    assert download.suggested_filename.startswith("reading-atlas-study-") and download.suggested_filename.endswith(".md"), download.suggested_filename
    assert note_text in md and "Seneca" in md and "Quotes collected" in md, md[:300]
    a["export"] = {"filename": download.suggested_filename, "bytes": len(md.encode("utf-8")), "hasNote": note_text in md}

    md_api = await js("() => window.__readingAtlas.journalMarkdown()")
    assert md_api == md, "debug Markdown should match the downloaded file"

    await js("() => document.querySelector('#journal-drawer [data-close]').click()")
    await frames(page, 2)
    still = await js("() => window.__readingAtlas.exploreInfo()")
    assert still["active"] is True, still

    # ---- Proximity anchors: seat (sit/stand) · bookshelf · portal ----
    anchors = await js("() => window.__readingAtlas.anchors()")
    kinds = {}
    for an in anchors:
        kinds[an["kind"]] = kinds.get(an["kind"], 0) + 1
    assert kinds.get("seat") == 24 and kinds.get("reading_spot") == 8 and kinds.get("bookshelf") == 6 and kinds.get("portal") == 1, kinds
    a["anchorCounts"] = kinds
    seat = next(an for an in anchors if an["kind"] == "seat")
    shelf = next(an for an in anchors if an["id"] == "shelf-w-1")
    portal = next(an for an in anchors if an["kind"] == "portal")

    # seat — Sit / Read → seated at seat_y 0.45, book reader opens, camera stays above floor
    await js("(p) => window.__readingAtlas.teleport(p[0], p[1])", seat["standPoint"])
    await frames(page, 2)
    seat_prompt = await js("() => window.__readingAtlas.promptInfo()")
    assert seat_prompt["hidden"] is False and seat_prompt["label"] == "Sit / Read", seat_prompt
    await js("() => window.__readingAtlas.interact()")
    await page.wait_for_function("() => document.querySelector('#book-reader').classList.contains('is-open')", timeout=5000)
    await frames(page, 5)
    seated = await js(
        """() => ({
            ex: window.__readingAtlas.exploreInfo(),
            br: window.__readingAtlas.bookReader.snapshot(),
            pose: window.__readingAtlas.readerInfo().pose,
            live: window.__readingAtlas.readerInfo().live
        })"""
    )
    assert seated["ex"]["seated"] is True and seated["ex"]["seatId"] == seat["id"], seated["ex"]
    assert seated["br"]["open"] is True, seated["br"]
    assert seated["pose"]["seatBlend"] > 0.5 and seated["pose"]["state"] == "read", seated["pose"]
    assert seated["ex"]["camY"] >= 0.55, seated["ex"]
    assert seated["live"]["y"] < -0.05, f"seated sink not applied: {seated['live']}"
    a["seat"] = {"prompt": seat_prompt, "seated": {"seatId": seated["ex"]["seatId"], "pose": seated["pose"], "liveY": seated["live"]["y"]}}

    # close book → prompt becomes Stand Up → interact stands the reader back behind the chair
    await js("() => document.querySelector('#book-reader [data-close]').click()")
    await frames(page, 2)
    stand_prompt = await js("() => window.__readingAtlas.promptInfo()")
    assert stand_prompt["hidden"] is False and stand_prompt["label"] == "Stand Up", stand_prompt
    await js("() => window.__readingAtlas.interact()")
    await frames(page, 2)
    stood = await js("() => window.__readingAtlas.exploreInfo()")
    assert stood["seated"] is False, stood
    assert abs(stood["x"] - seat["standPoint"][0]) < 0.06 and abs(stood["z"] - seat["standPoint"][1]) < 0.06, stood
    a["standUp"] = {"x": stood["x"], "z": stood["z"], "standPoint": seat["standPoint"]}

    # bookshelf — Browse Shelf opens the next uncollected passage (index 2, Epictetus)
    await js("(a) => window.__readingAtlas.teleport(a[0], a[2])", shelf["position"])
    await frames(page, 2)
    shelf_prompt = await js("() => window.__readingAtlas.promptInfo()")
    assert shelf_prompt["hidden"] is False and shelf_prompt["label"] == "Browse Shelf", shelf_prompt
    await js("() => window.__readingAtlas.interact()")
    shelf_book = await js("() => window.__readingAtlas.bookReader.snapshot()")
    assert shelf_book["open"] is True and shelf_book["quoteId"] == "epictetus-ench-5", shelf_book
    a["bookshelf"] = {"prompt": shelf_prompt, "passage": shelf_book["quoteId"]}
    await js("() => document.querySelector('#book-reader [data-close]').click()")
    await frames(page, 1)

    # portal — Enter Portal opens ATLAS · 40
    await js("(a) => window.__readingAtlas.teleport(a[0], a[2] + 0.7)", portal["position"])
    await frames(page, 2)
    portal_prompt = await js("() => window.__readingAtlas.promptInfo()")
    assert portal_prompt["hidden"] is False and portal_prompt["label"] == "Enter Portal · Atlas", portal_prompt
    await js("() => window.__readingAtlas.interact()")
    await page.wait_for_function("() => document.querySelectorAll('.atlas-card').length === 40", timeout=15000)
    portal_atlas = await js("() => ({open: document.querySelector('#atlas-drawer').classList.contains('is-open'), state: window.__readingAtlas.atlasState()})")
    assert portal_atlas["open"] is True and portal_atlas["state"]["total"] == 40, portal_atlas
    a["portal"] = {"prompt": portal_prompt, "atlasOpen": True}
    # details accordion expands real metadata/specs
    detail = await js(
        """() => {
            const c = document.querySelector('.atlas-card');
            c.querySelector('[data-details]').click();
            const d = c.querySelector('.atlas-card__detail');
            return { hidden: d.hidden, text: d.innerText.slice(0, 200), expanded: c.classList.contains('is-expanded') };
        }"""
    )
    assert detail["hidden"] is False and detail["expanded"] is True and "architect" in detail["text"].lower(), detail
    a["atlasDetails"] = detail
    await js("() => window.__readingAtlas.closeDrawer()")
    await frames(page, 1)

    # MY STUDY "Read" button jumps straight to the collected passage
    await js("() => document.querySelector('#btn-study').click()")
    await js("() => document.querySelector('.jcard [data-read]').click()")
    jump = await js("() => ({br: window.__readingAtlas.bookReader.snapshot(), study: document.querySelector('#journal-drawer').classList.contains('is-open')})")
    assert jump["br"]["open"] is True and jump["br"]["index"] == 1 and jump["br"]["quoteId"] == "seneca-ep-2", jump
    assert jump["study"] is False, jump
    await js("() => document.querySelector('#book-reader [data-close]').click()")
    await frames(page, 1)

    # Sit Quietly toggle → halo quiet, cleared by walking
    await js("() => document.querySelector('.presence-chip[data-greet=\"sit\"]').click()")
    quiet = await js("() => window.__readingAtlas.presenceState()")
    assert quiet["bar"]["quiet"] is True and quiet["halo"]["quiet"] is True, quiet
    await page.keyboard.down("w")
    await frames(page, 3)
    await page.keyboard.up("w")
    quiet_after = await js("() => window.__readingAtlas.presenceState()")
    assert quiet_after["bar"]["quiet"] is False and quiet_after["halo"]["quiet"] is False, quiet_after
    a["presenceQuiet"] = {"on": quiet, "clearedByWalking": quiet_after}
    a["postAnchorsFrames"] = await js("() => window.__readingAtlas.stats().frames")

    a["collector"] = collector.summary()
    await ctx.close()
    await browser.close()
    return a


async def desktop_b(p, url, out, collector, results):
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    page = await ctx.new_page()
    collector.attach(page)
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)

    b = results["desktopB"] = {}
    js = page.evaluate

    # enter WALK (synthetic click) + hold W straight down the central aisle
    await js("() => document.querySelector('#btn-walk').click()")
    await page.keyboard.down("w")
    await frames(page, 10)
    mid = await js("() => ({explore: window.__readingAtlas.exploreInfo(), prompt: window.__readingAtlas.promptInfo()})")
    before = {"x": -0.62, "z": 2.62}
    assert mid["explore"]["active"] and mid["explore"]["following"], mid["explore"]
    moved_short = ((mid["explore"]["x"] - before["x"]) ** 2 + (mid["explore"]["z"] - before["z"]) ** 2) ** 0.5
    assert moved_short > 0.3, f"reader did not walk: {moved_short:.3f} m"
    assert mid["explore"]["speed"] > 0.5, mid["explore"]

    # presence: Wave chip → halo burst above the reader
    await js("() => document.querySelector('.presence-chip[data-greet=\"wave\"]').click()")
    bar_state = await js("() => window.__readingAtlas.presenceState()")
    assert bar_state["bar"]["activeBurst"] == "wave" and bar_state["halo"]["burst"] == "wave", bar_state
    await frames(page, 2)
    presence = await js("() => window.__readingAtlas.presenceState()")
    assert presence["halo"]["burst"] == "wave", presence

    # screenshot: desktop 1280×720 in Walk mode (High)
    walk_shot = os.path.join(out, "reading-atlas-v1-walk.png")
    await snap(page, walk_shot)
    b["walkShot"] = walk_shot
    b["walkSceneStd"] = check_scene_rendered(walk_shot, "walk")
    await page.keyboard.up("w")
    await frames(page, 1)
    b["presence"] = presence
    b["walkShort"] = {"before": before, "mid": {"x": mid["explore"]["x"], "z": mid["explore"]["z"]}, "moved": round(moved_short, 3)}

    # ATLAS · 40 (still High for the screenshot)
    await js("() => document.querySelector('#btn-atlas').click()")
    await page.wait_for_function("() => document.querySelectorAll('.atlas-card').length === 40", timeout=15000)
    atlas = await js(
        """() => ({
            state: window.__readingAtlas.atlasState(),
            text: document.querySelector('#atlas-drawer').innerText.slice(0, 600),
            liveCards: Array.from(document.querySelectorAll('.atlas-card.is-live')).map(c => c.dataset.id),
            soonBadges: document.querySelectorAll('.atlas-card__status.is-soon').length,
            liveBadges: document.querySelectorAll('.atlas-card__status.is-live').length,
            tabs: Array.from(document.querySelectorAll('.atlas-tab')).map(b => b.textContent),
            showing: document.querySelector('[data-showing]').textContent
        })"""
    )
    st = atlas["state"]
    assert st["loaded"] and not st["failed"], st
    assert st["total"] == 40 and st["visible"] == 40, st
    assert st["liveIds"] == ["peabody"], st
    assert st["comingSoon"] == 39, st
    assert st["links"] == 0, "atlas must not contain any links (zero fake/broken links)"
    assert atlas["liveCards"] == ["peabody"] and atlas["liveBadges"] == 1 and atlas["soonBadges"] == 39, atlas
    text_l = atlas["text"].lower()
    assert "george peabody library" in text_l and "live in 3d" in text_l, atlas["text"]
    assert atlas["showing"] == "Showing 40 of 40 sites", atlas["showing"]

    # era filter: Ancient → 4 visible; back to All → 40
    await js("() => document.querySelector('.atlas-tab[data-filter=\"ancient\"]').click()")
    ancient = await js("() => window.__readingAtlas.atlasState()")
    assert ancient["visible"] == 4 and ancient["activeTab"] == "ancient", ancient
    await js("() => document.querySelector('.atlas-tab[data-filter=\"all\"]').click()")
    all_again = await js("() => window.__readingAtlas.atlasState()")
    assert all_again["visible"] == 40, all_again

    # mark visited + saved on the first card → persisted in localStorage
    first_id = await js("() => document.querySelector('.atlas-card').dataset.id")
    await js(
        """() => {
            const c = document.querySelector('.atlas-card');
            c.querySelector('[data-visit]').click();
            c.querySelector('[data-save]').click();
        }"""
    )
    marks = await js(
        """(k) => ({
            state: window.__readingAtlas.atlasState(),
            stored: JSON.parse(localStorage.getItem(k)).atlas,
            label: document.querySelector('[data-marks]').textContent
        })""",
        JOURNAL_KEY,
    )
    assert first_id in marks["stored"]["visited"] and first_id in marks["stored"]["saved"], marks
    assert marks["label"] == "Visited 1 · Saved 1", marks["label"]
    atlas_shot = os.path.join(out, "reading-atlas-v1-atlas.png")
    await snap(page, atlas_shot)
    b["atlasSceneStd"] = check_scene_rendered(atlas_shot, "atlas")
    b["atlas"] = {
        "state": st,
        "tabs": atlas["tabs"],
        "ancientVisible": ancient["visible"],
        "marks": marks,
        "shot": atlas_shot,
    }

    # switch to Standard for the remaining frame-heavy checks (SwiftShader High
    # can lose its WebGL context after ~55 frames in one tab)
    await js("() => window.__readingAtlas.closeDrawer()")
    await js("() => window.__readingAtlas.setQuality('standard')")
    await frames(page, 2)
    b["qualityForChecks"] = await js("() => window.__readingAtlas.stats().quality")
    assert b["qualityForChecks"] == "standard"

    # desktop walk layout check (CSS only; walk mode still active)
    walk_layout = await js(OVERLAP_JS)
    check_layout(walk_layout, "desktop walk layout (B)")
    b["walkLayout"] = walk_layout

    # movement round 2 + camera floor sampling (camera-relative W = down the aisle)
    before2 = await js("() => window.__readingAtlas.exploreInfo()")
    await page.keyboard.down("w")
    samples = []
    min_cam_y = 999.0
    for _ in range(6):
        await frames(page, 5)
        info = await js("() => window.__readingAtlas.exploreInfo()")
        samples.append({"x": info["x"], "z": info["z"], "camY": info["camY"], "speed": info["speed"]})
        min_cam_y = min(min_cam_y, info["camY"])
    await page.keyboard.up("w")
    await frames(page, 2)
    after = await js("() => window.__readingAtlas.exploreInfo()")
    moved = ((after["x"] - before["x"]) ** 2 + (after["z"] - before["z"]) ** 2) ** 0.5
    assert moved > 1.2, f"reader did not move enough: {moved:.3f} m"
    assert min_cam_y >= 0.55, f"camera dipped below the marble floor clamp: {min_cam_y}"
    assert any(s["speed"] > 0.5 for s in samples), samples
    assert -5.1 <= after["x"] <= 5.1 and -12.8 <= after["z"] <= 12.8, after
    b["movement"] = {
        "before": {"x": before["x"], "z": before["z"]},
        "after": {"x": after["x"], "z": after["z"]},
        "movedMeters": round(moved, 3),
        "minCameraY": round(min_cam_y, 3),
        "samples": samples,
    }

    # sound toggle (OFF by default → ON → OFF) — trusted clicks for AudioContext user activation
    sound_before = await js("() => ({btn: document.querySelector('#btn-sound').getAttribute('aria-pressed'), snd: window.__readingAtlas.soundState()})")
    assert sound_before["btn"] == "false" and sound_before["snd"]["enabled"] is False, sound_before
    await page.click("#btn-sound")
    await page.wait_for_timeout(300)
    sound_on = await js("() => ({btn: document.querySelector('#btn-sound').getAttribute('aria-pressed'), snd: window.__readingAtlas.soundState(), label: document.querySelector('[data-sound-long]').textContent})")
    assert sound_on["btn"] == "true" and sound_on["snd"]["enabled"] is True, sound_on
    assert "On" in sound_on["label"], sound_on
    await page.click("#btn-sound")
    await page.wait_for_timeout(300)
    sound_off = await js("() => ({btn: document.querySelector('#btn-sound').getAttribute('aria-pressed'), snd: window.__readingAtlas.soundState()})")
    assert sound_off["btn"] == "false" and sound_off["snd"]["enabled"] is False, sound_off
    b["sound"] = {"before": sound_before, "on": sound_on, "off": sound_off}

    # exit WALK → back to orbit preset, reader stands
    await js("() => document.querySelector('#btn-walk').click()")
    await frames(page, 6)
    exited = await js(
        """() => ({
            explore: window.__readingAtlas.exploreInfo(),
            preset: document.querySelector('.preset.is-active')?.textContent ?? '',
            walkingClass: document.body.classList.contains('is-walking'),
            walkPressed: document.querySelector('#btn-walk').getAttribute('aria-pressed'),
            prompt: window.__readingAtlas.promptInfo()
        })"""
    )
    assert exited["explore"]["active"] is False and exited["explore"]["following"] is False, exited["explore"]
    assert exited["walkingClass"] is False and exited["walkPressed"] == "false", exited
    assert "Entrance" in exited["preset"], exited["preset"]
    assert exited["prompt"]["hidden"] is True, exited["prompt"]
    b["walkExit"] = exited

    b["collector"] = collector.summary()
    await ctx.close()
    await browser.close()
    return b


# --------------------------------------------------------------------------- #
# Mobile C — 360×640 touch layout, joystick move, tap prompt, Book Reader sheet
# --------------------------------------------------------------------------- #

async def mobile_c(p, url, out, collector, results):
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx = await browser.new_context(
        viewport={"width": 360, "height": 640},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        user_agent=MOBILE_UA,
    )
    page = await ctx.new_page()
    collector.attach(page)
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    await frames(page, 3)

    m = results["mobile"] = {}

    is_touch = await page.evaluate("() => window.__readingAtlas.isTouch")
    assert is_touch is True, "mobile context should be detected as touch"
    quality = await page.evaluate("() => window.__readingAtlas.stats().quality")
    assert quality == "standard", quality

    default_layout = await page.evaluate(OVERLAP_JS)
    check_layout(default_layout, "mobile default layout")
    m["defaultLayout"] = default_layout

    # enter WALK via tap
    await page.tap("#btn-walk")
    await frames(page, 6)
    m_walk = await page.evaluate(
        """() => ({
            explore: window.__readingAtlas.exploreInfo(),
            prompt: window.__readingAtlas.promptInfo(),
            joystickVisible: !document.querySelector('#joystick-root').hidden,
            joystickDisplay: getComputedStyle(document.querySelector('.joystick__base')).display,
            presetsDisplay: getComputedStyle(document.querySelector('.presets-wrap')).display,
            walkPressed: document.querySelector('#btn-walk').getAttribute('aria-pressed')
        })"""
    )
    assert m_walk["walkPressed"] == "true", m_walk
    assert m_walk["explore"]["active"] and m_walk["explore"]["following"], m_walk["explore"]
    assert m_walk["joystickVisible"] is True, "joystick must show in touch walk mode"
    assert m_walk["presetsDisplay"] == "none", "presets strip should hide on mobile walk mode"
    assert m_walk["prompt"]["hidden"] is False and m_walk["prompt"]["label"] == "Read at Desk", m_walk["prompt"]
    assert m_walk["prompt"]["key"] == "Tap", m_walk["prompt"]
    m["walkEnter"] = m_walk

    walk_layout = await page.evaluate(OVERLAP_JS)
    check_layout(walk_layout, "mobile walk layout")
    m["walkLayout"] = walk_layout

    # drag the hairline joystick with a real pointer → reader moves
    box = await page.locator(".joystick__base").bounding_box()
    assert box, "joystick base missing"
    cx = box["x"] + box["width"] / 2
    cy = box["y"] + box["height"] / 2
    before = await page.evaluate("() => window.__readingAtlas.exploreInfo()")
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + 2, cy - 28, steps=6)
    for _ in range(4):
        await frames(page, 4)
    mid = await page.evaluate("() => window.__readingAtlas.exploreInfo()")
    moved = ((mid["x"] - before["x"]) ** 2 + (mid["z"] - before["z"]) ** 2) ** 0.5
    assert moved > 0.2, f"joystick drag did not move the reader ({moved:.3f} m)"
    assert mid["speed"] > 0.3, mid
    assert mid["camY"] >= 0.55, mid

    # screenshot: Mobile 360×640 with touch controls clean (joystick deflected, walking)
    mobile_shot = os.path.join(out, "reading-atlas-v1-mobile.png")
    await snap(page, mobile_shot)
    m["mobileShot"] = mobile_shot
    m["mobileSceneStd"] = check_scene_rendered(mobile_shot, "mobile")
    await page.mouse.up()
    await frames(page, 2)
    after = await page.evaluate("() => window.__readingAtlas.exploreInfo()")
    m["joystickMove"] = {
        "before": {"x": before["x"], "z": before["z"]},
        "mid": {"x": mid["x"], "z": mid["z"], "speed": mid["speed"]},
        "movedMeters": round(moved, 3),
        "releasedSpeed": after["speed"],
    }

    # tap the proximity chip (should still be in reach of the desk spot)
    prompt_now = await page.evaluate("() => window.__readingAtlas.promptInfo()")
    assert prompt_now["hidden"] is False, prompt_now
    await page.tap("#prompt-chip")
    await page.wait_for_selector("#book-reader.is-open", timeout=10000)
    await page.wait_for_timeout(250)
    sheet = await page.evaluate(
        """() => {
            const el = document.querySelector('#book-reader');
            const r = el.getBoundingClientRect();
            return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), vw: innerWidth, vh: innerHeight,
                     index: document.querySelector('[data-index]').textContent,
                     en: document.querySelector('[data-en]').textContent.slice(0, 40),
                     overflowX: document.documentElement.scrollWidth > innerWidth + 1 };
        }"""
    )
    assert abs(sheet["w"] - 360) <= 1 and sheet["h"] == 640, sheet
    assert sheet["index"].startswith("01 / 12"), sheet
    assert sheet["overflowX"] is False, sheet
    m["bookReaderSheet"] = sheet
    await page.tap("#book-reader [data-close]")
    await page.wait_for_selector("#book-reader:not(.is-open)", timeout=5000)

    m["collector"] = collector.summary()
    await ctx.close()
    await browser.close()
    return m


# --------------------------------------------------------------------------- #
# main
# --------------------------------------------------------------------------- #

async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", default=DEFAULT_DIST)
    parser.add_argument("--out", default="/workspace/browser")
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)

    server, port = start_static_server(args.dist)
    url = f"http://127.0.0.1:{port}/"
    print(f"[verify] serving {args.dist} at {url}", flush=True)

    results = {"url": url, "screenshots": {}}
    collectors = {}

    async with async_playwright() as p:
        for name, fn, required in (
            ("desktopA", desktop_a, ["reading-atlas-v1-bookreader.png", "reading-atlas-v1-study.png"]),
            ("desktopB", desktop_b, ["reading-atlas-v1-walk.png", "reading-atlas-v1-atlas.png"]),
            ("mobile", mobile_c, ["reading-atlas-v1-mobile.png"]),
        ):
            col = Collector()
            collectors[name] = col
            print(f"[verify] ---- {name} ----", flush=True)
            try:
                part = await fn(p, url, args.out, col, results)
            except Exception:
                print(f"[verify] {name} FAILED; collector so far:", flush=True)
                print(json.dumps(col.summary(), ensure_ascii=False, indent=2)[:3000], flush=True)
                server.shutdown()
                raise
            print(f"[verify] {name} OK", flush=True)
            for shot in required:
                results["screenshots"][shot] = os.path.join(args.out, shot)

    server.shutdown()

    total = {
        "console_errors": sum(len(c.console_errors) for c in collectors.values()),
        "page_errors": sum(len(c.page_errors) for c in collectors.values()),
        "failed_requests": sum(len(c.failed_requests) for c in collectors.values()),
        "bad_responses": sum(len(c.bad_responses) for c in collectors.values()),
        "shader_errors": sum(len(c.shader_errors) for c in collectors.values()),
        "swiftshader_context_lost": sum(len(c.context_lost) for c in collectors.values()),
        "console_warnings": sum(len(c.console_warnings) for c in collectors.values()),
    }
    results["totals"] = total
    results["perContext"] = {k: c.summary() for k, c in collectors.items()}

    failed = (
        total["console_errors"] or total["page_errors"] or total["failed_requests"]
        or total["bad_responses"] or total["shader_errors"]
    )
    results["passed"] = not failed

    report_path = os.path.join(args.out, "reading-atlas-v1-verify.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)

    print("\n===== SUMMARY =====")
    print(json.dumps({"totals": total, "passed": results["passed"], "report": report_path,
                      "screenshots": results["screenshots"]}, ensure_ascii=False, indent=2))
    if failed:
        print("ERRORS FOUND:")
        print(json.dumps(results["perContext"], ensure_ascii=False, indent=2))
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
