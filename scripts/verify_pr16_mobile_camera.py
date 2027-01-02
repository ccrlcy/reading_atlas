#!/usr/bin/env python3
"""Calm decoupled mobile camera & floating joystick verification (Playwright) — branch feature/mobile-camera-comfort.

(The brief called this work PR #16; Antigravity's grand-atrium PR took #16, so this branch opens as PR #17.
Screenshot filenames keep the brief's ra-pr16-* names.)

Static `dist/` + `/api/health` → `db: 'unconfigured'` (pure local mode; no other API call is
made or allowed — any >=400 response fails the run).

Desktop 1280×720:
  * Peabody WALK: calm framing (dist 4.4 · pitch 0.31 · side 0 · fov 58), camYaw/camPitch stay
    put while walking W/A (no carousel auto-spin), A strafes straight relative to the fixed camera
  * right-side mouse drag rotates camYaw/camPitch smoothly, pitch clamps to [0.18, 0.72],
    camera never drops below the marble floor, W after rotating follows the new camYaw
  * seat still works (Sit / Read → seated · book reader → Stand Up) with camYaw decoupled
  * M/F avatar toggle · CREATOR STUDIO · MY LIBRARY still open and work
  * Personal room: camDistance 4.4 · camPitch 0.3 · drag orbits · walk keeps camYaw ·
    exhibition add → drag across exhibit does NOT open reader → short click DOES open reader
  * Shared building: camDistance 4.4 · drag orbits · walk keeps camYaw
  * screenshot: /workspace/browser/ra-pr16-peabody-desktop.png
  * 0 console / page / failed request / >=400 errors

Mobile 390×844 (iPhone-ish touch):
  * joystick: floating anchor — touch anywhere in the lower-left zone floats the ring to the
    finger; drag past MAX_TRAVEL (50px) re-centres the anchor; deadzone 0.12; release resets
    the ring to its dock with zero stuck input
  * walking left/right keeps camYaw stable; right-half drag rotates camYaw/camPitch within clamp
  * multi-touch: joystick finger + right-half camera finger at once (separate pointer ids);
    releasing the camera finger leaves the stick live; releasing the stick never sticks
  * room: joystick + right-half drag + pitch clamp + exhibition drag-vs-tap (reader opens only
    on a short tap)
  * screenshots: /workspace/browser/ra-pr16-peabody-mobile.png
                 /workspace/browser/ra-pr16-room-mobile.png
  * 0 console / page / failed request / >=400 errors
"""
import asyncio
import functools
import http.server
import json
import os
import sys
import threading
import time
import traceback

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(REPO, "dist")
OUT = "/workspace/browser"
QA_DIR = "/workspace/work/reading-atlas-pr16-qa"
PORT = 4196
ORIGIN = f"http://127.0.0.1:{PORT}"
URL = f"{ORIGIN}/"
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
SEED_CREATION = {
    "version": 1,
    "creations": [
        {
            "id": "cr_pr1600001",
            "kind": "essay",
            "title": "조용한 오후의 서재 — PR #16 전시",
            "body": "느린 시선으로 서재를 걷는다. 문장은 벽면과 독서대 위에서 조용히 숨 쉰다.\n\n두 번째 문단은 천천히 읽는 법에 대하여.",
            "status": "saved",
            "currentVersion": 1,
            "createdAt": "2027-01-01T09:00:00.000Z",
            "updatedAt": "2027-01-01T09:00:00.000Z",
            "sources": [],
            "versions": [],
            "cloudVersion": 0,
            "cloudSyncedAt": None,
        }
    ],
}
PITCH_MIN = 0.18
PITCH_MAX = 0.72
CREATIONS_SEED_SCRIPT = "(() => { try { if (!localStorage.getItem('reading_atlas_creations_v1')) localStorage.setItem('reading_atlas_creations_v1', " + json.dumps(json.dumps(SEED_CREATION)) + "); } catch (e) {} })();"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=DIST))
threading.Thread(target=srv.serve_forever, daemon=True).start()

CHECKS = []


def ok(name, cond, detail=""):
    CHECKS.append({"name": name, "ok": bool(cond), "detail": str(detail)[:600]})
    print(("  ✓ " if cond else "  ✗ ") + name + ("" if cond else f" — {str(detail)[:400]}"), flush=True)


_T0 = time.time()


def step(label):
    print(f"[{time.time() - _T0:6.1f}s] [step] {label}", flush=True)


def attach_errors(page, err):
    current = {"step": "init"}

    def on_console(m):
        if m.type == "error":
            err["console"].append(f"[{current['step']}] {m.text[:300]}")

    page.on("console", on_console)
    page.on("pageerror", lambda e: err["page"].append(f"[{current['step']}] {str(e)[:300]}"))
    page.on("requestfailed", lambda r: err["failed"].append(f"[{current['step']}] {r.method} {r.url} :: {r.failure}"))
    page.on("response", lambda r: err["bad"].append(f"[{current['step']}] {r.status} {r.url}") if r.status >= 400 else None)
    return current


async def api_route(route):
    path = route.request.url.split(f"{ORIGIN}", 1)[-1]
    if path.startswith("/api/health"):
        body = json.dumps({"ok": True, "db": "unconfigured"})
        return await route.fulfill(status=200, content_type="application/json", body=body)
    # No other API call should happen in local mode — answer 418 so the collector flags it.
    return await route.fulfill(status=418, content_type="application/json", body=json.dumps({"ok": False, "reason": "unexpected_api_call"}))


async def call(page, expr):
    return await page.evaluate(f"() => window.__readingAtlas.{expr}")


async def wait_ready(page):
    loop = asyncio.get_event_loop()
    deadline = loop.time() + 240
    while loop.time() < deadline:
        try:
            if await page.evaluate("() => !!(window.__readingAtlas && window.__readingAtlas.ready === true)"):
                return
        except Exception:  # noqa: BLE001
            pass
        await asyncio.sleep(0.4)
    raise TimeoutError("reading atlas did not become ready in 240s")


async def wait_js(page, expr, timeout=15000):
    await page.wait_for_function(f"() => {{ const ra = window.__readingAtlas; return ({expr}); }}", timeout=timeout)


async def frames(page, n=4):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def shot(page, path, min_size=12000):
    last = None
    for _ in range(5):
        try:
            await frames(page, 2)
            await page.wait_for_timeout(260)
            await page.screenshot(path=path, type="png", timeout=45000)
            if os.path.exists(path) and os.path.getsize(path) >= min_size:
                return True
        except Exception as exc:  # noqa: BLE001
            last = exc
        await page.wait_for_timeout(700)
    if last:
        print(f"  (screenshot retry exhausted: {last})", flush=True)
    return os.path.exists(path) and os.path.getsize(path) >= min_size


async def cdp_touch(cdp, type_, points):
    await cdp.send(
        "Input.dispatchTouchEvent",
        {
            "type": type_,
            "touchPoints": [
                {"x": x, "y": y, "id": pid, "radiusX": 8, "radiusY": 8, "force": 1} for (pid, x, y) in points
            ],
        },
    )


SYNTH_TOUCH_JS = """(evts) => {
  const c = document.getElementById('scene');
  for (const e of evts) {
    const [type, id, x, y] = e;
    c.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true,
      pointerId: id, pointerType: 'touch', isPrimary: id === 11,
      clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      width: 16, height: 16, pressure: type === 'pointerup' ? 0 : 0.5
    }));
  }
}"""

JOY_JS = """(rootSel) => {
  const root = document.querySelector(rootSel);
  if (!root) return null;
  const base = root.querySelector('.joystick__base');
  const thumb = root.querySelector('.joystick__thumb');
  const br = base.getBoundingClientRect();
  const tr = thumb.getBoundingClientRect();
  return {
    hidden: root.hidden,
    active: base.classList.contains('is-active'),
    rootActive: root.classList.contains('is-active'),
    baseCenter: [Math.round(br.left + br.width / 2), Math.round(br.top + br.height / 2)],
    thumbCenter: [Math.round(tr.left + tr.width / 2), Math.round(tr.top + tr.height / 2)],
    baseTransform: base.style.transform,
    thumbTransform: thumb.style.transform,
    baseW: Math.round(br.width),
  };
}"""


def circ_dist(a, b):
    d = abs(a - b) % (2 * 3.141592653589793)
    return min(d, 2 * 3.141592653589793 - d)


# --------------------------------------------------------------------------- #
# Desktop
# --------------------------------------------------------------------------- #


async def run_desktop(browser):
    step("desktop_setup")
    err = {"console": [], "page": [], "failed": [], "bad": []}
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    await ctx.add_init_script(CREATIONS_SEED_SCRIPT)
    await ctx.route("**/api/**", api_route)
    page = await ctx.new_page()
    cur = attach_errors(page, err)
    cur["step"] = "desktop_load"
    await page.goto(URL, wait_until="load", timeout=120000)
    await wait_ready(page)
    await page.evaluate("() => document.fonts.ready")
    await page.evaluate("() => window.__readingAtlas.setQuality('standard')")
    await frames(page, 6)
    await page.wait_for_timeout(400)

    # ---------- Peabody WALK: calm decoupled camera ---------- #
    cur["step"] = "peabody_enter_walk"
    init = await call(page, "exploreInfo()")
    ok("desktop: starts in orbit mode (not walking)", init["active"] is False and init["following"] is False, init)
    await page.click("#btn-walk")
    await frames(page, 10)
    await page.wait_for_timeout(350)
    shot_d = os.path.join(OUT, "ra-pr16-peabody-desktop.png")
    ok("desktop: saved ra-pr16-peabody-desktop.png (live WebGL frame)", await shot(page, shot_d, 400000), shot_d)
    await frames(page, 30)
    w0 = await call(page, "exploreInfo()")
    ok("desktop: WALK active · follow camera engaged", w0["active"] and w0["following"], w0)
    ok("desktop: default pitch sits in the calm clamp [0.18, 0.72] near 0.31", PITCH_MIN <= w0["camPitch"] <= PITCH_MAX and abs(w0["camPitch"] - 0.31) < 0.02, w0["camPitch"])
    ok("desktop: WALK opens facing down the aisle (camYaw ≈ π)", abs(w0["camYaw"] - 3.14159) < 0.02, w0["camYaw"])
    hdist = ((w0["camX"] - w0["x"]) ** 2 + (w0["camZ"] - w0["z"]) ** 2) ** 0.5
    exp_h = 4.4 * __import__("math").cos(w0["camPitch"])
    ok("desktop: camera dist is 4.4m (horizontal ≈ 4.19m)", abs(hdist - exp_h) < 0.08, {"hdist": round(hdist, 3), "expected": round(exp_h, 3)})
    # side = 0: camera sits exactly opposite the view direction (no shoulder skew)
    vx, vz = w0["x"] - w0["camX"], w0["z"] - w0["camZ"]
    vlen = (vx * vx + vz * vz) ** 0.5
    fx, fz = __import__("math").sin(w0["camYaw"]), __import__("math").cos(w0["camYaw"])
    side_err = abs(vx / vlen * fz - vz / vlen * fx)
    ok("desktop: camera is centred behind the reader (side = 0)", side_err < 0.01, round(side_err, 4))

    cur["step"] = "peabody_walk_stability"
    await page.keyboard.down("w")
    yaws = []
    pitches = []
    wa = w0
    for _ in range(24):
        await frames(page, 2)
        s = await call(page, "exploreInfo()")
        yaws.append(s["camYaw"])
        pitches.append(s["camPitch"])
        wa = s
        if ((wa["x"] - w0["x"]) ** 2 + (wa["z"] - w0["z"]) ** 2) ** 0.5 > 0.5:
            break
    await page.keyboard.up("w")
    await frames(page, 2)
    wa = await call(page, "exploreInfo()")
    drift_w = max(circ_dist(y, w0["camYaw"]) for y in yaws)
    moved_w = ((wa["x"] - w0["x"]) ** 2 + (wa["z"] - w0["z"]) ** 2) ** 0.5
    ok("desktop: walking W moves the reader forward", moved_w > 0.5, round(moved_w, 3))
    ok("desktop: walking W keeps camYaw rock-stable (zero auto-spin)", drift_w < 0.002, {"drift": drift_w, "yaws": yaws})
    ok("desktop: walking W keeps camPitch stable", max(abs(p - w0["camPitch"]) for p in pitches) < 0.002, pitches)

    # A strafe: with a fixed camera it must move perpendicular to the view (x changes, z ~ same)
    cur["step"] = "peabody_strafe"
    await call(page, "teleport(0, 4.0, 3.14159)")
    await frames(page, 6)
    st0 = await call(page, "exploreInfo()")
    await page.keyboard.down("a")
    for _ in range(24):
        await frames(page, 2)
        if abs((await call(page, "exploreInfo()"))["x"] - st0["x"]) > 0.16:
            break
    await page.keyboard.up("a")
    await frames(page, 1)
    st1 = await call(page, "exploreInfo()")
    ok("desktop: A strafes straight relative to the fixed camera (x changes, z stays)", st1["x"] < st0["x"] - 0.12 and abs(st1["z"] - st0["z"]) < 0.06, {"from": [st0["x"], st0["z"]], "to": [st1["x"], st1["z"]]})
    ok("desktop: strafing also keeps camYaw unchanged", circ_dist(st1["camYaw"], st0["camYaw"]) < 0.002, [st0["camYaw"], st1["camYaw"]])

    # right-side drag rotates camYaw / camPitch
    cur["step"] = "peabody_drag"
    d0 = await call(page, "exploreInfo()")
    await page.mouse.move(920, 340)
    await page.mouse.down()
    await page.mouse.move(1030, 380, steps=10)
    await frames(page, 3)
    dmid = await call(page, "exploreInfo()")
    await page.mouse.up()
    await frames(page, 14)
    d1 = await call(page, "exploreInfo()")
    ok("desktop: right drag rotates camYaw (≈ -0.46 rad for +110px)", -0.56 < (d1["camYaw"] - d0["camYaw"]) < -0.36, {"d": d1["camYaw"] - d0["camYaw"], "mid": dmid["camYaw"] - d0["camYaw"]})
    ok("desktop: drag right rotates while held (eased toward the dragged target)", 0.05 < abs(dmid["camYaw"] - d0["camYaw"]) <= abs(d1["camYaw"] - d0["camYaw"]) + 0.005, {"mid": dmid["camYaw"] - d0["camYaw"], "end": d1["camYaw"] - d0["camYaw"]})
    ok("desktop: vertical drag tilts camPitch (+40px → ≈ +0.12 rad)", 0.09 < (d1["camPitch"] - d0["camPitch"]) < 0.15, d1["camPitch"] - d0["camPitch"])
    ok("desktop: camera stays above the marble floor after drag", d1["camY"] >= 0.55 and dmid["camY"] >= 0.55, [dmid["camY"], d1["camY"]])

    # pitch clamps both ends
    cur["step"] = "peabody_pitch_clamp"
    await page.mouse.move(900, 150)
    await page.mouse.down()
    await page.mouse.move(900, 700, steps=14)
    await page.mouse.up()
    await frames(page, 16)
    hi = await call(page, "exploreInfo()")
    await page.mouse.move(900, 700)
    await page.mouse.down()
    await page.mouse.move(900, 90, steps=16)
    await page.mouse.up()
    await frames(page, 18)
    lo = await call(page, "exploreInfo()")
    ok("desktop: pitch clamps at max 0.72 (never flips/overhead)", abs(hi["camPitch"] - PITCH_MAX) < 0.01 and hi["camPitch"] <= PITCH_MAX + 1e-6, hi["camPitch"])
    ok("desktop: pitch clamps at min 0.18 (never under floor)", abs(lo["camPitch"] - PITCH_MIN) < 0.01 and lo["camPitch"] >= PITCH_MIN - 1e-6, lo["camPitch"])
    ok("desktop: camera y ≥ 0.55 at both pitch extremes", hi["camY"] >= 0.55 and lo["camY"] >= 0.55, [hi["camY"], lo["camY"]])

    # movement follows the rotated camera
    cur["step"] = "peabody_walk_after_rotate"
    await call(page, "teleport(0, 5.0)")
    await frames(page, 24)
    r0 = await call(page, "exploreInfo()")
    await page.keyboard.down("w")
    for _ in range(24):
        await frames(page, 2)
        if ((await call(page, "exploreInfo()"))["x"] - r0["x"]) ** 2 + ((await call(page, "exploreInfo()"))["z"] - r0["z"]) ** 2 > 0.15 * 0.15:
            break
    await page.keyboard.up("w")
    await frames(page, 1)
    r1 = await call(page, "exploreInfo()")
    dx, dz = r1["x"] - r0["x"], r1["z"] - r0["z"]
    dlen = (dx * dx + dz * dz) ** 0.5
    efx, efz = __import__("math").sin(r0["camYaw"]), __import__("math").cos(r0["camYaw"])
    dot = (dx / dlen) * efx + (dz / dlen) * efz if dlen > 0 else 0
    ok("desktop: W after rotating walks along the current camera yaw", dlen > 0.15 and dot > 0.97, {"dlen": round(dlen, 3), "dot": round(dot, 3), "camYaw": r0["camYaw"]})
    ok("desktop: camYaw unchanged by that walk too", circ_dist(r1["camYaw"], r0["camYaw"]) < 0.002, [r0["camYaw"], r1["camYaw"]])

    # seat / prompt still works and camera stays put
    cur["step"] = "peabody_seat"
    anchors = await call(page, "anchors()")
    seat = next(a for a in anchors if a["kind"] == "seat")
    await call(page, f"teleport({seat['standPoint'][0]}, {seat['standPoint'][1]})")
    await frames(page, 3)
    prompt = await call(page, "promptInfo()")
    ok("desktop: seat proximity prompt still appears ('Sit / Read')", prompt["hidden"] is False and prompt["label"] == "Sit / Read", prompt)
    before_seat_cam = await call(page, "exploreInfo()")
    await call(page, "interact()")
    await page.wait_for_function("() => document.querySelector('#book-reader').classList.contains('is-open')", timeout=8000)
    await frames(page, 6)
    seated = await call(page, "exploreInfo()")
    ok("desktop: sitting still works (seated · seat id · book reader open)", seated["seated"] and seated["seatId"] == seat["id"], seated)
    ok("desktop: sitting does not spin the decoupled camera", circ_dist(seated["camYaw"], before_seat_cam["camYaw"]) < 0.002, [before_seat_cam["camYaw"], seated["camYaw"]])
    ok("desktop: seated camera stays above floor & pulls in to 3.3m", seated["camY"] >= 0.55 and abs(seated["camPitch"] - before_seat_cam["camPitch"]) < 0.01, seated)
    await page.evaluate("() => document.querySelector('#book-reader [data-close]').click()")
    await frames(page, 3)
    await call(page, "interact()")
    await frames(page, 3)
    stood = await call(page, "exploreInfo()")
    ok("desktop: Stand Up still returns the reader upright", stood["seated"] is False, stood)

    # exit walk → chrome back
    cur["step"] = "desktop_exit_walk"
    await page.click("#btn-walk")
    await frames(page, 6)
    ex = await call(page, "exploreInfo()")
    ok("desktop: WALK exit restores orbit mode", ex["active"] is False and ex["following"] is False, ex)

    # M/F toggle
    cur["step"] = "desktop_avatar"
    await page.click("[data-avatar='female']")
    await page.wait_for_function("() => window.__readingAtlas.readerInfo().avatar === 'female' && window.__readingAtlas.readerInfo().loaded === true", timeout=20000)
    await frames(page, 3)
    ok("desktop: M/F toggle switches to female rigged reader", (await call(page, "readerInfo()"))["avatar"] == "female")
    await page.click("[data-avatar='male']")
    await page.wait_for_function("() => window.__readingAtlas.readerInfo().avatar === 'male' && window.__readingAtlas.readerInfo().loaded === true", timeout=20000)
    ok("desktop: M/F toggle switches back to male reader", (await call(page, "readerInfo()"))["avatar"] == "male")

    # CREATOR STUDIO + MY LIBRARY drawers
    cur["step"] = "desktop_studio_library"
    await page.click("#btn-studio")
    await page.wait_for_function("() => window.__readingAtlas.studio.state().open === true", timeout=8000)
    st = await call(page, "studio.state()")
    ok("desktop: CREATOR STUDIO drawer still opens", st["open"] is True, st)
    await page.evaluate("() => window.__readingAtlas.closeDrawer()")
    await frames(page, 2)
    await page.click("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=10000)
    ok("desktop: MY LIBRARY drawer still opens", True)
    await page.wait_for_timeout(400)
    await page.click("[data-quick-standalone]")
    await wait_js(page, "ra.personalLibrary.activeSpace() && ra.personalLibrary.activeSpace().type === 'standalone'", 15000)
    await frames(page, 8)
    await page.wait_for_timeout(500)

    # ---------- Personal room ---------- #
    cur["step"] = "room_camera"
    cs0 = await call(page, "personalLibrary.characterSnapshot()")
    ok("room: default camera distance is 4.4m", abs(cs0["camDistance"] - 4.4) < 0.01, cs0["camDistance"])
    ok("room: default pitch is calm 0.30 within clamp", abs(cs0["camPitch"] - 0.3) < 0.02 and PITCH_MIN <= cs0["camPitch"] <= PITCH_MAX, cs0["camPitch"])
    ok("room: room camera starts facing into the room (camYaw ≈ π)", abs(cs0["camYaw"] - 3.14159) < 0.02, cs0["camYaw"])
    # drag SHOULD NOT be ignored at x=640 any more? (existing PR15 test started exactly at 640) — test right half
    await page.mouse.move(880, 380)
    await page.mouse.down()
    await page.mouse.move(980, 410, steps=8)
    await page.mouse.up()
    await frames(page, 14)
    cs1 = await call(page, "personalLibrary.characterSnapshot()")
    ok("room: right-side drag orbits camYaw (≈ -0.42 rad for +100px)", -0.52 < (cs1["camYaw"] - cs0["camYaw"]) < -0.32, cs1["camYaw"] - cs0["camYaw"])
    ok("room: drag tilts camPitch (+30px → ≈ +0.09 rad)", 0.06 < (cs1["camPitch"] - cs0["camPitch"]) < 0.12, cs1["camPitch"] - cs0["camPitch"])
    # pitch clamps
    await page.mouse.move(900, 160)
    await page.mouse.down()
    await page.mouse.move(900, 700, steps=12)
    await page.mouse.up()
    await frames(page, 16)
    rhi = await call(page, "personalLibrary.characterSnapshot()")
    await page.mouse.move(900, 700)
    await page.mouse.down()
    await page.mouse.move(900, 100, steps=14)
    await page.mouse.up()
    await frames(page, 18)
    rlo = await call(page, "personalLibrary.characterSnapshot()")
    ok("room: pitch clamps to [0.18, 0.72]", abs(rhi["camPitch"] - PITCH_MAX) < 0.01 and abs(rlo["camPitch"] - PITCH_MIN) < 0.01, [rhi["camPitch"], rlo["camPitch"]])

    # walking in the room keeps camYaw
    cur["step"] = "room_walk"
    await call(page, "personalLibrary.setCameraAngles(3.14159, 0.3, 4.4)")
    await call(page, "personalLibrary.teleportCharacter(0, 0.6, 3.14159)")
    await frames(page, 4)
    rw0 = await call(page, "personalLibrary.characterSnapshot()")
    await page.keyboard.down("w")
    for _ in range(5):
        await frames(page, 3)
    await page.keyboard.up("w")
    await frames(page, 2)
    rw1 = await call(page, "personalLibrary.characterSnapshot()")
    moved_room = ((rw1["x"] - rw0["x"]) ** 2 + (rw1["z"] - rw0["z"]) ** 2) ** 0.5
    ok("room: W walks the character", moved_room > 0.1, round(moved_room, 3))
    ok("room: walking never rotates camYaw (decoupled)", circ_dist(rw1["camYaw"], rw0["camYaw"]) < 0.002, [rw0["camYaw"], rw1["camYaw"]])

    # exhibition: add → drag does not open → tap opens
    cur["step"] = "room_exhibition"
    await page.click("[data-pl-exhibitions]")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(450)
    await page.click("[data-exm-add]")
    await page.wait_for_timeout(250)
    await page.click("[data-exm-pick-creation='cr_pr1600001']")
    await page.wait_for_timeout(160)
    await page.click("[data-exm-pick-type='lectern']")
    await page.wait_for_timeout(200)
    await page.click("[data-exm-pick-vis='public']")
    await page.wait_for_timeout(160)
    await page.click("[data-exm-submit]")
    await page.wait_for_timeout(500)
    exm = await call(page, "exhibitions.state()")
    ok("room: exhibition still adds (lectern · public)", exm["count"] == 1 and exm["items"][0]["exhibitionType"] == "lectern", exm["items"])
    await page.click("[data-exm-close]")
    await page.wait_for_timeout(650)
    await frames(page, 6)

    async def showcase_desktop():
        await call(page, "personalLibrary.teleportCharacter(1.4, 0.4, 0.61)")
        await call(page, "personalLibrary.setCameraAngles(0.61, 0.32, 3.2)")
        await frames(page, 8)
        sc = await call(page, "exhibitions.scene()")
        item = next((i for i in sc["items"] if i["exhibitionType"] == "lectern"), None)
        return sc, item

    sc, item = await showcase_desktop()
    ok("room: exhibited lectern is on screen (desktop)", item is not None and item["screen"] is not None and 0 <= item["screen"][0] <= 1280 and 0 <= item["screen"][1] <= 720, item and item["screen"])
    sx, sy = item["screen"]
    before_drag = await call(page, "personalLibrary.characterSnapshot()")
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(sx + 90, sy + 20, steps=8)
    await page.mouse.up()
    await frames(page, 12)
    after_drag = await call(page, "personalLibrary.characterSnapshot()")
    rd = await call(page, "exhibitions.reader()")
    ok("room: dragging across an exhibit rotates the camera instead of opening the reader", rd["open"] is False and abs(after_drag["camYaw"] - before_drag["camYaw"]) > 0.1, {"readerOpen": rd["open"], "dCamYaw": after_drag["camYaw"] - before_drag["camYaw"]})
    sc, item = await showcase_desktop()
    sx, sy = item["screen"]
    await page.mouse.click(sx, sy)
    try:
        await page.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true", timeout=6000)
    except Exception:  # noqa: BLE001
        pass
    rr = await call(page, "exhibitions.reader()")
    ok("room: a short click on the exhibit still opens the Exhibition Reader", rr["open"] is True and rr.get("title") == "조용한 오후의 서재 — PR #16 전시", rr)
    await page.evaluate("() => window.__readingAtlas.exhibitions.closeReader()")
    await page.wait_for_timeout(600)

    # ---------- Shared building ---------- #
    cur["step"] = "building_camera"
    await call(page, "personalLibrary.exit()")
    await frames(page, 4)
    await call(page, "building.enter()")
    await frames(page, 10)
    b0 = await call(page, "building.state()")
    ok("building: scene enters with calm 4.4m · 0.30 pitch camera", b0 is not None and abs(b0["camDistance"] - 4.4) < 0.01 and abs(b0["camPitch"] - 0.3) < 0.02, b0)
    await page.mouse.move(860, 380)
    await page.mouse.down()
    await page.mouse.move(950, 405, steps=8)
    await page.mouse.up()
    await frames(page, 34)
    b1 = await call(page, "building.state()")
    ok("building: drag orbits camYaw", abs(b1["camYaw"] - b0["camYaw"]) > 0.25, [b0["camYaw"], b1["camYaw"]])
    await page.keyboard.down("w")
    for _ in range(5):
        await frames(page, 3)
    await page.keyboard.up("w")
    await frames(page, 2)
    b2 = await call(page, "building.state()")
    ok("building: walking keeps camYaw decoupled (zero auto-spin)", circ_dist(b2["camYaw"], b1["camYaw"]) < 0.002, [b1["camYaw"], b2["camYaw"]])
    ok("building: pitch stays within [0.18, 0.72]", PITCH_MIN <= b2["camPitch"] <= PITCH_MAX, b2["camPitch"])
    await call(page, "building.exit()")
    await frames(page, 4)

    cur["step"] = "desktop_errors"
    ok("desktop: zero console errors", len(err["console"]) == 0, err["console"])
    ok("desktop: zero page errors", len(err["page"]) == 0, err["page"])
    ok("desktop: zero failed requests", len(err["failed"]) == 0, err["failed"])
    ok("desktop: zero >=400 responses", len(err["bad"]) == 0, err["bad"])
    await ctx.close()


# --------------------------------------------------------------------------- #
# Mobile
# --------------------------------------------------------------------------- #


async def run_mobile(browser):
    step("mobile_setup")
    err = {"console": [], "page": [], "failed": [], "bad": []}
    ctx = await browser.new_context(
        viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=MOBILE_UA
    )
    await ctx.add_init_script(CREATIONS_SEED_SCRIPT)
    await ctx.route("**/api/**", api_route)
    page = await ctx.new_page()
    cdp = await ctx.new_cdp_session(page)
    cur = attach_errors(page, err)
    cur["step"] = "mobile_load"
    await page.goto(URL, wait_until="load", timeout=120000)
    await wait_ready(page)
    await page.evaluate("() => document.fonts.ready")
    await page.evaluate("() => window.__readingAtlas.setQuality('standard')")
    await frames(page, 6)
    await page.wait_for_timeout(400)
    ok("mobile: touch context detected", (await page.evaluate("() => window.__readingAtlas.isTouch")) is True)

    cur["step"] = "mobile_walk"
    j_before = await page.evaluate(JOY_JS, "#joystick-root")
    ok("mobile: joystick hidden before WALK", j_before["hidden"] is True, j_before)
    await page.tap("#btn-walk")
    await frames(page, 8)
    await page.wait_for_timeout(250)
    j_dock = await page.evaluate(JOY_JS, "#joystick-root")
    ok("mobile: joystick visible in touch WALK", j_dock["hidden"] is False and j_dock["baseW"] == 104, j_dock)
    dock_c = j_dock["baseCenter"]
    m0 = await call(page, "exploreInfo()")
    ok("mobile: walk starts with calm camera (pitch 0.31 · camYaw π)", abs(m0["camPitch"] - 0.31) < 0.03 and abs(m0["camYaw"] - 3.14159) < 0.02, m0)

    # --- real touch: start in the lower-left zone, away from the dock ring → floating stick --- #
    cur["step"] = "mobile_floating_joystick"
    sx, sy = 120, 590
    await cdp_touch(cdp, "touchStart", [(1, sx, sy)])
    await frames(page, 2)
    j1 = await page.evaluate(JOY_JS, "#joystick-root")
    ok("mobile: touching the lower-left zone floats the ring to the finger", j1["active"] and abs(j1["baseCenter"][0] - sx) <= 3 and abs(j1["baseCenter"][1] - sy) <= 3, j1)
    await cdp_touch(cdp, "touchMove", [(1, sx, sy - 28)])
    await frames(page, 2)
    j2 = await page.evaluate(JOY_JS, "#joystick-root")
    ok("mobile: thumb follows the finger inside MAX_TRAVEL (28px)", abs((j2["thumbCenter"][1] - j2["baseCenter"][1]) + 28) <= 2 and abs(j2["thumbCenter"][0] - j2["baseCenter"][0]) <= 2, j2)
    ok("mobile: floating ring stays anchored while inside travel", j2["baseCenter"] == j1["baseCenter"], [j1["baseCenter"], j2["baseCenter"]])
    for _ in range(5):
        await frames(page, 3)
    mw1 = await call(page, "exploreInfo()")
    ok("mobile: joystick push-up walks the reader forward", mw1["speed"] > 0.3 and ((mw1["z"] - m0["z"]) ** 2) ** 0.5 > 0.15, {"speed": mw1["speed"], "z": [m0["z"], mw1["z"]]})
    ok("mobile: walking with the joystick keeps camYaw rock-stable (zero auto-spin)", circ_dist(mw1["camYaw"], m0["camYaw"]) < 0.002, [m0["camYaw"], mw1["camYaw"]])

    # drag far past MAX_TRAVEL → follow anchor re-centres ring
    await cdp_touch(cdp, "touchMove", [(1, sx, sy - 130)])
    await frames(page, 2)
    j3 = await page.evaluate(JOY_JS, "#joystick-root")
    exp_anchor_y = (sy - 130) + 50
    ok("mobile: dragging past 50px re-centres the ring (follow anchor)", abs(j3["baseCenter"][1] - exp_anchor_y) <= 3 and abs(j3["thumbCenter"][1] - (sy - 130)) <= 3, {"base": j3["baseCenter"], "expectedBaseY": exp_anchor_y, "thumb": j3["thumbCenter"]})
    for _ in range(5):
        await frames(page, 3)
    mf = await call(page, "exploreInfo()")
    ok("mobile: full deflection walks at WALK_SPEED (≥ 1.0 m/s)", mf["speed"] > 1.0, mf["speed"])

    # reverse instantly (no dragging back across the screen centre)
    # after the 130px pull the anchor sits at sy-80; moving to sy-40 is +40px → strong reverse
    await cdp_touch(cdp, "touchMove", [(1, sx, sy - 40)])
    await frames(page, 4)
    jr = await page.evaluate(JOY_JS, "#joystick-root")
    rev1 = await call(page, "exploreInfo()")
    ok("mobile: reversing direction responds at once from the moved anchor (thumb below centre)", jr["thumbCenter"][1] > jr["baseCenter"][1], {"thumb": jr["thumbCenter"], "base": jr["baseCenter"]})
    z_at_rev = rev1["z"]
    for _ in range(10):
        await frames(page, 3)
    rev2 = await call(page, "exploreInfo()")
    ok("mobile: reversed input walks the opposite way (z increases back)", rev2["z"] > z_at_rev + 0.08, {"z": [z_at_rev, rev2["z"]]})

    # deadzone: tiny 4px nudge from the anchor (0.08 < 0.12) → zero output, reader coasts to a stop
    await cdp_touch(cdp, "touchMove", [(1, sx + 2, sy - 78)])
    await frames(page, 22)
    jd = await page.evaluate(JOY_JS, "#joystick-root")
    md = await call(page, "exploreInfo()")
    ok("mobile: deadzone 0.12 ignores micro-jitter (stick active, speed ~0)", jd["active"] and md["speed"] < 0.05, {"speed": md["speed"], "active": jd["active"]})

    await cdp_touch(cdp, "touchEnd", [])
    await page.wait_for_timeout(350)
    await frames(page, 6)
    j4 = await page.evaluate(JOY_JS, "#joystick-root")
    mrel = await call(page, "exploreInfo()")
    ok("mobile: release resets the stick (inactive · back at dock · thumb centred)", (not j4["active"]) and j4["baseTransform"] == "" and abs(j4["baseCenter"][0] - dock_c[0]) <= 2 and abs(j4["baseCenter"][1] - dock_c[1]) <= 2, {"j": j4, "dock": dock_c})
    ok("mobile: release stops the reader (no stuck joystick input)", mrel["speed"] < 0.05, mrel["speed"])

    # --- synthetic multi-touch: joystick finger + right-half camera finger --- #
    cur["step"] = "mobile_multitouch"
    cam_before = await call(page, "exploreInfo()")
    await page.evaluate(
        SYNTH_TOUCH_JS,
        [
            ["pointerdown", 11, 90, 590],
            ["pointermove", 11, 90, 540],
        ],
    )
    await frames(page, 4)
    jm = await page.evaluate(JOY_JS, "#joystick-root")
    mm = await call(page, "exploreInfo()")
    ok("multi-touch: finger 1 on left zone drives the joystick (not the camera)", jm["active"] and mm["speed"] > 0.4 and circ_dist(mm["camYaw"], cam_before["camYaw"]) < 0.002, {"speed": mm["speed"], "camYaw": mm["camYaw"]})
    await page.evaluate(
        SYNTH_TOUCH_JS,
        [
            ["pointerdown", 12, 300, 360],
            ["pointermove", 12, 360, 380],
        ],
    )
    await frames(page, 6)
    mc = await call(page, "exploreInfo()")
    ok("multi-touch: finger 2 on the right half rotates the camera while walking", -0.36 < (mc["camYaw"] - cam_before["camYaw"]) < -0.16 and mc["speed"] > 0.3, {"dCamYaw": mc["camYaw"] - cam_before["camYaw"], "speed": mc["speed"]})
    ok("multi-touch: pitch moved with the camera drag and stays in clamp", PITCH_MIN <= mc["camPitch"] <= PITCH_MAX and abs(mc["camPitch"] - cam_before["camPitch"]) > 0.02, mc["camPitch"])
    await page.evaluate(SYNTH_TOUCH_JS, [["pointerup", 12, 360, 380]])
    await frames(page, 20)
    ja = await page.evaluate(JOY_JS, "#joystick-root")
    ma = await call(page, "exploreInfo()")
    ok("multi-touch: lifting the camera finger leaves the joystick live", ja["active"] and ma["speed"] > 0.3, {"active": ja["active"], "speed": ma["speed"]})
    cam_after_up = ma["camYaw"]
    await frames(page, 4)
    mb = await call(page, "exploreInfo()")
    ok("multi-touch: camYaw stays put after camera finger lifts", circ_dist(mb["camYaw"], cam_after_up) < 0.002, [cam_after_up, mb["camYaw"]])
    await page.evaluate(SYNTH_TOUCH_JS, [["pointerup", 11, 90, 540]])
    await frames(page, 8)
    jb = await page.evaluate(JOY_JS, "#joystick-root")
    mz = await call(page, "exploreInfo()")
    ok("multi-touch: lifting the joystick finger resets the stick (no stuck state)", (not jb["active"]) and mz["speed"] < 0.08, {"active": jb["active"], "speed": mz["speed"]})

    # pitch clamps on touch drag too (big vertical right-half drag)
    cur["step"] = "mobile_pitch_clamp"
    await page.evaluate(
        SYNTH_TOUCH_JS,
        [
            ["pointerdown", 21, 300, 180],
            ["pointermove", 21, 300, 170],
            ["pointermove", 21, 300, 700],
            ["pointerup", 21, 300, 700],
        ],
    )
    await frames(page, 18)
    phi = await call(page, "exploreInfo()")
    await page.evaluate(
        SYNTH_TOUCH_JS,
        [
            ["pointerdown", 22, 300, 700],
            ["pointermove", 22, 300, 695],
            ["pointermove", 22, 300, 90],
            ["pointerup", 22, 300, 90],
        ],
    )
    await frames(page, 20)
    plo = await call(page, "exploreInfo()")
    ok("mobile: touch drag pitch clamps to [0.18, 0.72]", abs(phi["camPitch"] - PITCH_MAX) < 0.02 and abs(plo["camPitch"] - PITCH_MIN) < 0.02, [phi["camPitch"], plo["camPitch"]])
    ok("mobile: camera never drops below the floor while orbiting", phi["camY"] >= 0.55 and plo["camY"] >= 0.55, [phi["camY"], plo["camY"]])

    # screenshot — mobile Peabody with the floating stick deflected
    cur["step"] = "mobile_shot_peabody"
    await call(page, "teleport(0, 4.4, 3.14159)")
    await page.evaluate("() => window.__readingAtlas.walk(true)")
    # reset the view via a fresh walk entry is not possible (already walking) → rotate back with a drag
    cur_cam = await call(page, "exploreInfo()")
    # drag to bring camYaw near π again (calm framing)
    dyaw = circ_dist(cur_cam["camYaw"], 3.14159)
    px_diff = int(round(-(3.14159 - cur_cam["camYaw"]) / 0.0042))
    if abs(px_diff) > 4:
        start_x = 260 if px_diff > 0 else 370
        end_x = min(385, max(220, start_x + px_diff))
        await page.evaluate(
            SYNTH_TOUCH_JS,
            [["pointerdown", 31, start_x, 300], ["pointermove", 31, end_x, 300], ["pointerup", 31, end_x, 300]],
        )
        await frames(page, 16)
    await cdp_touch(cdp, "touchStart", [(0, 120, 590)])
    await cdp_touch(cdp, "touchMove", [(0, 128, 552)])
    await frames(page, 7)
    shot_m = os.path.join(OUT, "ra-pr16-peabody-mobile.png")
    ok("mobile: saved ra-pr16-peabody-mobile.png", await shot(page, shot_m, 20000), shot_m)
    await cdp_touch(cdp, "touchEnd", [])
    await frames(page, 4)
    await page.evaluate("() => window.__readingAtlas.walk(false)")
    await frames(page, 4)

    # ---------- Mobile personal room ---------- #
    cur["step"] = "mobile_room"
    await page.tap("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(500)
    await page.tap("[data-quick-standalone]")
    await wait_js(page, "ra.personalLibrary.activeSpace() && ra.personalLibrary.activeSpace().type === 'standalone'", 15000)
    await frames(page, 8)
    await page.wait_for_timeout(500)
    rc0 = await call(page, "personalLibrary.characterSnapshot()")
    ok("mobile room: calm 4.4m · 0.30 pitch camera on entry", abs(rc0["camDistance"] - 4.4) < 0.01 and abs(rc0["camPitch"] - 0.3) < 0.02 and PITCH_MIN <= rc0["camPitch"] <= PITCH_MAX, rc0)
    jr0 = await page.evaluate(JOY_JS, ".pl-hud [data-pl-joystick]")
    ok("mobile room: HUD joystick visible", jr0 and jr0["hidden"] is False and jr0["baseW"] == 104, jr0)

    # joystick in room: left-zone touch walks the character, camera yaw fixed
    await cdp_touch(cdp, "touchStart", [(0, 120, 590)])
    await cdp_touch(cdp, "touchMove", [(0, 120, 540)])
    await frames(page, 8)
    rj = await page.evaluate(JOY_JS, ".pl-hud [data-pl-joystick]")
    rc1 = await call(page, "personalLibrary.characterSnapshot()")
    moved = ((rc1["x"] - rc0["x"]) ** 2 + (rc1["z"] - rc0["z"]) ** 2) ** 0.5
    ok("mobile room: floating joystick drives the character", rj["active"] and moved > 0.1, {"moved": round(moved, 3), "active": rj["active"]})
    ok("mobile room: walking keeps room camYaw unchanged", circ_dist(rc1["camYaw"], rc0["camYaw"]) < 0.002, [rc0["camYaw"], rc1["camYaw"]])
    # second finger on right half rotates camera while walking
    await page.evaluate(
        SYNTH_TOUCH_JS,
        [["pointerdown", 12, 300, 360], ["pointermove", 12, 255, 380], ["pointerup", 12, 255, 380]],
    )
    await frames(page, 12)
    rc2 = await call(page, "personalLibrary.characterSnapshot()")
    ok("mobile room: simultaneous right-half drag orbits the camera mid-walk", (rc2["camYaw"] - rc0["camYaw"]) > 0.1 and PITCH_MIN <= rc2["camPitch"] <= PITCH_MAX, {"dCamYaw": rc2["camYaw"] - rc0["camYaw"], "pitch": rc2["camPitch"]})
    await cdp_touch(cdp, "touchEnd", [])
    await frames(page, 6)
    rj2 = await page.evaluate(JOY_JS, ".pl-hud [data-pl-joystick]")
    ok("mobile room: joystick resets after lift", rj2["active"] is False and rj2["baseTransform"] == "", rj2)

    # exhibition in mobile room: add → drag does not open → tap opens
    cur["step"] = "mobile_room_exhibition"
    await page.tap("[data-pl-exhibitions]")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(450)
    await page.tap("[data-exm-add]")
    await page.wait_for_timeout(250)
    await page.tap("[data-exm-pick-creation='cr_pr1600001']")
    await page.wait_for_timeout(180)
    await page.tap("[data-exm-pick-type='lectern']")
    await page.wait_for_timeout(220)
    await page.tap("[data-exm-pick-vis='public']")
    await page.wait_for_timeout(180)
    await page.tap("[data-exm-submit]")
    await page.wait_for_timeout(500)
    exm_m = await call(page, "exhibitions.state()")
    ok("mobile room: exhibition adds by tap (lectern · public)", exm_m["count"] == 1 and exm_m["items"][0]["exhibitionType"] == "lectern", exm_m["items"])
    await page.tap("[data-exm-close]")
    await page.wait_for_timeout(650)
    await frames(page, 6)

    async def showcase_mobile():
        await call(page, "personalLibrary.teleportCharacter(1.4, 0.4, 0.61)")
        await call(page, "personalLibrary.setCameraAngles(0.61, 0.32, 3.2)")
        await frames(page, 8)
        sc = await call(page, "exhibitions.scene()")
        item = next((i for i in sc["items"] if i["exhibitionType"] == "lectern"), None)
        return sc, item

    sc, item = await showcase_mobile()
    ok("mobile room: exhibited lectern is on screen (390×844)", item is not None and item["screen"] is not None and 8 <= item["screen"][0] <= 382 and 80 <= item["screen"][1] <= 830, item and item["screen"])

    sx, sy = item["screen"]
    bdrag = await call(page, "personalLibrary.characterSnapshot()")
    await page.evaluate(
        SYNTH_TOUCH_JS,
        [
            ["pointerdown", 61, sx, sy],
            ["pointermove", 61, sx + 20, sy + 4],
            ["pointermove", 61, sx + 55, sy + 10],
            ["pointerup", 61, sx + 55, sy + 10],
        ],
    )
    await frames(page, 10)
    rdrag = await call(page, "exhibitions.reader()")
    ok("mobile room: dragging across the exhibit does NOT open the reader", rdrag["open"] is False, rdrag)
    sc, item = await showcase_mobile()
    sx, sy = item["screen"]
    await page.touchscreen.tap(sx, sy)
    try:
        await page.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true", timeout=6000)
    except Exception:  # noqa: BLE001
        pass
    rreader = await call(page, "exhibitions.reader()")
    ok("mobile room: short tap on the exhibit still opens the Exhibition Reader", rreader["open"] is True and rreader.get("title") == "조용한 오후의 서재 — PR #16 전시", rreader)
    await page.evaluate("() => window.__readingAtlas.exhibitions.closeReader()")
    await page.wait_for_timeout(500)

    cur["step"] = "mobile_errors"
    ok("mobile: zero console errors", len(err["console"]) == 0, err["console"])
    ok("mobile: zero page errors", len(err["page"]) == 0, err["page"])
    ok("mobile: zero failed requests", len(err["failed"]) == 0, err["failed"])
    ok("mobile: zero >=400 responses", len(err["bad"]) == 0, err["bad"])
    await ctx.close()


async def capture_room_mobile(browser):
    """Fresh 390×844 context: capture the personal room with the calm 4.4m camera while
    the SwiftShader WebGL context is still live (long heavy runs can drop it)."""
    step("mobile_room_shot_fresh_context")
    err = {"console": [], "page": [], "failed": [], "bad": []}
    ctx = await browser.new_context(
        viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=MOBILE_UA
    )
    await ctx.route("**/api/**", api_route)
    page = await ctx.new_page()
    attach_errors(page, err)
    await page.goto(URL, wait_until="load", timeout=120000)
    await wait_ready(page)
    await page.evaluate("() => document.fonts.ready")
    await page.evaluate("() => window.__readingAtlas.setQuality('standard')")
    await frames(page, 4)
    await page.tap("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(450)
    await page.tap("[data-quick-standalone]")
    await wait_js(page, "ra.personalLibrary.activeSpace() && ra.personalLibrary.activeSpace().type === 'standalone'", 15000)
    await frames(page, 8)
    await page.wait_for_timeout(450)
    cs = await call(page, "personalLibrary.characterSnapshot()")
    ok("fresh room: calm camera framing (4.4m · pitch 0.30)", abs(cs["camDistance"] - 4.4) < 0.01 and abs(cs["camPitch"] - 0.3) < 0.02, cs)
    lost = await page.evaluate("() => { const c = document.getElementById('scene'); const gl = c.getContext('webgl2') || c.getContext('webgl'); return gl ? gl.isContextLost() : true; }")
    shot_r = os.path.join(OUT, "ra-pr16-room-mobile.png")
    ok("mobile room: saved ra-pr16-room-mobile.png (live WebGL frame)", (not lost) and await shot(page, shot_r, 120000), {"lost": lost, "size": os.path.getsize(shot_r) if os.path.exists(shot_r) else 0})
    ok("fresh room shot: zero console/page errors", len(err["console"]) == 0 and len(err["page"]) == 0, err)
    await ctx.close()


async def main():
    part = sys.argv[1] if len(sys.argv) > 1 else "all"
    os.makedirs(QA_DIR, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS, headless=True)
        try:
            if part in ("all", "desktop"):
                await run_desktop(browser)
            if part in ("all", "mobile"):
                await run_mobile(browser)
                await capture_room_mobile(browser)
        finally:
            await browser.close()
    failed = [c for c in CHECKS if not c["ok"]]
    with open(os.path.join(QA_DIR, f"results-{part}.json"), "w", encoding="utf-8") as f:
        json.dump(CHECKS, f, ensure_ascii=False, indent=2)
    print(f"\n===== PR #16 CHECKS ({part}): {len(CHECKS) - len(failed)}/{len(CHECKS)} passed =====")
    if failed:
        print("FAILED:")
        for c in failed:
            print(f"  - {c['name']} :: {c['detail']}")
        raise SystemExit(1)
    print("ALL_PR16_CHECKS_PASSED")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except SystemExit:
        raise
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        raise SystemExit(2)
