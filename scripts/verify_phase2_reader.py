#!/usr/bin/env python3
"""Phase 2 live verification harness — male reader character in the Peabody atrium.

Usage:
  python3 scripts/verify_phase2_reader.py --url https://reading-atlas.ccrlcy.workers.dev \
      --out /workspace/browser

Two cold browser loads (desktop 1280×720 High + mobile 360×640 Standard) drive every
check, so the whole run stays inside a couple of minutes even under SwiftShader:

  * screenshots — required 4: entrance (day) · reader close-up (day) · reader close-up
    (dusk 2700K) · mobile entrance (standard). Extras: aisle · reading table ·
    entrance dusk · mobile reader.
  * GLB request — HTTP 200, Content-Length 3,023,088 B (v4 rigged reader_male.glb), resource-timing transfer size.
  * placement — feet flush at y = 0.0000, height 1.700 m, clearance to the hero table.
  * idle motion — samples breathing scale.y / sway / yaw over 5.4 s and checks the
    ±0.4 % breathing envelope.
  * toggles — High→Standard (shadows off, reader stays loaded) →High→Dusk→Day.
  * errors — console errors, page errors, failed requests, HTTP ≥ 400 (must be 0).
"""
import argparse
import asyncio
import json
import os

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]

GLB_NAME = "reader_male.glb"
EXPECTED_GLB_BYTES = 3023088

# Scene-space furniture the reader must stay clear of (src/scene/furniture.ts):
# hero reading table at x = -1.55, z = 2.2 — top spans x -2.03 .. -1.07, z 0.70 .. 3.70.
TABLE_TOP_MAX_X = -1.07
READER_HEIGHT_M = 1.70
CTX_LOSS_PROBE = """(function(){
  window.__ctxLost = 0;
  document.addEventListener('webglcontextlost', function(e){
    window.__ctxLost = (window.__ctxLost || 0) + 1;
    console.warn('CTX_LOST ' + (e.target && e.target.id ? e.target.id : 'canvas'));
  }, true);
})();"""
MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
)


class Collector:
    def __init__(self):
        self.console_errors = []
        self.console_warnings = []
        self.page_errors = []
        self.failed_requests = []
        self.bad_responses = []
        self.glb_responses = []
        self.ctx_lost = []

    def attach(self, page):
        page.on("console", self._console)
        page.on("pageerror", lambda e: self.page_errors.append(str(e)))
        page.on("requestfailed", lambda r: self.failed_requests.append(f"{r.method} {r.url} :: {r.failure}"))
        page.on("response", self._response)

    def _response(self, r):
        if r.status >= 400:
            self.bad_responses.append(f"{r.status} {r.url}")
        if GLB_NAME in r.url:
            h = r.headers
            self.glb_responses.append(
                {
                    "status": r.status,
                    "url": r.url,
                    "content_length": h.get("content-length"),
                    "content_type": h.get("content-type"),
                    "content_encoding": h.get("content-encoding"),
                    "cache_control": h.get("cache-control"),
                    "cf_cache_status": h.get("cf-cache-status"),
                    "server": h.get("server"),
                }
            )

    def _console(self, m):
        if m.type == "error":
            self.console_errors.append(m.text)
        elif m.type == "warning":
            if "CTX_LOST" in m.text:
                self.ctx_lost.append(m.text)
            elif "CONTEXT_LOST_WEBGL" not in m.text and "context lost" not in m.text:
                self.console_warnings.append(m.text)

    def summary(self):
        return {
            "console_errors": self.console_errors,
            "console_warnings": self.console_warnings[:20],
            "page_errors": self.page_errors,
            "failed_requests": self.failed_requests,
            "bad_responses": self.bad_responses,
            "swiftshader_context_lost": len(self.ctx_lost),
        }


async def wait_ready(page, timeout=180000):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=timeout)
    await page.evaluate("() => window.__readingAtlas.waitReader()")
    await page.wait_for_function("() => window.__readingAtlas.stats().readerLoaded === 1", timeout=timeout)


async def frames(page, n):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def snap(page, path):
    """Freeze the render loop so the screenshot is a complete presented frame."""
    await page.evaluate("() => window.__readingAtlas.pause()")
    await page.wait_for_timeout(450)
    await page.screenshot(path=path, type="png")
    await page.evaluate("() => window.__readingAtlas.resume()")
    await frames(page, 1)


async def glb_resource(page):
    return await page.evaluate(
        """(name) => {
          const e = performance.getEntriesByType('resource').find(r => r.name.includes(name));
          if (!e) return null;
          return { name: e.name, transferSize: e.transferSize, encodedBodySize: e.encodedBodySize,
                   decodedBodySize: e.decodedBodySize, durationMs: +e.duration.toFixed(1), initiatorType: e.initiatorType };
        }""",
        GLB_NAME,
    )


def clearance_report(info):
    bmin, bmax = info["boundsMin"], info["boundsMax"]
    return {
        "heightM": info["heightM"],
        "feetY": bmin[1],
        "feetFlushAtZero": abs(bmin[1]) <= 0.0005,
        "heightMatches170": abs(info["heightM"] - READER_HEIGHT_M) <= 0.002,
        "clearanceToTableEdgeM": round(bmin[0] - TABLE_TOP_MAX_X, 3),
        "tableEdgeX": TABLE_TOP_MAX_X,
        "boundsMin": bmin,
        "boundsMax": bmax,
        "placement": info["placement"],
    }


async def apply_state(page, preset, theme):
    await page.evaluate("(p) => window.__readingAtlas.setPreset(p, true)", preset)
    await page.evaluate("(t) => window.__readingAtlas.setTheme(t, true)", theme)
    await frames(page, 3)
    await page.wait_for_timeout(350)
    await frames(page, 1)


async def take_desktop_shot(page, out, name, preset, theme, results):
    await apply_state(page, preset, theme)
    stats = await page.evaluate("() => window.__readingAtlas.stats()")
    info = await page.evaluate("() => window.__readingAtlas.readerInfo()")
    path = os.path.join(out, name)
    await snap(page, path)
    print(f"[desktop] {name} preset={preset} theme={theme} drawCalls={stats['drawCalls']} tris={stats['triangles']} "
          f"readerTris={stats['readerTriangles']} shadows={stats['readerCastShadow']}/{stats['readerReceiveShadow']}",
          flush=True)
    results[name] = {"shot": path, "stats": stats, "reader": info, "preset": preset, "theme": theme}


async def open_desktop_page(browser, url, collector):
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    page = await ctx.new_page()
    collector.attach(page)
    await page.add_init_script(CTX_LOSS_PROBE)
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    return ctx, page


async def open_mobile_page(browser, url, collector):
    ctx = await browser.new_context(
        viewport={"width": 360, "height": 640},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        user_agent=MOBILE_UA,
    )
    page = await ctx.new_page()
    collector.attach(page)
    await page.add_init_script(CTX_LOSS_PROBE)
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    return ctx, page


async def group_required(p, url, out, collector, results):
    """3 required desktop screenshots on one cold load (kept to 3 per context: SwiftShader
    can drop its WebGL context after many heavy frames in a single tab)."""
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx, page = await open_desktop_page(browser, url, collector)
    results["glbResource"] = await glb_resource(page)
    await take_desktop_shot(page, out, "reading-atlas-reader-live-entrance.png", "entrance", "day", results)
    await take_desktop_shot(page, out, "reading-atlas-reader-live-closeup.png", "reader", "day", results)
    await take_desktop_shot(page, out, "reading-atlas-reader-live-dusk.png", "reader", "dusk", results)
    await ctx.close()
    await browser.close()


async def group_motion(p, url, out, collector, results):
    """Idle-motion sampling on a fresh cold load (frames, not wall clock: the render
    loop clamps dt to 0.05 s per frame, so 45 frames ≈ 2.25 s of scene time — half a
    4.5 s breath period — even when SwiftShader renders at a few fps)."""
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx, page = await open_desktop_page(browser, url, collector)
    await apply_state(page, "reader", "day")

    samples = []
    for _ in range(45):
        samples.append(await page.evaluate("() => window.__readingAtlas.readerInfo().pose"))
        await frames(page, 1)

    def span(key):
        vals = [s[key] for s in samples]
        return {"min": round(min(vals), 6), "max": round(max(vals), 6), "range": round(max(vals) - min(vals), 6)}

    motion = {
        "samples": len(samples),
        "breathScaleY": span("breathScaleY"),
        "swayX": span("swayX"),
        "swayZ": span("swayZ"),
        "yaw": span("yaw"),
        "contextLostEvents": await page.evaluate("() => window.__ctxLost || 0"),
    }
    motion["breathWithinDesign"] = bool(
        motion["breathScaleY"]["min"] >= 0.9955
        and motion["breathScaleY"]["max"] <= 1.0045
        and motion["breathScaleY"]["range"] > 0.0025
    )
    motion["yawDriftWithinDesign"] = bool(motion["yaw"]["range"] <= 0.013)
    print(f"[motion] {json.dumps(motion)}", flush=True)
    results["motion"] = motion
    await ctx.close()
    await browser.close()


async def group_toggles(p, url, out, collector, results):
    """Quality + lighting toggles on a fresh cold load: High → Standard (shadows off,
    reader stays loaded) → High → Dusk → Day."""
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx, page = await open_desktop_page(browser, url, collector)
    await apply_state(page, "reader", "day")

    await page.evaluate("() => window.__readingAtlas.setQuality('standard')")
    await frames(page, 2)
    st = await page.evaluate("() => window.__readingAtlas.stats()")
    inf = await page.evaluate("() => window.__readingAtlas.readerInfo()")
    toggles = {
        "standard": {
            "quality": st["quality"],
            "readerLoaded": st["readerLoaded"],
            "readerCastShadow": st["readerCastShadow"],
            "castShadowFlag": inf["castShadow"],
            "receiveShadowFlag": inf["receiveShadow"],
        }
    }
    await page.evaluate("() => window.__readingAtlas.setQuality('high')")
    await frames(page, 2)
    await page.evaluate("() => window.__readingAtlas.setTheme('dusk', true)")
    await frames(page, 2)
    st = await page.evaluate("() => window.__readingAtlas.stats()")
    inf = await page.evaluate("() => window.__readingAtlas.readerInfo()")
    toggles["highDusk"] = {
        "quality": st["quality"],
        "theme": st["theme"],
        "readerLoaded": st["readerLoaded"],
        "castShadowFlag": inf["castShadow"],
        "receiveShadowFlag": inf["receiveShadow"],
    }
    await page.evaluate("() => window.__readingAtlas.setTheme('day', true)")
    await frames(page, 2)
    st = await page.evaluate("() => window.__readingAtlas.stats()")
    inf = await page.evaluate("() => window.__readingAtlas.readerInfo()")
    toggles["highDayAgain"] = {
        "quality": st["quality"],
        "theme": st["theme"],
        "readerLoaded": st["readerLoaded"],
        "castShadowFlag": inf["castShadow"],
        "receiveShadowFlag": inf["receiveShadow"],
    }
    toggles["contextLostEvents"] = await page.evaluate("() => window.__ctxLost || 0")
    print(f"[toggles] {json.dumps(toggles)}", flush=True)
    results["toggles"] = toggles
    await ctx.close()
    await browser.close()


async def group_extras(p, url, out, collector, results):
    """Extra views — aisle, reading table, entrance dusk, mobile reader."""
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx, page = await open_desktop_page(browser, url, collector)
    await take_desktop_shot(page, out, "reading-atlas-reader-live-aisle.png", "aisle", "day", results)
    await take_desktop_shot(page, out, "reading-atlas-reader-live-table.png", "table", "day", results)
    await take_desktop_shot(page, out, "reading-atlas-reader-live-entrance-dusk.png", "entrance", "dusk", results)
    await ctx.close()
    await browser.close()

    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx, page = await open_mobile_page(browser, url, collector)
    results["mobileReader"] = await mobile_shot(page, out, "reading-atlas-reader-live-mobile-reader.png", "reader")
    await ctx.close()
    await browser.close()


async def group_mobile(p, url, out, collector, results):
    browser = await p.chromium.launch(args=LAUNCH_ARGS)
    ctx, page = await open_mobile_page(browser, url, collector)
    results["mobile"] = await mobile_shot(page, out, "reading-atlas-reader-live-mobile.png", "entrance")
    await ctx.close()
    await browser.close()


async def mobile_shot(page, out, name, preset, theme="day"):
    await apply_state(page, preset, theme)
    stats = await page.evaluate("() => window.__readingAtlas.stats()")
    info = await page.evaluate("() => window.__readingAtlas.readerInfo()")
    await snap(page, os.path.join(out, name))
    cue = await page.evaluate(
        """() => {
          const wrap = document.querySelector('.presets-wrap');
          const nav = document.querySelector('.presets');
          const cueEl = document.querySelector('.presets-cue');
          const cs = cueEl ? getComputedStyle(cueEl) : null;
          return { wrapClass: wrap ? wrap.className : null, overflowPx: nav.scrollWidth - nav.clientWidth,
                   cueOpacity: cs ? cs.opacity : null,
                   activePreset: document.querySelector('.preset.is-active')?.textContent || null,
                   presetCount: document.querySelectorAll('.preset').length };
        }"""
    )
    print(f"[mobile] {name} preset={preset} quality={stats['quality']} drawCalls={stats['drawCalls']} "
          f"readerLoaded={stats['readerLoaded']} cue={json.dumps(cue)}", flush=True)
    return {"shot": os.path.join(out, name), "stats": stats, "reader": info, "cue": cue, "preset": preset, "theme": theme}


GROUPS = {"required": group_required, "motion": group_motion, "toggles": group_toggles, "extras": group_extras, "mobile": group_mobile}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--out", default="/workspace/browser")
    ap.add_argument("--groups", default="required,motion,toggles,extras,mobile",
                    help="comma list of: required, motion, toggles, extras, mobile")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    groups = [g.strip() for g in args.groups.split(",") if g.strip()]
    for g in groups:
        if g not in GROUPS:
            raise SystemExit(f"unknown group {g}")
    collector = Collector()
    results = {}
    async with async_playwright() as p:
        for g in groups:
            print(f"=== group: {g} ===", flush=True)
            await GROUPS[g](p, args.url, args.out, collector, results)

    summary = collector.summary()
    total_errors = (
        len(summary["console_errors"])
        + len(summary["page_errors"])
        + len(summary["failed_requests"])
        + len(summary["bad_responses"])
    )
    glb = collector.glb_responses[0] if collector.glb_responses else None
    rider = results.get("reading-atlas-reader-live-closeup.png", {}).get("reader")
    report = {
        "url": args.url,
        "groups": groups,
        "readerMetrics": rider,
        "clearance": clearance_report(rider) if rider else None,
        "glbResponses": collector.glb_responses,
        "glbStatus200": bool(glb and glb["status"] == 200),
        "glbContentLengthBytes": int(glb["content_length"]) if glb and glb.get("content_length") else None,
        "glbMatchesExpectedBytes": bool(glb and glb["status"] == 200 and str(glb.get("content_length")) == str(EXPECTED_GLB_BYTES)),
        "glbResourceTiming": results.get("glbResource"),
        "motion": results.get("motion"),
        "toggles": results.get("toggles"),
        "shots": {k: v["shot"] for k, v in results.items() if isinstance(v, dict) and "shot" in v},
        "stats": {k: v["stats"] for k, v in results.items() if isinstance(v, dict) and "stats" in v},
        "cues": {k: v["cue"] for k, v in results.items() if isinstance(v, dict) and "cue" in v},
        "errors": summary,
        "totalErrors": total_errors,
    }
    out_path = os.path.join(args.out, f"reading-atlas-reader-verify-{'-'.join(groups)}.json")
    with open(out_path, "w") as f:
        json.dump(report, f, indent=1)
    print("\n=== PHASE 2 READER VERIFY (" + ",".join(groups) + ") ===")
    print(json.dumps({k: report[k] for k in (
        "glbStatus200", "glbContentLengthBytes", "glbMatchesExpectedBytes", "glbResourceTiming",
        "clearance", "motion", "toggles", "shots", "cues", "errors", "totalErrors")}, indent=1))
    print(f"report -> {out_path}")
    checks_ok = total_errors == 0
    if glb is not None:
        checks_ok = checks_ok and report["glbMatchesExpectedBytes"]
    if report["motion"] is not None:
        checks_ok = checks_ok and report["motion"]["breathWithinDesign"]
    if report["toggles"] is not None:
        tg = report["toggles"]
        checks_ok = checks_ok and tg["standard"]["castShadowFlag"] is False and tg["highDusk"]["castShadowFlag"] is True
    return 0 if checks_ok else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
