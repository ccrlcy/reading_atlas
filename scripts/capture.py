#!/usr/bin/env python3
"""Playwright capture + verification harness for the Reading Atlas Peabody scene.

Usage:
  python3 scripts/capture.py [--url http://127.0.0.1:4173/] [--out /workspace/browser] [--only day,dusk,...]

Captures the required desktop/mobile screenshots, collects console errors, page
errors, failed network requests and renderer statistics, and checks the UI
overlay boxes for overlap.
"""
import argparse
import asyncio
import functools
import http.server
import json
import os
import sys
import threading

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

DEFAULT_DIST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dist")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def start_static_server(dist_dir, port):
    handler = functools.partial(QuietHandler, directory=dist_dir)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server

LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]

OVERLAP_JS = """
() => {
  const sels = ['.plate', '.top-nav', '.presets', '.modes'];
  const boxes = {};
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    boxes[s] = { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
                 right: +(r.x + r.width).toFixed(1), bottom: +(r.y + r.height).toFixed(1) };
  }
  const vw = window.innerWidth, vh = window.innerHeight;
  const overlaps = [];
  const keys = Object.keys(boxes);
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = boxes[keys[i]], b = boxes[keys[j]];
    const ix = Math.min(a.right, b.right) - Math.max(a.x, b.x);
    const iy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
    if (ix > 0.5 && iy > 0.5) overlaps.push({ a: keys[i], b: keys[j], ix: +ix.toFixed(1), iy: +iy.toFixed(1) });
  }
  const out = [];
  for (const [k, b] of Object.entries(boxes)) {
    if (b.x < -0.5 || b.y < -0.5 || b.right > vw + 0.5 || b.bottom > vh + 0.5) out.push({ el: k, box: b });
  }
  // text clipping check: interactive buttons whose scrollWidth exceeds clientWidth
  const clipped = [];
  document.querySelectorAll('.preset, .seg__btn, .nav-btn').forEach(el => {
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
      clipped.push({ text: el.textContent.trim(), sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight });
    }
  });
  return { viewport: [vw, vh], boxes, overlaps, outOfViewport: out, clipped };
}
"""


class Collector:
    def __init__(self):
        self.console_errors = []
        self.console_warnings = []
        self.page_errors = []
        self.failed_requests = []
        self.bad_responses = []
        self.all_console = []

    def attach(self, page):
        page.on("console", lambda m: self._console(m))
        page.on("pageerror", lambda e: self.page_errors.append(str(e)))
        page.on("requestfailed", lambda r: self.failed_requests.append(f"{r.method} {r.url} :: {r.failure}"))
        page.on("response", lambda r: self.bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)

    def _console(self, m):
        t = m.type
        txt = m.text
        self.all_console.append(f"[{t}] {txt}")
        if t == "error":
            self.console_errors.append(txt)
        elif t == "warning":
            self.console_warnings.append(txt)

    def summary(self):
        benign = [w for w in self.console_warnings if "CONTEXT_LOST_WEBGL" in w or "context lost" in w]
        real = [w for w in self.console_warnings if w not in benign]
        return {
            "console_errors": self.console_errors,
            "console_warnings": real[:20],
            "benign_context_close_warnings": benign[:5],
            "page_errors": self.page_errors,
            "failed_requests": self.failed_requests,
            "bad_responses": self.bad_responses,
        }


async def wait_ready(page, timeout=180000):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=timeout)


async def frames(page, n):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def snap(page, path):
    """Freeze the render loop so the screenshot is a complete presented frame
    (SwiftShader frames take hundreds of ms; a live capture can catch a partial buffer)."""
    await page.evaluate("() => window.__readingAtlas.pause()")
    await page.wait_for_timeout(500)
    await page.screenshot(path=path, type="png")
    await page.evaluate("() => window.__readingAtlas.resume()")
    await frames(page, 1)


async def shot_desktop(browser, url, out, name, preset, theme, collector, extra=None, wait_ms=1900):
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    page = await ctx.new_page()
    collector.attach(page)
    t0 = asyncio.get_event_loop().time()
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    t_ready = asyncio.get_event_loop().time() - t0
    await page.evaluate("() => window.__readingAtlas.setTheme('day', true)")
    await page.evaluate("(p) => window.__readingAtlas.setPreset(p, true)", preset)
    if theme != "day":
        await page.evaluate("(t) => window.__readingAtlas.setTheme(t, true)", theme)
    if extra:
        await page.evaluate(extra)
    await frames(page, 4)
    await page.wait_for_timeout(wait_ms)
    await frames(page, 1)
    stats = await page.evaluate("() => window.__readingAtlas.stats()")
    path = os.path.join(out, name)
    await snap(page, path)
    ui = await page.evaluate(OVERLAP_JS)
    print(f"[desktop] {name} ready_in={t_ready:.1f}s stats={json.dumps(stats)}")
    print(f"   ui overlaps={ui['overlaps']} out={ui['outOfViewport']} clipped={ui['clipped']}")
    await ctx.close()
    return {"shot": name, "stats": stats, "ui": ui}


async def shot_mobile(browser, url, out, name, collector):
    ctx = await browser.new_context(
        viewport={"width": 360, "height": 640},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    )
    page = await ctx.new_page()
    collector.attach(page)
    t0 = asyncio.get_event_loop().time()
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    t_ready = asyncio.get_event_loop().time() - t0
    await page.evaluate("() => window.__readingAtlas.setPreset('entrance', true)")
    await frames(page, 4)
    await page.wait_for_timeout(1700)
    await frames(page, 1)
    stats = await page.evaluate("() => window.__readingAtlas.stats()")
    path = os.path.join(out, name)
    await snap(page, path)
    ui = await page.evaluate(OVERLAP_JS)
    print(f"[mobile] {name} ready_in={t_ready:.1f}s stats={json.dumps(stats)}")
    print(f"   ui overlaps={ui['overlaps']} out={ui['outOfViewport']} clipped={ui['clipped']}")
    print(f"   boxes={json.dumps(ui['boxes'])}")
    await ctx.close()
    return {"shot": name, "stats": stats, "ui": ui}


async def interactive_checks(browser, url, collector):
    """Exercise the UI: dossier drawer, hide UI, theme toggle, preset click, quality toggle."""
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    page = await ctx.new_page()
    collector.attach(page)
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    await frames(page, 2)
    res = {}
    # 1. dossier drawer
    await page.click('[data-action="drawer"]')
    await page.wait_for_timeout(1200)
    await frames(page, 2)
    await page.wait_for_timeout(400)
    res["drawer_open"] = await page.evaluate("() => document.querySelector('#dossier').classList.contains('is-open')")
    res["drawer_aria"] = await page.evaluate("() => document.querySelector('#dossier').getAttribute('aria-hidden')")
    res["drawer_box"] = await page.evaluate("() => { const r = document.querySelector('#dossier').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width), Math.round(r.height)]; }")
    await snap(page, os.path.join(OUT_DIR, "reading-atlas-peabody-dossier.png"))
    await page.click('.dossier__close')
    await page.wait_for_timeout(1200)
    await frames(page, 1)
    res["drawer_closed"] = await page.evaluate("() => !document.querySelector('#dossier').classList.contains('is-open')")
    # 2. hide UI (day) + show UI
    await page.click('[data-action="hide"]')
    await frames(page, 2)
    await page.wait_for_timeout(800)
    res["chrome_hidden"] = await page.evaluate("() => document.querySelector('#chrome').classList.contains('is-hidden')")
    res["show_ui_visible"] = await page.evaluate("() => { const b = document.querySelector('#show-ui'); return b && !b.hidden && getComputedStyle(b).display !== 'none'; }")
    await snap(page, os.path.join(OUT_DIR, "reading-atlas-peabody-noui.png"))
    await page.click('#show-ui')
    await page.wait_for_timeout(700)
    res["chrome_back"] = await page.evaluate("() => !document.querySelector('#chrome').classList.contains('is-hidden')")
    # 3. theme toggle via click (damped, non-instant — real user path)
    await page.click('[data-theme="dusk"]')
    await page.wait_for_timeout(1200)
    await frames(page, 8)
    res["theme_after_click"] = await page.evaluate("() => document.body.dataset.theme")
    res["theme_btn_active"] = await page.evaluate("() => document.querySelector('.seg [data-theme].is-active')?.dataset.theme")
    res["dusk_btn_bg"] = await page.evaluate("() => getComputedStyle(document.querySelector('.seg [data-theme=\"dusk\"]')).backgroundColor")
    # 4. preset click
    await page.click('[data-preset="gallery"]')
    await page.wait_for_timeout(400)
    res["preset_after_click"] = await page.evaluate("() => document.querySelector('.preset.is-active')?.dataset.preset")
    await frames(page, 2)
    res["camera_after_preset_click"] = await page.evaluate("() => window.__readingAtlas.stats().cameraPosition")
    # 5. quality toggle (standard → high)
    await page.click('[data-quality="standard"]')
    await frames(page, 3)
    await page.wait_for_timeout(600)
    res["quality_standard_stats"] = await page.evaluate("() => window.__readingAtlas.stats()")
    await snap(page, os.path.join(OUT_DIR, "reading-atlas-peabody-standard.png"))
    await page.click('[data-quality="high"]')
    await frames(page, 3)
    await page.wait_for_timeout(900)
    await frames(page, 2)
    res["quality_high_stats"] = await page.evaluate("() => window.__readingAtlas.stats()")
    print("[interactive]", json.dumps(res))
    await ctx.close()
    return res


async def main():
    global OUT_DIR
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="")
    ap.add_argument("--dist", default=DEFAULT_DIST)
    ap.add_argument("--port", type=int, default=4173)
    ap.add_argument("--out", default="/workspace/browser")
    ap.add_argument("--only", default="day,dusk,lookup,table,mobile,interactive")
    args = ap.parse_args()
    server = None
    url = args.url
    if not url:
        server = start_static_server(args.dist, args.port)
        url = f"http://127.0.0.1:{args.port}/"
    OUT_DIR = args.out
    os.makedirs(OUT_DIR, exist_ok=True)
    only = set(args.only.split(","))
    collector = Collector()
    results = {}
    async with async_playwright() as p:
        # One fresh browser per shot: SwiftShader can drop a WebGL context after a
        # previous context is closed, which would taint the next capture.
        if "day" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["day"] = await shot_desktop(b, url, OUT_DIR, "reading-atlas-peabody-desktop-day.png", "entrance", "day", collector)
            await b.close()
        if "dusk" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["dusk"] = await shot_desktop(b, url, OUT_DIR, "reading-atlas-peabody-desktop-dusk.png", "entrance", "dusk", collector)
            await b.close()
        if "lookup" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["lookup"] = await shot_desktop(b, url, OUT_DIR, "reading-atlas-peabody-desktop-lookup.png", "lookup", "day", collector)
            await b.close()
        if "table" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["table"] = await shot_desktop(b, url, OUT_DIR, "reading-atlas-peabody-desktop-table.png", "table", "day", collector)
            await b.close()
        if "aisle" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["aisle"] = await shot_desktop(b, url, OUT_DIR, "reading-atlas-peabody-desktop-aisle.png", "aisle", "day", collector)
            await b.close()
        if "gallery" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["gallery"] = await shot_desktop(b, url, OUT_DIR, "reading-atlas-peabody-desktop-gallery.png", "gallery", "day", collector)
            await b.close()
        if "mobile" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["mobile"] = await shot_mobile(b, url, OUT_DIR, "reading-atlas-peabody-mobile.png", collector)
            await b.close()
        if "interactive" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["interactive"] = await interactive_checks(b, url, collector)
            await b.close()
    summary = collector.summary()
    print("=== NETWORK/CONSOLE SUMMARY ===")
    print(json.dumps(summary, indent=1, ensure_ascii=False))
    with open(os.path.join(OUT_DIR, "reading-atlas-capture.json"), "w") as f:
        json.dump({"results": results, "summary": summary}, f, indent=1, ensure_ascii=False)
    if server:
        server.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
