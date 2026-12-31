#!/usr/bin/env python3
"""Phase 1.5 live verification harness for Reading Atlas.

Usage:
  python3 scripts/verify_phase1_5.py --url https://reading-atlas.ccrlcy.workers.dev [--out /workspace/browser]

Captures fresh desktop/day, dusk, reading-table and mobile screenshots, counts every
console / page / network error, and runs the camera-envelope test: aggressive vertical
and horizontal orbit drags on `02 Central Aisle` (the real-device bug where tilting up
pushed the camera below y = 0 under the marble floor) plus a preset-transition guard.
"""
import argparse
import asyncio
import json
import os
import sys

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]

# Scene-space envelope mirrored from src/scene/cameraRig.ts CAMERA_BOUNDS
BOUNDS = {"minX": -(5.70 - 0.45), "maxX": 5.70 - 0.45, "minY": 0.55, "maxY": 18.6 - 1.3, "minZ": -(13.35 - 0.45), "maxZ": 13.35 - 0.45}
EPS = 0.002


class Collector:
    def __init__(self):
        self.console_errors = []
        self.console_warnings = []
        self.page_errors = []
        self.failed_requests = []
        self.bad_responses = []

    def attach(self, page):
        page.on("console", self._console)
        page.on("pageerror", lambda e: self.page_errors.append(str(e)))
        page.on("requestfailed", lambda r: self.failed_requests.append(f"{r.method} {r.url} :: {r.failure}"))
        page.on("response", lambda r: self.bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)

    def _console(self, m):
        if m.type == "error":
            self.console_errors.append(m.text)
        elif m.type == "warning" and "CONTEXT_LOST_WEBGL" not in m.text and "context lost" not in m.text:
            self.console_warnings.append(m.text)

    def summary(self):
        return {
            "console_errors": self.console_errors,
            "console_warnings": self.console_warnings[:20],
            "page_errors": self.page_errors,
            "failed_requests": self.failed_requests,
            "bad_responses": self.bad_responses,
        }


async def wait_ready(page, timeout=180000):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=timeout)


async def frames(page, n):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def snap(page, path):
    await page.evaluate("() => window.__readingAtlas.pause()")
    await page.wait_for_timeout(500)
    await page.screenshot(path=path, type="png")
    await page.evaluate("() => window.__readingAtlas.resume()")
    await frames(page, 1)


def parse_stats(stats):
    p = [float(v) for v in str(stats["cameraPosition"]).split(",")]
    t = [float(v) for v in str(stats["cameraTarget"]).split(",")]
    return p, t


async def install_sampler(page):
    await page.evaluate(
        """() => {
          window.__camSamples = [];
          if (window.__camRaf) cancelAnimationFrame(window.__camRaf);
          const tick = () => {
            const s = window.__readingAtlas.stats();
            window.__camSamples.push(String(s.cameraPosition));
            window.__camRaf = requestAnimationFrame(tick);
          };
          tick();
        }"""
    )


async def read_sampler(page):
    return await page.evaluate(
        """() => { if (window.__camRaf) cancelAnimationFrame(window.__camRaf); window.__camRaf = null;
                   return window.__camSamples || []; }"""
    )


def summarize_samples(samples):
    pts = [[float(v) for v in s.split(",")] for s in samples]
    if not pts:
        return {"count": 0}
    return {
        "count": len(pts),
        "minY": round(min(p[1] for p in pts), 4),
        "maxY": round(max(p[1] for p in pts), 4),
        "minX": round(min(p[0] for p in pts), 4),
        "maxX": round(max(p[0] for p in pts), 4),
        "minZ": round(min(p[2] for p in pts), 4),
        "maxZ": round(max(p[2] for p in pts), 4),
        "start": pts[0],
        "end": pts[-1],
        "belowFloorSamples": sum(1 for p in pts if p[1] < BOUNDS["minY"] - EPS),
        "outsideBoundsSamples": sum(
            1
            for p in pts
            if p[0] < BOUNDS["minX"] - EPS
            or p[0] > BOUNDS["maxX"] + EPS
            or p[1] < BOUNDS["minY"] - EPS
            or p[1] > BOUNDS["maxY"] + EPS
            or p[2] < BOUNDS["minZ"] - EPS
            or p[2] > BOUNDS["maxZ"] + EPS
        ),
    }


async def drag_mouse(page, x, y0, y1, steps=14, step_ms=16):
    await page.mouse.move(x, y0)
    await page.mouse.down()
    for i in range(1, steps + 1):
        await page.mouse.move(x, y0 + (y1 - y0) * i / steps)
        await page.wait_for_timeout(step_ms)
    await page.mouse.up()
    await page.wait_for_timeout(120)


async def drag_touch(cdp, x, y0, y1, steps=14, step_ms=16):
    await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y0, "id": 1}]})
    for i in range(1, steps + 1):
        await cdp.send(
            "Input.dispatchTouchEvent",
            {"type": "touchMove", "touchPoints": [{"x": x, "y": y0 + (y1 - y0) * i / steps, "id": 1}]},
        )
        await asyncio.sleep(step_ms / 1000)
    await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    await asyncio.sleep(0.12)


async def wait_for_camera(page, target, tol=0.08, timeout=40000):
    """Wait until the (damped) camera settles on the preset position."""
    deadline = asyncio.get_event_loop().time() + timeout / 1000
    last = None
    while asyncio.get_event_loop().time() < deadline:
        s = await page.evaluate("() => window.__readingAtlas.stats()")
        pos, _ = parse_stats(s)
        last = pos
        if all(abs(pos[i] - target[i]) <= tol for i in range(3)):
            return True, pos
        await page.wait_for_timeout(150)
    return False, last


async def camera_clamp_test(p, url, out, collector, modes=("desktop", "mobile-touch")):
    """Real-device regression test: on 02 Central Aisle, drag aggressively upward
    (tilting the view up — this used to push the camera below y = 0 under the marble
    floor), then downward, sideways and zoomed out — the camera must never drop
    below y = 0.55 nor leave the atrium envelope, including during preset tweens."""
    res = {}
    for mode in modes:
        b = await p.chromium.launch(args=LAUNCH_ARGS)
        if mode == "desktop":
            ctx = await b.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
            vw, vh = 1280, 720
        else:
            ctx = await b.new_context(
                viewport={"width": 360, "height": 640},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
                user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
            )
            vw, vh = 360, 640
        page = await ctx.new_page()
        collector.attach(page)
        await page.goto(url, wait_until="load", timeout=120000)
        await wait_ready(page)
        await frames(page, 2)

        # 02 Central Aisle via the real UI button, wait for the tween to land
        settle_ms = 120000 if mode == "desktop" else 60000
        t0 = asyncio.get_event_loop().time()
        await page.click('[data-preset="aisle"]')
        settled, preset_pos = await wait_for_camera(page, [0.0, 1.72, 5.25], timeout=settle_ms)
        print(f"[clamp:{mode}] aisle preset settled={settled} pos={preset_pos} after {asyncio.get_event_loop().time() - t0:.1f}s", flush=True)

        cdp = await ctx.new_cdp_session(page) if mode == "mobile-touch" else None
        cx = vw // 2

        async def drag(y0, y1, x=cx, steps=14):
            if mode == "desktop":
                await drag_mouse(page, x, y0, y1, steps=steps)
            else:
                await drag_touch(cdp, x, y0, y1, steps=steps)

        await install_sampler(page)

        # A. aggressive upward drags: pointer travels up ⇒ orbit tilts up, camera sinks
        for _ in range(6):
            await drag(int(vh * 0.72), int(vh * 0.08))
        await page.wait_for_timeout(1200)
        pos_a, _ = parse_stats(await page.evaluate("() => window.__readingAtlas.stats()"))
        shot_clamp = os.path.join(out, f"reading-atlas-p15-camera-clamp{'' if mode == 'desktop' else '-mobile'}.png")
        await snap(page, shot_clamp)

        # B. aggressive downward drags: orbit tilts down, camera climbs toward the laylight
        for _ in range(6):
            await drag(int(vh * 0.12), int(vh * 0.74))
        await page.wait_for_timeout(600)

        # C. sideways drags + a pan-like two-finger-free drag toward walls/shelves
        for _ in range(4):
            if mode == "desktop":
                await page.mouse.move(int(vw * 0.12), int(vh * 0.45))
                await page.mouse.down()
                for i in range(1, 15):
                    await page.mouse.move(int(vw * (0.12 + 0.78 * i / 14)), int(vh * 0.45))
                    await page.wait_for_timeout(16)
                await page.mouse.up()
                await page.wait_for_timeout(100)
            else:
                await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": int(vw * 0.12), "y": int(vh * 0.42), "id": 1}]})
                for i in range(1, 15):
                    await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": int(vw * (0.12 + 0.78 * i / 14)), "y": int(vh * 0.42), "id": 1}]})
                    await asyncio.sleep(0.016)
                await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                await asyncio.sleep(0.1)
        await page.wait_for_timeout(500)

        # D. zoom out as far as possible
        if mode == "desktop":
            await page.mouse.move(cx, int(vh * 0.45))
            for _ in range(12):
                await page.mouse.wheel(0, 700)
                await page.wait_for_timeout(50)
            await page.wait_for_timeout(500)

        all_samples = await read_sampler(page)
        summary = summarize_samples(all_samples)
        summary["afterUpwardDragsPos"] = pos_a
        with open(os.path.join(out, f"reading-atlas-p15-camera-samples-{mode}.json"), "w") as f:
            json.dump(all_samples, f)

        # E. preset-transition guard: Skylight Look-Up, then interrupt a Gallery tween with a drag
        await install_sampler(page)
        await page.click('[data-preset="lookup"]')
        settled_lookup, lookup_pos = await wait_for_camera(page, [0.45, 1.5, 4.5], timeout=settle_ms)
        await frames(page, 2)
        shot_lookup = os.path.join(out, "reading-atlas-p15-live-lookup.png")
        await snap(page, shot_lookup)
        await page.click('[data-preset="aisle"]')
        await wait_for_camera(page, [0.0, 1.72, 5.25], timeout=settle_ms)
        await page.click('[data-preset="gallery"]')
        await page.wait_for_timeout(400)
        await drag(int(vh * 0.72), int(vh * 0.08))
        await drag(int(vh * 0.72), int(vh * 0.08))
        await page.wait_for_timeout(1500)
        tween_samples = await read_sampler(page)
        tween_summary = summarize_samples(tween_samples)
        interrupt_pos, _ = parse_stats(await page.evaluate("() => window.__readingAtlas.stats()"))

        res[mode] = {
            "aislePresetSettled": settled,
            "aislePresetPos": preset_pos,
            "allDrags": summary,
            "lookupSettled": settled_lookup,
            "lookupPresetPos": lookup_pos,
            "tweenAndInterrupt": tween_summary,
            "interruptPos": interrupt_pos,
            "shots": [shot_clamp, shot_lookup],
        }
        print(f"   after upward drags: pos={pos_a} (minY floor=0.55)")
        print(f"   all drags: count={summary['count']} minY={summary['minY']} maxY={summary['maxY']} minX={summary['minX']} maxX={summary['maxX']} minZ={summary['minZ']} maxZ={summary['maxZ']} outside={summary['outsideBoundsSamples']}")
        print(f"   tween+interrupt: count={tween_summary['count']} minY={tween_summary['minY']} maxY={tween_summary['maxY']} outside={tween_summary['outsideBoundsSamples']} lookupPos={lookup_pos} interruptPos={interrupt_pos}")
        await ctx.close()
        await b.close()
    return res


async def shot_desktop(browser, url, out, name, preset, theme, collector):
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    page = await ctx.new_page()
    collector.attach(page)
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    await page.evaluate("() => window.__readingAtlas.setTheme('day', true)")
    await page.evaluate("(p) => window.__readingAtlas.setPreset(p, true)", preset)
    if theme != "day":
        await page.evaluate("(t) => window.__readingAtlas.setTheme(t, true)", theme)
    await frames(page, 4)
    await page.wait_for_timeout(1900)
    await frames(page, 1)
    stats = await page.evaluate("() => window.__readingAtlas.stats()")
    path = os.path.join(out, name)
    await snap(page, path)
    pos, _ = parse_stats(stats)
    print(f"[desktop] {name} pos={pos} drawCalls={stats['drawCalls']} triangles={stats['triangles']}")
    await ctx.close()
    return {"shot": name, "stats": stats, "cameraPos": pos}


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
    await page.goto(url, wait_until="load", timeout=120000)
    await wait_ready(page)
    await page.evaluate("() => window.__readingAtlas.setPreset('entrance', true)")
    await frames(page, 4)
    await page.wait_for_timeout(1700)
    await frames(page, 1)
    stats = await page.evaluate("() => window.__readingAtlas.stats()")
    path = os.path.join(out, name)
    await snap(page, path)
    cue = await page.evaluate(
        """() => {
          const wrap = document.querySelector('.presets-wrap');
          const nav = document.querySelector('.presets');
          const cueEl = document.querySelector('.presets-cue');
          const cs = cueEl ? getComputedStyle(cueEl) : null;
          const navCs = getComputedStyle(nav);
          return {
            wrapClasses: wrap ? wrap.className : null,
            overflow: nav.scrollWidth - nav.clientWidth,
            cueOpacity: cs ? cs.opacity : null,
            cueDisplay: cs ? cs.display : null,
            cueWidth: cs ? cs.width : null,
            maskImage: navCs.maskImage || navCs.webkitMaskImage || null,
            strip: nav.getBoundingClientRect().toJSON(),
          };
        }"""
    )
    print(f"[mobile] {name} cue={json.dumps(cue)}")
    await ctx.close()
    return {"shot": name, "stats": stats, "presetCue": cue}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--out", default="/workspace/browser")
    ap.add_argument("--skip-clamp", action="store_true")
    ap.add_argument("--only", default="day,dusk,table,mobile,clamp")
    ap.add_argument("--clamp-mode", default="desktop,mobile-touch")
    args = ap.parse_args()
    only = set(args.only.split(","))
    os.makedirs(args.out, exist_ok=True)
    collector = Collector()
    results = {}
    async with async_playwright() as p:
        if "day" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["day"] = await shot_desktop(b, args.url, args.out, "reading-atlas-p15-live-day.png", "entrance", "day", collector)
            await b.close()
        if "dusk" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["dusk"] = await shot_desktop(b, args.url, args.out, "reading-atlas-p15-live-dusk.png", "entrance", "dusk", collector)
            await b.close()
        if "table" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["table"] = await shot_desktop(b, args.url, args.out, "reading-atlas-p15-live-table.png", "table", "day", collector)
            await b.close()
        if "mobile" in only:
            b = await p.chromium.launch(args=LAUNCH_ARGS)
            results["mobile"] = await shot_mobile(b, args.url, args.out, "reading-atlas-p15-live-mobile.png", collector)
            await b.close()
        if "clamp" in only and not args.skip_clamp:
            modes = tuple(m.strip() for m in args.clamp_mode.split(",") if m.strip())
            results["cameraClamp"] = await camera_clamp_test(p, args.url, args.out, collector, modes=modes)

    summary = collector.summary()
    total_errors = (
        len(summary["console_errors"]) + len(summary["page_errors"]) + len(summary["failed_requests"]) + len(summary["bad_responses"])
    )
    out_path = os.path.join(args.out, "reading-atlas-p15-verify.json")
    merged_results = {}
    if os.path.exists(out_path):
        try:
            with open(out_path) as f:
                merged_results = json.load(f).get("results", {})
        except Exception:
            merged_results = {}
    merged_results.update(results)
    if "cameraClamp" in results and isinstance(merged_results.get("cameraClamp"), dict):
        merged_results["cameraClamp"] = {**merged_results["cameraClamp"], **results["cameraClamp"]}
    out_json = {"url": args.url, "results": merged_results, "summary": summary, "totalErrors": total_errors}
    with open(out_path, "w") as f:
        json.dump(out_json, f, indent=1, ensure_ascii=False)
    print("=== SUMMARY ===")
    print(json.dumps(summary, indent=1, ensure_ascii=False))
    print("TOTAL_ERRORS", total_errors)
    if summary["console_errors"] or summary["page_errors"] or summary["failed_requests"] or summary["bad_responses"]:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
