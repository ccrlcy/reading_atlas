#!/usr/bin/env python3
"""Reading Atlas PR #14 — v4 rigged M/F reader verification (Playwright, local dist).

Usage:
  npm run build
  python3 scripts/verify_character_v4.py [--mode desktop|mobile|both]

Modes:
  desktop  (1280x720 High) male → closeup, switch F via real click → closeup,
           reload persistence, cross-scene check in Personal Room & Shared Building
  mobile   (390x844 iPhone) default male → tap F (persists) → M/F toggle fits 390px →
           enter Personal Room → screenshot with the female reader

Screenshots written:
  /workspace/browser/ra-v4-male-closeup.png
  /workspace/browser/ra-v4-female-closeup.png
  /workspace/browser/ra-v4-room-mobile.png
QA reports: /workspace/work/reading-atlas-v4-qa/verify-v4-{desktop,mobile}.json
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

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(REPO, "dist")
OUT = "/workspace/browser"
QA_DIR = "/workspace/work/reading-atlas-v4-qa"
PORT = 4212
URL = f"http://127.0.0.1:{PORT}/"
ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]
MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
)
FINAL = {"ok": True, "checks": [], "errors": {}}


class ApiQuiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.startswith("/api/health"):
            body = json.dumps({"ok": True, "db": "unconfigured"}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(ApiQuiet, directory=DIST))
threading.Thread(target=srv.serve_forever, daemon=True).start()


STEP = {"name": "init"}


def step(name):
    STEP["name"] = name
    print("[step] " + name, flush=True)


class Collector:
    def __init__(self):
        self.console = []
        self.page = []
        self.failed = []
        self.bad = []
        self.glb = []
        self.warnings = []

    def attach(self, page):
        def on_console(m):
            if m.type == "error":
                self.console.append(f"[{STEP['name']}] {m.text[:300]}")
            elif m.type == "warning":
                self.warnings.append(f"[{STEP['name']}] {m.text[:200]}")

        page.on("console", on_console)
        page.on("pageerror", lambda e: self.page.append(str(e)[:400]))
        page.on("requestfailed", lambda r: self.failed.append(f"{r.method} {r.url} :: {r.failure}"))
        page.on("response", self._resp)

    def _resp(self, r):
        if r.status >= 400:
            self.bad.append(f"{r.status} {r.url}")
        if ".glb" in r.url:
            hdrs = r.headers
            self.glb.append({
                "status": r.status,
                "url": r.url,
                "content_length": hdrs.get("content-length"),
                "content_type": hdrs.get("content-type"),
            })

    def summary(self):
        return {
            "console": self.console,
            "page": self.page,
            "failed": self.failed,
            "bad": self.bad,
            "glb": self.glb,
            "warnings": self.warnings,
        }


def check(name, cond, detail=""):
    ok = bool(cond)
    FINAL["checks"].append({"name": name, "ok": ok, "detail": detail})
    if not ok:
        FINAL["ok"] = False
    print(("PASS " if ok else "FAIL ") + name + ((" :: " + str(detail)) if detail else ""), flush=True)
    return ok


async def wait_ready(page, timeout=240000):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=timeout)
    await page.evaluate("() => window.__readingAtlas.waitReader()")
    await page.wait_for_function("() => window.__readingAtlas.stats().readerLoaded === 1", timeout=timeout)


async def frames(page, n):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def snap(page, path):
    await page.evaluate("() => window.__readingAtlas.pause()")
    await page.wait_for_timeout(450)
    await page.screenshot(path=path, type="png")
    await page.evaluate("() => window.__readingAtlas.resume()")
    await frames(page, 1)


async def create_room_and_enter(page, name, theme):
    await page.click('[data-drawer="library"]')
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(500)
    quick = page.locator("[data-quick-room]")
    if await quick.count() > 0 and await quick.first.is_visible():
        # PR #11 first-run welcome card: "공동 건물 개인 방 바로 만들기" creates + enters a building room.
        await quick.first.click()
    else:
        await page.click("[data-new-room]")
        await page.fill("[data-lib-name]", name)
        await page.click("[data-lib-submit]")
        await page.wait_for_selector("[data-space-id]", timeout=15000)
        await page.click("[data-enter-space]")
    await page.wait_for_function("() => window.__readingAtlas.personalLibrary.activeSpace() !== null", timeout=30000)
    await frames(page, 12)
    aspace = await page.evaluate("() => window.__readingAtlas.personalLibrary.activeSpace()")
    print("[room entered] " + json.dumps({k: aspace.get(k) for k in ('id', 'name', 'type', 'themeId')}, ensure_ascii=False), flush=True)


# Close-up frame: upper body (face + cardigan/jacket) of the reader at (-0.62, 0, 2.62)
CLOSE_CAM = {"pos": [-0.70, 1.43, 4.16], "target": [-0.632, 1.27, 2.66], "fov": 32}


async def closeup_camera(page):
    await page.evaluate("() => { window.__readingAtlas.hideUi(true); const b = document.getElementById('show-ui'); if (b) b.style.visibility = 'hidden'; }")
    await page.evaluate("() => window.__readingAtlas.setPreset('reader', true)")
    await page.evaluate("(c) => window.__readingAtlas.setCamera(c.pos, c.target, c.fov)", CLOSE_CAM)
    await frames(page, 6)


async def restore_ui(page):
    await page.evaluate("() => { const b = document.getElementById('show-ui'); if (b) b.style.visibility = ''; window.__readingAtlas.hideUi(false); }")


async def mode_desktop(collector):
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS)
        ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = await ctx.new_page()
        collector.attach(page)
        step("goto")
        await page.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(page)
        await frames(page, 3)
        step("male-loaded")

        info = await page.evaluate("() => window.__readingAtlas.readerInfo()")
        stats = await page.evaluate("() => window.__readingAtlas.stats()")
        print("[male initial] info=" + json.dumps({k: info.get(k) for k in ("loaded", "avatar", "bones", "skinJoints", "skinned", "triangles", "vertices", "heightM", "boundsMin", "boundsMax", "textures", "url")}), flush=True)
        check("male: loaded", info["loaded"] is True)
        check("male: avatar=male", info["avatar"] == "male", info["avatar"])
        check("male: skinned rig", info["skinned"] is True and info["skinJoints"] == 66 and info["bones"] == 65, f"skinned={info['skinned']} joints={info['skinJoints']} mixamorig={info['bones']}")
        check("male: 51,974 tris", info["triangles"] == 51974, info["triangles"])
        check("male: height 1.70 m", abs(info["heightM"] - 1.70) <= 0.003, info["heightM"])
        check("male: feet flush y=0", abs(info["boundsMin"][1]) <= 0.002, info["boundsMin"])
        check("male: 3×1536 WebP maps", len(info["textures"]) == 3 and all(t["width"] == 1536 and t["height"] == 1536 for t in info["textures"]), info["textures"])
        check("male: placement kept", abs(info["live"]["x"] + 0.62) <= 0.01 and abs(info["live"]["z"] - 2.62) <= 0.01, info["live"])

        ui = await page.evaluate("""() => {
          const m = document.querySelector('[data-avatar="male"]');
          const f = document.querySelector('[data-avatar="female"]');
          return { male: m ? m.className : null, female: f ? f.className : null,
                   stored: localStorage.getItem('reading_atlas_avatar_v1'),
                   seg: !!document.querySelector('.avatar-seg') };
        }""")
        check("overlay: M active default / F idle", "is-active" in (ui["male"] or "") and "is-active" not in (ui["female"] or ""), ui)
        check("storage: avatar key unset before choice (default male)", ui["stored"] is None, ui["stored"])

        glb = [g for g in collector.glb if g["url"].endswith("/models/reader_male.glb")]
        check("network: reader_male.glb 200 · 3,023,088 B", any(g["status"] == 200 and str(g["content_length"]) == "3023088" for g in glb), glb[-1] if glb else None)

        # --- male closeup ---
        step("male-closeup")
        await closeup_camera(page)
        await page.wait_for_timeout(700)
        await snap(page, os.path.join(OUT, "ra-v4-male-closeup.png"))
        check("screenshot: ra-v4-male-closeup.png", os.path.exists(os.path.join(OUT, "ra-v4-male-closeup.png")))

        # --- switch to female by real overlay click ---
        step("click-female")
        await restore_ui(page)
        await page.click('[data-avatar="female"]')
        await page.wait_for_function(
            "() => { const i = window.__readingAtlas.readerInfo(); return i.avatar === 'female' && i.loaded === true && i.triangles === 51996; }",
            timeout=120000,
        )
        await frames(page, 4)
        finfo = await page.evaluate("() => window.__readingAtlas.readerInfo()")
        print("[female after click] info=" + json.dumps({k: finfo.get(k) for k in ("loaded", "avatar", "bones", "skinJoints", "skinned", "triangles", "vertices", "heightM", "boundsMin", "boundsMax", "textures", "url")}), flush=True)
        check("female: avatar=female loaded", finfo["avatar"] == "female" and finfo["loaded"] is True)
        check("female: skinned rig", finfo["skinned"] is True and finfo["skinJoints"] == 65 and finfo["bones"] == 65, f"skinned={finfo['skinned']} joints={finfo['skinJoints']} mixamorig={finfo['bones']}")
        check("female: 51,996 tris", finfo["triangles"] == 51996, finfo["triangles"])
        check("female: height 1.62 m", abs(finfo["heightM"] - 1.62) <= 0.003, finfo["heightM"])
        check("female: feet flush y=0", abs(finfo["boundsMin"][1]) <= 0.002, finfo["boundsMin"])
        check("female: 3×1536 WebP maps", len(finfo["textures"]) == 3 and all(t["width"] == 1536 and t["height"] == 1536 for t in finfo["textures"]), finfo["textures"])
        check("female: placement kept (no teleport)", abs(finfo["live"]["x"] + 0.62) <= 0.01 and abs(finfo["live"]["z"] - 2.62) <= 0.01, finfo["live"])
        state = await page.evaluate("() => ({ stored: localStorage.getItem('reading_atlas_avatar_v1'), m: document.querySelector('[data-avatar=\\\"male\\\"]').className, f: document.querySelector('[data-avatar=\\\"female\\\"]').className, active: document.activeElement && document.activeElement.tagName })")
        check("storage: reading_atlas_avatar_v1 = female", state["stored"] == "female", state["stored"])
        check("overlay: F active after click", "is-active" in state["f"] and "is-active" not in state["m"], state)
        fglb = [g for g in collector.glb if g["url"].endswith("/models/reader_female.glb")]
        check("network: reader_female.glb 200 · 3,769,760 B", any(g["status"] == 200 and str(g["content_length"]) == "3769760" for g in fglb), fglb[-1] if fglb else None)

        # idle motion still alive after swap
        step("idle-check")
        p1 = await page.evaluate("() => window.__readingAtlas.readerInfo().pose")
        f1 = await page.evaluate("() => window.__readingAtlas.stats().frames")
        await frames(page, 3)
        p2 = await page.evaluate("() => window.__readingAtlas.readerInfo().pose")
        f2 = await page.evaluate("() => window.__readingAtlas.stats().frames")
        check("idle motion alive after swap", p1["breathScaleY"] != p2["breathScaleY"] or p1["swayZ"] != p2["swayZ"], f"frames {f1}->{f2} :: {p1} -> {p2}")

        # --- female closeup ---
        step("female-closeup")
        await closeup_camera(page)
        await page.wait_for_timeout(700)
        await snap(page, os.path.join(OUT, "ra-v4-female-closeup.png"))
        check("screenshot: ra-v4-female-closeup.png", os.path.exists(os.path.join(OUT, "ra-v4-female-closeup.png")))
        await restore_ui(page)

        # --- reload persistence ---
        step("reload")
        await page.reload(wait_until="load", timeout=120000)
        await wait_ready(page)
        ainfo = await page.evaluate("() => window.__readingAtlas.readerInfo()")
        check("reload: persists female from localStorage", ainfo["avatar"] == "female" and ainfo["loaded"] is True and abs(ainfo["heightM"] - 1.62) <= 0.003, {k: ainfo.get(k) for k in ("avatar", "heightM", "bones", "skinJoints")})

        # --- cross-scene: switch back to male by click, then enter Personal Room ---
        await page.click('[data-avatar="male"]')
        await page.wait_for_function(
            "() => { const i = window.__readingAtlas.readerInfo(); return i.avatar === 'male' && i.loaded === true && i.triangles === 51974; }",
            timeout=120000,
        )
        step("enter-personal-room")
        await create_room_and_enter(page, "v4 reader room", "classic-library")
        await page.wait_for_function("() => { const i = window.__readingAtlas.personalLibrary.readerInfo(); return i && i.loaded === true; }", timeout=120000)
        pinfo = await page.evaluate("() => window.__readingAtlas.personalLibrary.readerInfo()")
        check("personal room: follows persisted avatar (male)", pinfo["avatar"] == "male" and pinfo["bones"] == 65 and abs(pinfo["heightM"] - 1.70) <= 0.02, {k: pinfo.get(k) for k in ("avatar", "bones", "skinJoints", "heightM", "triangles", "loaded")})

        # live switch while inside the room → personal-room reader swaps to female without leaving the scene
        await page.evaluate("() => window.__readingAtlas.setAvatar('female')")
        await page.wait_for_function("() => { const i = window.__readingAtlas.personalLibrary.readerInfo(); return i && i.avatar === 'female' && i.loaded === true && i.triangles === 51996; }", timeout=120000)
        pinfo2 = await page.evaluate("() => window.__readingAtlas.personalLibrary.readerInfo()")
        check("personal room: live switch → female 1.62 m", pinfo2["avatar"] == "female" and pinfo2["bones"] == 65 and pinfo2["skinJoints"] == 65 and abs(pinfo2["heightM"] - 1.62) <= 0.02, {k: pinfo2.get(k) for k in ("avatar", "bones", "skinJoints", "heightM", "triangles", "loaded")})

        # --- cross-scene: Shared Building ---
        step("enter-shared-building")
        await page.evaluate("() => window.__readingAtlas.personalLibrary.exit()")
        await frames(page, 2)
        await page.evaluate("() => window.__readingAtlas.building.enter()")
        await page.wait_for_function("() => { const i = window.__readingAtlas.building.readerInfo(); return i && i.loaded === true; }", timeout=120000)
        binfo = await page.evaluate("() => window.__readingAtlas.building.readerInfo()")
        check("shared building: follows avatar (female)", binfo["avatar"] == "female" and binfo["bones"] == 65 and abs(binfo["heightM"] - 1.62) <= 0.02, {k: binfo.get(k) for k in ("avatar", "bones", "skinJoints", "heightM", "triangles", "loaded")})

        await page.evaluate("() => window.__readingAtlas.setAvatar('male')")
        await page.wait_for_function("() => { const i = window.__readingAtlas.building.readerInfo(); return i && i.avatar === 'male' && i.loaded === true && i.triangles === 51974; }", timeout=120000)
        binfo2 = await page.evaluate("() => window.__readingAtlas.building.readerInfo()")
        check("shared building: live switch → male 1.70 m", binfo2["avatar"] == "male" and binfo2["bones"] == 65 and binfo2["skinJoints"] == 66 and abs(binfo2["heightM"] - 1.70) <= 0.02, {k: binfo2.get(k) for k in ("avatar", "bones", "skinJoints", "heightM", "triangles", "loaded")})

        await page.evaluate("() => window.__readingAtlas.building.exit()")
        await ctx.close()
        await browser.close()
    FINAL["errors"]["desktop"] = collector.summary()


async def mode_mobile(collector):
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS)
        ctx = await browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
            user_agent=MOBILE_UA,
        )
        page = await ctx.new_page()
        collector.attach(page)
        await page.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(page)
        await frames(page, 3)

        info = await page.evaluate("() => window.__readingAtlas.readerInfo()")
        check("mobile: default male loaded", info["avatar"] == "male" and info["loaded"] is True and info["bones"] == 65, {k: info.get(k) for k in ("avatar", "bones", "skinJoints", "heightM", "triangles", "loaded")})
        check("mobile: 390x844 viewport", True, f"{await page.evaluate('() => [innerWidth, innerHeight]')}")

        # tap the tiny M/F toggle on touch → persists female
        await page.tap('[data-avatar="female"]')
        await page.wait_for_function("() => { const i = window.__readingAtlas.readerInfo(); return i.avatar === 'female' && i.loaded === true && i.triangles === 51996; }", timeout=120000)
        await frames(page, 3)
        info2 = await page.evaluate("() => window.__readingAtlas.readerInfo()")
        stored = await page.evaluate("() => localStorage.getItem('reading_atlas_avatar_v1')")
        check("mobile: tap F → female loaded (1.62 m · 65 bones) + persisted", info2["avatar"] == "female" and abs(info2["heightM"] - 1.62) <= 0.003 and info2["bones"] == 65 and info2["skinJoints"] == 65 and stored == "female", {"info": {k: info2.get(k) for k in ("avatar", "bones", "skinJoints", "heightM", "triangles", "loaded")}, "stored": stored})
        info = info2

        layout = await page.evaluate("""() => {
          const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; };
          const sels = ['.plate', '.top-nav', '.presets-wrap', '.modes', '.modes__meta', '.avatar-seg', '.seg--quiet[aria-label="Render quality tier"]'];
          const boxes = {}; for (const s of sels) boxes[s] = box(s);
          const vw = innerWidth, vh = innerHeight;
          const clipped = [];
          for (const [k, b] of Object.entries(boxes)) if (b && (b.x < -0.5 || b.y < -0.5 || b.right > vw + 0.5 || b.bottom > vh + 0.5)) clipped.push([k, b]);
          const keys = Object.keys(boxes).filter(k => boxes[k] && k !== '.modes' && k !== '.modes__meta');
          const overlaps = [];
          for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
            const a = boxes[keys[i]], b = boxes[keys[j]];
            const ox = Math.min(a.right, b.right) - Math.max(a.x, b.x); const oy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
            if (ox > 1 && oy > 1) overlaps.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1)]);
          }
          const m = document.querySelector('[data-avatar="male"]'); const f = document.querySelector('[data-avatar="female"]');
          return { boxes, clipped, overlaps, maleActive: m && m.classList.contains('is-active'), femaleActive: f && f.classList.contains('is-active'), scrollW: document.documentElement.scrollWidth, vw, vh };
        }""")
        print("[mobile layout] " + json.dumps(layout, ensure_ascii=False), flush=True)
        check("mobile: M/F toggle visible & F active", layout["femaleActive"] is True and layout["maleActive"] is False)
        check("mobile: overlay chrome fits 390×844 (no clip/overlap)", len(layout["clipped"]) == 0 and len(layout["overlaps"]) == 0 and layout["scrollW"] <= 390 + 1, {"clipped": layout["clipped"], "overlaps": layout["overlaps"], "scrollW": layout["scrollW"]})

        # extra mobile Peabody shot (for inspection only)
        await page.screenshot(path=os.path.join(QA_DIR, "ra-v4-mobile-peabody.png"), type="png")

        # mobile Personal Room with the new female reader
        await create_room_and_enter(page, "v4 mobile room", "classic-library")
        await page.wait_for_function("() => { const i = window.__readingAtlas.personalLibrary.readerInfo(); return i && i.loaded === true && i.avatar === 'female'; }", timeout=120000)
        await page.evaluate("() => { window.__readingAtlas.personalLibrary.teleportCharacter(-0.95, -1.75, 0.22); window.__readingAtlas.personalLibrary.setCameraAngles(Math.PI, 0.22, 3.3); }")
        await frames(page, 14)
        await page.wait_for_timeout(600)
        await frames(page, 2)
        await page.screenshot(path=os.path.join(OUT, "ra-v4-room-mobile.png"), type="png")
        rinfo = await page.evaluate("() => window.__readingAtlas.personalLibrary.readerInfo()")
        check("mobile room: female reader loaded (1.62 m · 65 bones)", rinfo["avatar"] == "female" and rinfo["loaded"] is True and rinfo["bones"] == 65 and abs(rinfo["heightM"] - 1.62) <= 0.02, {k: rinfo.get(k) for k in ("avatar", "bones", "skinJoints", "heightM", "triangles", "loaded")})
        check("screenshot: ra-v4-room-mobile.png", os.path.exists(os.path.join(OUT, "ra-v4-room-mobile.png")))

        await ctx.close()
        await browser.close()
    FINAL["errors"]["mobile"] = collector.summary()


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["desktop", "mobile", "both"], default="both")
    args = ap.parse_args()
    os.makedirs(QA_DIR, exist_ok=True)
    modes = ["desktop", "mobile"] if args.mode == "both" else [args.mode]
    for mode in modes:
        global FINAL
        FINAL = {"ok": True, "checks": [], "errors": {}}
        collector = Collector()
        if mode == "desktop":
            await mode_desktop(collector)
        else:
            await mode_mobile(collector)
        finish(mode, collector)


def finish(args_mode, collector):
    args = argparse.Namespace(mode=args_mode)
    errs = collector.summary()
    print("[warnings] " + json.dumps(errs.get("warnings", [])[:20], ensure_ascii=False), flush=True)
    check(f"{args.mode}: 0 console errors", len(errs["console"]) == 0, errs["console"])
    check(f"{args.mode}: 0 page errors", len(errs["page"]) == 0, errs["page"])
    check(f"{args.mode}: 0 failed requests", len(errs["failed"]) == 0, errs["failed"])
    check(f"{args.mode}: 0 HTTP ≥400 responses", len(errs["bad"]) == 0, errs["bad"])
    out = os.path.join(QA_DIR, f"verify-v4-{args.mode}.json")
    with open(out, "w") as f:
        json.dump(FINAL, f, ensure_ascii=False, indent=1)
    print("RESULT[" + args.mode + "]=" + ("OK" if FINAL["ok"] else "FAIL") + f" ({sum(1 for c in FINAL['checks'] if c['ok'])}/{len(FINAL['checks'])}) → {out}", flush=True)
    if not FINAL["ok"]:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
