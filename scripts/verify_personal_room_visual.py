#!/usr/bin/env python3
"""PR #8 verification — personal room 3D visual rebuild.

Usage:
  python3 scripts/verify_personal_room_visual.py [--out /workspace/browser]

One pass, desktop (1280x720) + mobile (390x844):
  - creates a classic-library personal room, enters view mode, captures the rebuilt room
  - cycles live themes (modern / cozy) for visual diagnosis
  - enters Editor mode, confirms wall occlusion (south + east faded) and furniture present
  - mobile: enters the room, walks to an interaction spot (joystick + prompt visible)
  - counts every console / page / network error and checks localStorage compatibility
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

DIST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dist")

LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def start_static_server(dist_dir, port):
    handler = functools.partial(QuietHandler, directory=dist_dir)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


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
        elif m.type == "warning":
            if "CONTEXT_LOST_WEBGL" not in m.text and "context lost" not in m.text.lower():
                self.console_warnings.append(m.text)

    def summary(self):
        return {
            "console_errors": self.console_errors,
            "console_warnings": self.console_warnings[:15],
            "page_errors": self.page_errors,
            "failed_requests": self.failed_requests,
            "bad_responses": self.bad_responses,
        }


async def wait_ready(page, timeout=180000):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=timeout)


async def frames(page, n):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def create_room_and_enter(page, name, theme):
    """Uses the real MY LIBRARY drawer UI to create a room and enter it in view mode."""
    await page.click('[data-drawer="library"]')
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.click("[data-new-room]")
    await page.fill("[data-lib-name]", name)
    await page.select_option("[data-lib-theme]", theme)
    await page.click("[data-lib-submit]")
    await page.wait_for_selector("[data-space-id]", timeout=15000)
    await page.click("[data-enter-space]")
    await page.wait_for_function(
        "() => window.__readingAtlas.personalLibrary.activeSpace() !== null", timeout=20000
    )
    await frames(page, 24)


async def state(page):
    return await page.evaluate(
        """() => {
            const ra = window.__readingAtlas;
            const space = ra.personalLibrary.activeSpace();
            const occl = ra.personalLibrary.wallOcclusion();
            const editor = ra.personalLibrary.editorSnapshot();
            const charSnap = ra.personalLibrary.characterSnapshot();
            const promptEl = document.getElementById('pl-prompt-chip');
            const joyRoot = document.querySelector('[data-pl-joystick]');
            const storage = localStorage.getItem('reading_atlas_spaces_v1');
            let storageInfo = null;
            try {
              const s = JSON.parse(storage || '{}');
              storageInfo = { version: s.version, spaces: Object.keys(s.spaces || {}).length, layouts: Object.keys(s.layouts || {}).length };
            } catch (e) { storageInfo = { error: String(e) }; }
            return {
              space: space ? { id: space.id, name: space.name, themeId: space.themeId, type: space.type } : null,
              uiMeta: (document.querySelector('[data-pl-meta]')?.textContent || '').trim(),
              uiTheme: (document.querySelector('[data-pl-theme]')?.textContent || '').trim(),
              occlusion: occl,
              placements: editor ? editor.placements.length : null,
              selectedId: editor ? editor.selectedId : null,
              character: charSnap,
              prompt: promptEl ? { hidden: promptEl.hidden, text: promptEl.textContent.trim() } : null,
              joystickVisible: !!joyRoot && !joyRoot.hidden && getComputedStyle(joyRoot).display !== 'none',
              storage: storageInfo,
              journalKey: localStorage.getItem('reading_atlas_journal_v1') !== null
            };
        }"""
    )


async def snap(page, path):
    await page.screenshot(path=path, type="png")
    print(f"  captured {path}")


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="/workspace/browser")
    ap.add_argument("--port", type=int, default=4188)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    server = start_static_server(DIST, args.port)
    url = f"http://127.0.0.1:{args.port}/"
    col = Collector()
    report = {"url": url, "desktop": {}, "mobile": {}, "errors": None, "ok": False}

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=LAUNCH_ARGS)

        # ---------------- Desktop 1280x720 ----------------
        dctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        dpage = await dctx.new_page()
        col.attach(dpage)
        await dpage.goto(url, wait_until="load")
        await wait_ready(dpage)
        await dpage.evaluate("() => document.fonts.ready")
        await frames(dpage, 4)

        await create_room_and_enter(dpage, "비교의 서재", "classic-library")
        classic = await state(dpage)
        await snap(dpage, os.path.join(args.out, "ra-pr8-room-classic.png"))

        # Live theme cycle for diagnostics (modern / cozy), then return to classic
        theme_shots = {}
        for theme_slug in ["modern-study", "cozy-reading-room"]:
            await dpage.click("[data-pl-theme]")
            await dpage.wait_for_timeout(120)
            await frames(dpage, 20)
            st = await state(dpage)
            theme_shots[theme_slug] = {"uiTheme": st["uiTheme"], "uiMeta": st["uiMeta"]}
            await snap(dpage, os.path.join(args.out, f"ra-pr8-room-{theme_slug}.png"))
        await dpage.click("[data-pl-theme]")
        await dpage.wait_for_timeout(120)
        await frames(dpage, 20)
        after_cycle = await state(dpage)

        # Editor mode (orbit overview) — confirm occlusion + furniture
        await dpage.click("[data-pl-edit-toggle]")
        await frames(dpage, 40)
        editor = await state(dpage)
        await snap(dpage, os.path.join(args.out, "ra-pr8-room-editor.png"))

        # Back to view mode, confirm occlusion restores cleanly
        await dpage.click("[data-pl-edit-toggle]")
        await frames(dpage, 30)
        view_again = await state(dpage)

        report["desktop"] = {
            "classic": classic,
            "themeCycle": theme_shots,
            "afterCycle": after_cycle,
            "editor": editor,
            "viewAgain": view_again
        }
        await dctx.close()

        # ---------------- Mobile 390x844 ----------------
        mctx = await browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
        )
        mpage = await mctx.new_page()
        col.attach(mpage)
        await mpage.goto(url, wait_until="load")
        await wait_ready(mpage)
        await mpage.evaluate("() => document.fonts.ready")
        await frames(mpage, 4)

        await create_room_and_enter(mpage, "골목의 독서실", "classic-library")
        # Walk near the starter bookshelf so the [TAP] prompt + joystick show together
        await mpage.evaluate(
            "() => { window.__readingAtlas.personalLibrary.teleportCharacter(-1.35, -2.05, -2.4); window.__readingAtlas.personalLibrary.setCameraAngles(Math.PI, 0.28, 3.4); }"
        )
        await frames(mpage, 30)
        mobile = await state(mpage)
        await snap(mpage, os.path.join(args.out, "ra-pr8-room-mobile.png"))
        report["mobile"] = mobile
        await mctx.close()

        await browser.close()

    report["errors"] = col.summary()
    err = report["errors"]
    total_errors = (
        len(err["console_errors"]) + len(err["page_errors"]) + len(err["failed_requests"]) + len(err["bad_responses"])
    )
    d = report["desktop"]
    m = report["mobile"]
    checks = {
        "desktop_classic_space": bool(d["classic"]["space"] and d["classic"]["space"]["themeId"] == "classic-library"),
        "desktop_theme_cycle": "Modern Study" in d["themeCycle"].get("modern-study", {}).get("uiTheme", "")
        and "Cozy Reading Room" in d["themeCycle"].get("cozy-reading-room", {}).get("uiTheme", ""),
        "editor_furniture_present": d["editor"]["placements"] == 6,
        "editor_south_and_east_faded": bool(
            d["editor"]["occlusion"]
            and "wall-south" in d["editor"]["occlusion"]["occludedWalls"]
            and "wall-east" in d["editor"]["occlusion"]["occludedWalls"]
            and d["editor"]["occlusion"]["opacities"].get("wall-south", 1) < 0.1
            and d["editor"]["occlusion"]["opacities"].get("wall-east", 1) < 0.1
        ),
        "view_again_occlusion": bool(
            d["viewAgain"]["occlusion"] and d["viewAgain"]["occlusion"]["opacities"].get("wall-north", 0) == 1
        ),
        "storage_schema_intact": bool(
            d["classic"]["storage"] and d["classic"]["storage"]["version"] == 1 and d["classic"]["storage"]["spaces"] >= 1
        ),
        "mobile_space": bool(m["space"] and m["space"]["type"] == "room"),
        "mobile_joystick_visible": bool(m["joystickVisible"]),
        "mobile_prompt_visible": bool(m["prompt"] and not m["prompt"]["hidden"]),
        "zero_errors": total_errors == 0,
    }
    report["checks"] = checks
    report["ok"] = all(checks.values())
    server.shutdown()

    with open(os.path.join(args.out, "ra-pr8-verify.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps({"ok": report["ok"], "checks": checks, "errors": report["errors"], "themeCycle": report["desktop"].get("themeCycle")}, ensure_ascii=False, indent=2))
    if not report["ok"]:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
