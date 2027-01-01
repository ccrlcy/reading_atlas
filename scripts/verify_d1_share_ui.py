#!/usr/bin/env python3
"""PR #12 verification — D1 cloud sync & shareable room links UI.

Single pass (static `dist/` + stateful Playwright `/api/**` mock that mirrors the
Worker responses exactly — no Cloudflare account required):

  * MY LIBRARY status pill: `로컬 저장` when /api/health → db:unconfigured
  * `공유` button on every space card:
      - unconfigured → honest toast "클라우드 DB 연결 후 공유 링크가 활성화됩니다"
        (no PUT/share request attempted)
      - db:d1 → PUT /api/spaces/:id (X-Owner-Token = reading_atlas_owner_v1 UUID)
        + POST /api/spaces/:id/share → clipboard `/?room=<slug>` + toast + 공유됨
  * Background sync: spaces + journal pushed once cloud is ready
  * `/?room=demo1234` → read-only 3D shared room visit:
      - banner title / `공유된 서재 (읽기 전용)` / `내 서재로 복제하기` / `피바디로 돌아가기`
      - no editing HUD, shared room NOT written to reading_atlas_spaces_v1
      - `피바디로 돌아가기` restores Peabody + clears ?room
      - `내 서재로 복제하기` creates a private local copy with all 8 placements
  * Unknown share slug → clean error banner (404) + back to Peabody
  * Offline → silent toast, zero network failures/console errors
  * Mobile 390×844 shared visit → banner fits, joystick visible, no overflow
  * Screenshots: /workspace/browser/ra-pr12-mylibrary-share.png
                 /workspace/browser/ra-pr12-shared-visit.png
"""
import asyncio
import functools
import http.server
import json
import os
import threading
import traceback
from urllib.parse import urlparse

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(REPO, "dist")
OUT = "/workspace/browser"
QA_DIR = "/workspace/work/reading-atlas-pr12-qa"
PORT = 4198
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
UNCONFIGURED_TOAST = "클라우드 DB 연결 후 공유 링크가 활성화됩니다"
SHARED_SLUG = "demo1234"
SHARED_TITLE = "달빛 아래 서재"
MISSING_SLUG = "ZZZZ9999"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=DIST))
threading.Thread(target=srv.serve_forever, daemon=True).start()

CHECKS = []


def ok(name, cond, detail=""):
    CHECKS.append({"name": name, "ok": bool(cond), "detail": str(detail)[:500]})
    print(("  ✓ " if cond else "  ✗ ") + name + ("" if cond else f" — {str(detail)[:300]}"), flush=True)


def step(label):
    print(f"[step] {label}", flush=True)


# --------------------------------------------------------------------------- #
# Seed data (pre-existing local space so MY LIBRARY shows a card immediately)
# --------------------------------------------------------------------------- #

SEED_SPACE_ID = "lib_seed01"
SEED_PLACEMENTS = [
    {"id": "sp1", "spaceId": SEED_SPACE_ID, "furnitureType": "rug", "positionX": 0, "positionY": 0, "positionZ": 0.25, "rotationY": 0, "scaleX": 1.15, "scaleY": 1.15, "scaleZ": 1.15},
    {"id": "sp2", "spaceId": SEED_SPACE_ID, "furnitureType": "bookshelf", "positionX": -3.25, "positionY": 0, "positionZ": -4.0, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
    {"id": "sp3", "spaceId": SEED_SPACE_ID, "furnitureType": "desk", "positionX": 0, "positionY": 0, "positionZ": -1.4, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
    {"id": "sp4", "spaceId": SEED_SPACE_ID, "furnitureType": "plant", "positionX": 3.55, "positionY": 0, "positionZ": 2.8, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
]
SEED_ENVELOPE = {
    "version": 1,
    "ownerId": "reader_seedqa",
    "spaces": {
        SEED_SPACE_ID: {
            "id": SEED_SPACE_ID,
            "ownerId": "reader_seedqa",
            "type": "standalone",
            "name": "새벽의 서재",
            "description": "조용히 고전을 읽고 문장을 수집하는 공간입니다.",
            "themeId": "classic-library",
            "visibility": "PRIVATE",
            "createdAt": "2026-12-30T09:00:00.000Z",
            "updatedAt": "2027-01-01T08:30:00.000Z",
        }
    },
    "layouts": {
        SEED_SPACE_ID: {
            "spaceId": SEED_SPACE_ID,
            "version": 2,
            "updatedAt": "2027-01-01T08:30:00.000Z",
            "placements": SEED_PLACEMENTS,
        }
    },
    "updatedAt": "2027-01-01T08:30:00.000Z",
}


def make_shared_room(slug=SHARED_SLUG):
    sid = "lib_demo01"
    created = "2026-12-30T10:00:00.000Z"
    updated = "2027-01-01T09:00:00.000Z"
    placements = [
        {"id": "dp1", "spaceId": sid, "furnitureType": "rug", "positionX": 0, "positionY": 0, "positionZ": 0.25, "rotationY": 0, "scaleX": 1.15, "scaleY": 1.15, "scaleZ": 1.15},
        {"id": "dp2", "spaceId": sid, "furnitureType": "bookshelf", "positionX": -3.25, "positionY": 0, "positionZ": -4.0, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
        {"id": "dp3", "spaceId": sid, "furnitureType": "bookshelf", "positionX": 3.25, "positionY": 0, "positionZ": -4.0, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
        {"id": "dp4", "spaceId": sid, "furnitureType": "desk", "positionX": 0, "positionY": 0, "positionZ": -1.4, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
        {"id": "dp5", "spaceId": sid, "furnitureType": "reading-chair", "positionX": 0, "positionY": 0, "positionZ": -0.35, "rotationY": 3.1416, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
        {"id": "dp6", "spaceId": sid, "furnitureType": "sofa", "positionX": -2.5, "positionY": 0, "positionZ": 1.75, "rotationY": 1.5708, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
        {"id": "dp7", "spaceId": sid, "furnitureType": "floor-lamp", "positionX": -3.5, "positionY": 0, "positionZ": 3.1, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
        {"id": "dp8", "spaceId": sid, "furnitureType": "plant", "positionX": 3.55, "positionY": 0, "positionZ": 2.8, "rotationY": 0, "scaleX": 1, "scaleY": 1, "scaleZ": 1},
    ]
    return {
        "id": sid,
        "slug": slug,
        "title": SHARED_TITLE,
        "themeId": "classic-library",
        "spaceType": "standalone",
        "visibility": "unlisted",
        "createdAt": created,
        "updatedAt": updated,
        "payload": {
            "space": {
                "id": sid,
                "type": "standalone",
                "name": SHARED_TITLE,
                "description": "밤에 조용히 고전을 읽는 공유 서재입니다.",
                "themeId": "classic-library",
                "visibility": "PRIVATE",
                "createdAt": created,
                "updatedAt": updated,
            },
            "layout": {"spaceId": sid, "version": 3, "placements": placements, "updatedAt": updated},
        },
    }


class ApiMock:
    """Stateful mock of the Worker /api routes (same JSON contract as worker/index.ts)."""

    def __init__(self):
        self.cloud = False
        self.spaces = {}  # id -> {space, layout, visibility, shareSlug, updatedAt}
        self.slugs = {"lib_seed01": "Sd7kQ2mx"}
        self.journal = None
        self.shared = {SHARED_SLUG: make_shared_room()}
        self.requests = []

    async def handle(self, route):
        req = route.request
        parsed = urlparse(req.url)
        path = parsed.path
        method = req.method
        body_raw = req.post_data
        token = req.headers.get("x-owner-token")
        entry = {"method": method, "path": path, "token": token, "body": body_raw}
        if path.startswith("/api/"):
            self.requests.append(entry)
        try:
            if path == "/api/health":
                db = "d1" if self.cloud else "unconfigured"
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "db": db}))

            if not self.cloud:
                return await route.fulfill(status=503, content_type="application/json", body=json.dumps({"ok": False, "reason": "db_unconfigured"}))

            if path == "/api/spaces" and method == "GET":
                rows = []
                for sid, rec in self.spaces.items():
                    rows.append({
                        "id": sid,
                        "title": rec["space"].get("name", "Untitled"),
                        "themeId": rec["space"].get("themeId", "classic-library"),
                        "spaceType": rec["space"].get("type", "standalone"),
                        "visibility": rec.get("visibility", "private"),
                        "shareSlug": rec.get("shareSlug"),
                        "payload": {"space": rec["space"], "layout": rec["layout"]},
                        "updatedAt": rec["space"].get("updatedAt"),
                        "createdAt": rec["space"].get("createdAt"),
                    })
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "spaces": rows}))

            if path.startswith("/api/spaces/") and path.endswith("/share") and method == "POST":
                sid = path.split("/")[3]
                if sid not in self.spaces:
                    return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                slug = self.slugs.setdefault(sid, "Sd7kQ2mx")
                self.spaces[sid]["shareSlug"] = slug
                self.spaces[sid]["visibility"] = "unlisted"
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "ok": True, "shareSlug": slug, "shareUrl": f"{ORIGIN}/?room={slug}"
                }))

            if path.startswith("/api/spaces/") and method == "PUT":
                sid = path.split("/")[3]
                body = json.loads(body_raw or "{}")
                existed = sid in self.spaces
                self.spaces[sid] = {
                    "space": body.get("space", {}),
                    "layout": body.get("layout", {}),
                    "visibility": body.get("space", {}).get("visibility", "PRIVATE").lower(),
                    "shareSlug": self.spaces.get(sid, {}).get("shareSlug"),
                    "updatedAt": body.get("space", {}).get("updatedAt"),
                }
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "ok": True, "id": sid, "created": not existed, "visibility": self.spaces[sid]["visibility"],
                    "shareSlug": self.spaces[sid]["shareSlug"], "updatedAt": self.spaces[sid]["updatedAt"],
                }))

            if path.startswith("/api/spaces/") and method == "DELETE":
                sid = path.split("/")[3]
                self.spaces.pop(sid, None)
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "deleted": sid}))

            if path == "/api/journal" and method == "PUT":
                body = json.loads(body_raw or "{}")
                self.journal = body.get("journal", body)
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "updatedAt": "2027-01-01T10:00:00.000Z"}))

            if path == "/api/journal" and method == "GET":
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "journal": self.journal, "updatedAt": None}))

            if path.startswith("/api/share/") and method == "GET":
                slug = path.split("/")[3]
                room = self.shared.get(slug)
                if not room:
                    return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "room": room}))

            return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
        except Exception as exc:  # pragma: no cover — surface mock errors loudly
            traceback.print_exc()
            return await route.fulfill(status=500, content_type="application/json", body=json.dumps({"ok": False, "reason": "mock_error", "detail": str(exc)}))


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


async def call(page, expr):
    return await page.evaluate(f"() => window.__readingAtlas.{expr}")


async def wait_ready(page):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=240000)


async def frames(page, n):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def wait_drawer_in(page, timeout=15000):
    await page.wait_for_function(
        """() => {
            const d = document.querySelector('#library-drawer');
            if (!d || !d.classList.contains('is-open') || d.getAttribute('aria-hidden') !== 'false') return false;
            const r = d.getBoundingClientRect();
            return r.right <= innerWidth + 1 && r.left >= innerWidth - r.width - 1;
        }""",
        timeout=timeout,
    )


def seed_script():
    return f"""
(() => {{
  try {{
    if (!localStorage.getItem('reading_atlas_spaces_v1')) {{
      localStorage.setItem('reading_atlas_spaces_v1', {json.dumps(json.dumps(SEED_ENVELOPE))});
    }}
  }} catch (e) {{}}
}})();
"""


LIB_STATE_JS = """() => {
  const drawer = document.querySelector('#library-drawer');
  const pill = drawer?.querySelector('[data-lib-cloud-pill]');
  const toast = drawer?.querySelector('[data-lib-toast]');
  const cards = Array.from(drawer?.querySelectorAll('.lib-card') || []);
  const dr = drawer ? drawer.getBoundingClientRect() : null;
  return {
    drawerOpen: !!drawer && drawer.classList.contains('is-open') && drawer.getAttribute('aria-hidden') === 'false',
    pillText: pill?.textContent.trim() || '',
    pillState: pill?.dataset.cloudState || '',
    pillClassCloud: !!pill && pill.classList.contains('is-cloud'),
    pillRect: pill ? (() => { const r = pill.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 }; })() : null,
    toastHidden: toast ? toast.hidden : null,
    toastText: toast?.textContent.trim() || '',
    cards: cards.map(c => {
      const r = c.getBoundingClientRect();
      const share = c.querySelector('[data-share-space]');
      const sr = share ? share.getBoundingClientRect() : null;
      return {
        id: c.dataset.spaceId,
        name: c.querySelector('.lib-card__name')?.textContent.trim() || '',
        imgOk: (() => { const i = c.querySelector('.lib-card__media img'); return !!i && i.complete && i.naturalWidth > 0; })(),
        buttons: Array.from(c.querySelectorAll('.lib-card__actions button')).map(b => b.textContent.trim()),
        shareLabel: share?.textContent.trim() || '',
        shareDisabled: share ? share.disabled : null,
        shareRect: sr ? { x: Math.round(sr.x), y: Math.round(sr.y), w: Math.round(sr.width), h: Math.round(sr.height), inView: sr.left >= dr.left - 1 && sr.right <= dr.right + 1 && sr.top >= 0 && sr.bottom <= innerHeight } : null,
        inDrawer: r.left >= dr.left - 0.5 && r.right <= dr.right + 0.5,
      };
    }),
    overflowX: drawer ? drawer.scrollWidth - drawer.clientWidth : -1,
    vw: innerWidth, vh: innerHeight,
  };
}"""

SHARED_VISIT_JS = """() => {
  const ra = window.__readingAtlas;
  const space = ra.personalLibrary.activeSpace();
  const ed = ra.personalLibrary.editorSnapshot();
  const banner = document.querySelector('#shared-room-banner');
  const br = banner ? banner.getBoundingClientRect() : null;
  const clone = document.querySelector('[data-shared-clone]');
  const exit = document.querySelector('[data-shared-exit]');
  let storage = null;
  try { storage = JSON.parse(localStorage.getItem('reading_atlas_spaces_v1') || 'null'); } catch (e) { storage = null; }
  return {
    mode: ra.sharedRoom.mode(),
    title: ra.sharedRoom.title(),
    bannerPresent: !!banner,
    kicker: document.querySelector('.shared-banner__kicker')?.textContent.trim() || '',
    bannerTitle: document.querySelector('[data-shared-title]')?.textContent.trim() || '',
    bannerSub: document.querySelector('[data-shared-sub]')?.textContent.trim() || '',
    cloneLabel: clone?.textContent.trim() || '',
    exitLabel: exit?.textContent.trim() || '',
    cloneVisible: !!clone && clone.getBoundingClientRect().width > 0 && clone.getBoundingClientRect().right <= innerWidth + 1,
    exitVisible: !!exit && exit.getBoundingClientRect().width > 0 && exit.getBoundingClientRect().right <= innerWidth + 1,
    hudPresent: !!document.querySelector('#personal-library-hud'),
    editTogglePresent: !!document.querySelector('[data-pl-edit-toggle]'),
    inSharedVisit: document.body.classList.contains('in-shared-visit'),
    inPersonal: document.body.classList.contains('in-personal-library'),
    bannerRect: br ? { x: Math.round(br.x), y: Math.round(br.y), w: Math.round(br.width), h: Math.round(br.height), inView: br.left >= 0 && br.right <= innerWidth && br.top >= 0 } : null,
    space: space ? { id: space.id, name: space.name, type: space.type, themeId: space.themeId, ownerId: space.ownerId } : null,
    editorPlacements: ed ? ed.placements.length : -1,
    editorSpaceId: ed ? ed.spaceId : '',
    editorDirty: ed ? ed.isDirty : null,
    pose: ra.personalLibrary.readerPose(),
    occ: ra.personalLibrary.wallOcclusion(),
    charSnapshot: ra.personalLibrary.characterSnapshot(),
    storageSpaceIds: storage && storage.spaces ? Object.keys(storage.spaces) : [],
    storageLayoutCount: storage && storage.layouts ? Object.keys(storage.layouts).length : 0,
    storedClone: storage && storage.spaces ? Object.values(storage.spaces).filter(s => s.name.includes('(복제)')).map(s => ({ id: s.id, name: s.name, type: s.type, themeId: s.themeId, visibility: s.visibility, ownerId: s.ownerId })) : [],
    storedLayouts: storage && storage.layouts ? Object.values(storage.layouts).map(l => ({ spaceId: l.spaceId, placements: (l.placements || []).length })) : [],
    url: location.href,
    docOverflowX: document.documentElement.scrollWidth - innerWidth,
    joystickHidden: document.querySelector('[data-shared-joystick]')?.hidden ?? null,
    joystickRect: (() => { const j = document.querySelector('[data-shared-joystick]'); if (!j) return null; const r = j.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })(),
  };
}"""


async def main():
    os.makedirs(QA_DIR, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)

    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS, headless=True)

        # ================================================================= #
        # DESKTOP 1280×720 — MY LIBRARY pill/share → shared visit → clone
        # ================================================================= #
        step("desktop_setup")
        err = {"console": [], "page": [], "failed": [], "bad": []}
        mock = ApiMock()
        ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
        await ctx.add_init_script(seed_script())
        await ctx.route("**/api/**", mock.handle)
        page = await ctx.new_page()
        cur = attach_errors(page, err)

        cur["step"] = "desktop_load"
        await page.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(page)
        await page.evaluate("() => document.fonts.ready")
        await frames(page, 4)
        await call(page, "pause()")

        cur["step"] = "library_local"
        await page.click("#btn-library")
        await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
        await wait_drawer_in(page)
        await page.wait_for_timeout(350)
        lib_local = await page.evaluate(LIB_STATE_JS)
        ok("MY LIBRARY opens with seeded space card", lib_local["drawerOpen"] and len(lib_local["cards"]) == 1, lib_local)
        ok("status pill shows '로컬 저장' when /api/health → db:unconfigured", lib_local["pillText"] == "로컬 저장" and lib_local["pillState"] == "local" and not lib_local["pillClassCloud"], lib_local["pillText"])
        ok("pill sits in the header (visible in viewport)", lib_local["pillRect"] and lib_local["pillRect"]["inView"] and lib_local["pillRect"]["w"] > 30, lib_local["pillRect"])
        card = lib_local["cards"][0]
        ok("space card has new '공유' button in actions", card["buttons"] == ["입장", "편집", "공유", "삭제"] and card["shareLabel"] == "공유" and not card["shareDisabled"], card["buttons"])
        ok("card share button is visible inside the drawer", card["shareRect"] and card["shareRect"]["inView"] and card["shareRect"]["w"] > 24, card["shareRect"])
        ok("no overflow in MY LIBRARY drawer", lib_local["overflowX"] <= 0, lib_local["overflowX"])

        reqs_before = len(mock.requests)
        cur["step"] = "share_unconfigured"
        await page.click("#library-drawer [data-share-space]")
        await page.wait_for_function(
            """() => { const t = document.querySelector('#library-drawer [data-lib-toast]'); return t && !t.hidden; }""",
            timeout=8000,
        )
        await page.wait_for_timeout(150)
        toast_unconf = await page.evaluate("() => ({ text: document.querySelector('#library-drawer [data-lib-toast]')?.textContent.trim() || '', connected: document.querySelector('#library-drawer [data-share-space]')?.textContent.trim() || '', disabled: document.querySelector('#library-drawer [data-share-space]')?.disabled })")
        ok(f"unconfigured share → honest toast '{UNCONFIGURED_TOAST}'", toast_unconf["text"] == UNCONFIGURED_TOAST, toast_unconf)
        ok("share button re-enabled after unconfigured attempt", toast_unconf["connected"] == "공유" and toast_unconf["disabled"] is False, toast_unconf)
        new_reqs = [r for r in mock.requests[reqs_before:] if r["path"] != "/api/health"]
        ok("unconfigured share did NOT hit PUT/POST /api/spaces", len(new_reqs) == 0, new_reqs)

        # ---- flip the mock to D1 provisioned ----
        cur["step"] = "cloud_enable"
        mock.cloud = True
        health = await call(page, "cloud.refresh()")
        await page.wait_for_function(
            """() => document.querySelector('#library-drawer [data-lib-cloud-pill]')?.textContent.trim() === '클라우드 동기화됨'""",
            timeout=8000,
        )
        await page.wait_for_timeout(1100)  # let background space+journal sync finish
        lib_cloud = await page.evaluate(LIB_STATE_JS)
        ok("checkCloudHealth refresh → { ok:true, db:'d1' }", health == {"ok": True, "db": "d1"}, health)
        ok("status pill switches to '클라우드 동기화됨'", lib_cloud["pillText"] == "클라우드 동기화됨" and lib_cloud["pillState"] == "cloud" and lib_cloud["pillClassCloud"], lib_cloud["pillText"])
        put_sync = [r for r in mock.requests if r["method"] == "PUT" and r["path"] == f"/api/spaces/{SEED_SPACE_ID}"]
        j_sync = [r for r in mock.requests if r["method"] == "PUT" and r["path"] == "/api/journal"]
        ok("background sync pushed spaces + journal once cloud ready", len(put_sync) >= 1 and len(j_sync) >= 1, {"spaces": len(put_sync), "journal": len(j_sync)})

        # owner token persisted in localStorage and sent as X-Owner-Token
        owner_token = await page.evaluate("() => localStorage.getItem('reading_atlas_owner_v1')")
        ok("anonymous owner token persisted in reading_atlas_owner_v1 (UUID-like, ≥16 chars)", isinstance(owner_token, str) and len(owner_token) >= 16 and "-" in owner_token, owner_token)
        ok("X-Owner-Token header equals persisted anonymous token", bool(put_sync) and put_sync[-1]["token"] == owner_token, put_sync[-1]["token"] if put_sync else None)
        if put_sync:
            body = json.loads(put_sync[-1]["body"])
            ok("sync PUT body carries space meta + 4 furniture placements (no ownerId)", body["space"]["id"] == SEED_SPACE_ID and len(body["layout"]["placements"]) == 4 and "ownerId" not in body["space"], list(body["space"].keys()))

        # ---- share with D1 active ----
        cur["step"] = "share_cloud"
        reqs_before = len(mock.requests)
        await page.click("#library-drawer [data-share-space]")
        await page.wait_for_function(
            """() => { const t = document.querySelector('#library-drawer [data-lib-toast]'); return t && !t.hidden && t.textContent.includes('공유 링크'); }""",
            timeout=10000,
        )
        await page.wait_for_timeout(200)
        share_state = await page.evaluate(
            """async () => {
                const t = document.querySelector('#library-drawer [data-lib-toast]');
                let clip = null;
                try { clip = await navigator.clipboard.readText(); } catch (e) { clip = 'ERR:' + e.message; }
                const btn = document.querySelector('#library-drawer [data-share-space]');
                return { toast: t?.textContent.trim() || '', clip, btn: btn?.textContent.trim() || '', sharedClass: btn?.classList.contains('is-shared') || false };
            }"""
        )
        expected_url = f"{ORIGIN}/?room=Sd7kQ2mx"
        share_reqs = [(r["method"], r["path"]) for r in mock.requests[reqs_before:]]
        ok("share click → PUT /api/spaces/:id then POST /api/spaces/:id/share", share_reqs == [("PUT", f"/api/spaces/{SEED_SPACE_ID}"), ("POST", f"/api/spaces/{SEED_SPACE_ID}/share")], share_reqs)
        ok("toast confirms copied share link with /?room=<slug>", expected_url in share_state["toast"] and share_state["toast"].startswith("공유 링크"), share_state["toast"])
        ok("clipboard holds the share URL (/?room=<slug>)", share_state["clip"] == expected_url, share_state["clip"])
        ok("share button shows '공유됨' state after success", share_state["btn"] == "공유됨" and share_state["sharedClass"], share_state["btn"])

        # screenshot: MY LIBRARY list with 공유 button + cloud pill + toast
        cur["step"] = "shot_mylibrary"
        shot_lib = os.path.join(OUT, "ra-pr12-mylibrary-share.png")
        await page.screenshot(path=shot_lib, type="png", timeout=30000)
        ok("saved MY LIBRARY screenshot", os.path.exists(shot_lib) and os.path.getsize(shot_lib) > 5000, shot_lib)

        # ================================================================= #
        # SHARED VISIT  /?room=demo1234
        # ================================================================= #
        cur["step"] = "shared_visit_load"
        await page.goto(f"{URL}?room={SHARED_SLUG}", wait_until="load", timeout=120000)
        await wait_ready(page)
        await page.wait_for_function("() => window.__readingAtlas.sharedRoom.mode() === 'visit'", timeout=30000)
        await frames(page, 26)
        await page.wait_for_timeout(300)
        visit = await page.evaluate(SHARED_VISIT_JS)
        ok("?room=demo1234 enters read-only visit mode", visit["mode"] == "visit" and visit["inSharedVisit"] and visit["inPersonal"], visit["mode"])
        ok("banner shows shared room title", visit["bannerPresent"] and visit["bannerTitle"] == SHARED_TITLE and visit["title"] == SHARED_TITLE, visit["bannerTitle"])
        ok("banner kicker/sub mark it as 공유된 서재 (읽기 전용)", "SHARED READING ROOM" in visit["kicker"] and "공유된 서재 (읽기 전용)" in visit["bannerSub"], visit["bannerSub"])
        ok("banner offers 내 서재로 복제하기 + 피바디로 돌아가기", visit["cloneLabel"] == "내 서재로 복제하기" and visit["exitLabel"] == "피바디로 돌아가기" and visit["cloneVisible"] and visit["exitVisible"], [visit["cloneLabel"], visit["exitLabel"]])
        ok("banner fits inside viewport", visit["bannerRect"] and visit["bannerRect"]["inView"] and visit["bannerRect"]["w"] >= 1200, visit["bannerRect"])
        ok("read-only: no editing HUD / edit toggle mounted", (not visit["hudPresent"]) and (not visit["editTogglePresent"]), {"hud": visit["hudPresent"], "edit": visit["editTogglePresent"]})
        ok("shared 3D room rendered with all 8 placements under synthetic id shared_demo1234", visit["space"] and visit["space"]["id"] == "shared_demo1234" and visit["space"]["name"] == SHARED_TITLE and visit["space"]["ownerId"] == "shared_demo1234" and visit["editorPlacements"] == 8 and visit["editorSpaceId"] == "shared_demo1234", visit["space"])
        ok("character + wall occlusion active in shared room (scene alive)", visit["pose"] is not None and visit["occ"] is not None and visit["charSnapshot"] is not None, {"pose": bool(visit["pose"]), "occ": bool(visit["occ"])})
        ok("shared room is NOT written into local reading_atlas_spaces_v1", "shared_demo1234" not in visit["storageSpaceIds"] and SEED_SPACE_ID in visit["storageSpaceIds"], visit["storageSpaceIds"])

        cur["step"] = "shot_shared_visit"
        shot_visit = os.path.join(OUT, "ra-pr12-shared-visit.png")
        await page.screenshot(path=shot_visit, type="png", timeout=30000)
        ok("saved shared visit screenshot", os.path.exists(shot_visit) and os.path.getsize(shot_visit) > 5000, shot_visit)

        # ---- 피바디로 돌아가기 ----
        cur["step"] = "shared_exit"
        await page.click("[data-shared-exit]")
        await page.wait_for_function("() => window.__readingAtlas.sharedRoom.mode() === null", timeout=8000)
        await page.wait_for_timeout(200)
        exit_state = await page.evaluate(
            """() => ({
                active: window.__readingAtlas.sharedRoom.active(),
                activeSpace: window.__readingAtlas.personalLibrary.activeSpace(),
                banner: !!document.querySelector('#shared-room-banner'),
                url: location.href,
                inPersonal: document.body.classList.contains('in-personal-library'),
                inSharedVisit: document.body.classList.contains('in-shared-visit')
            })"""
        )
        ok("피바디로 돌아가기 removes banner, exits room, clears ?room from URL", exit_state["active"] is False and exit_state["activeSpace"] is None and not exit_state["banner"] and "room=" not in exit_state["url"] and not exit_state["inPersonal"] and not exit_state["inSharedVisit"], exit_state)

        # ---- reopen shared link → 내 서재로 복제하기 ----
        cur["step"] = "shared_clone_load"
        await page.goto(f"{URL}?room={SHARED_SLUG}", wait_until="load", timeout=120000)
        await wait_ready(page)
        await page.wait_for_function("() => window.__readingAtlas.sharedRoom.mode() === 'visit'", timeout=30000)
        await frames(page, 8)
        cur["step"] = "shared_clone"
        await page.click("[data-shared-clone]")
        await page.wait_for_function(
            "() => window.__readingAtlas.sharedRoom.mode() === null && !!document.querySelector('#personal-library-hud')",
            timeout=15000,
        )
        # Read the confirmation toast immediately (it auto-hides after ~3.2 s; slow
        # software-rendered frames can take longer than that under headless SwiftShader).
        clone_toast = await page.evaluate(
            """() => { const t = document.querySelector('#personal-library-hud [data-pl-toast]'); return { hidden: t ? t.hidden : null, text: t?.textContent.trim() || '' }; }"""
        )
        await frames(page, 10)
        await page.wait_for_timeout(250)
        clone_state = await page.evaluate(
            """() => {
                const ra = window.__readingAtlas;
                ra.pause();
                const space = ra.personalLibrary.activeSpace();
                const ed = ra.personalLibrary.editorSnapshot();
                let storage = null;
                try { storage = JSON.parse(localStorage.getItem('reading_atlas_spaces_v1') || 'null'); } catch (e) {}
                const toast = document.querySelector('#personal-library-hud [data-pl-toast]');
                return {
                    activeSpace: space ? { id: space.id, name: space.name, type: space.type, themeId: space.themeId, visibility: space.visibility } : null,
                    placements: ed ? ed.placements.length : -1,
                    editorSpaceId: ed ? ed.spaceId : '',
                    storedSpaces: storage ? Object.values(storage.spaces).map(s => ({ id: s.id, name: s.name, type: s.type, themeId: s.themeId, visibility: s.visibility })) : [],
                    storedLayouts: storage ? Object.values(storage.layouts).map(l => ({ spaceId: l.spaceId, placements: (l.placements || []).length })) : [],
                    toastHidden: toast ? toast.hidden : null,
                    toastText: toast?.textContent.trim() || '',
                    url: location.href,
                    hudTitle: document.querySelector('[data-pl-title]')?.textContent.trim() || '',
                    inSharedVisit: document.body.classList.contains('in-shared-visit'),
                    banner: !!document.querySelector('#shared-room-banner')
                };
            }"""
        )
        cloned = clone_state["activeSpace"]
        ok("내 서재로 복제하기 creates a new private local copy and enters it", cloned and cloned["id"] != "shared_demo1234" and cloned["name"] == f"{SHARED_TITLE} (복제)" and cloned["visibility"] == "PRIVATE" and clone_state["editorSpaceId"] == cloned["id"] and clone_state["hudTitle"] == f"{SHARED_TITLE} (복제)", cloned)
        ok("clone preserves theme/type and all 8 placements", cloned and cloned["themeId"] == "classic-library" and cloned["type"] == "standalone" and clone_state["placements"] == 8, clone_state["placements"])
        ok("clone saved to reading_atlas_spaces_v1 with layout (8 placements)", any(s["name"] == f"{SHARED_TITLE} (복제)" for s in clone_state["storedSpaces"]) and any(l["spaceId"] == (cloned["id"] if cloned else "") and l["placements"] == 8 for l in clone_state["storedLayouts"]), clone_state["storedLayouts"])
        ok("clone leaves visit mode, clears ?room, shows edit HUD + confirmation toast", (not clone_state["inSharedVisit"]) and (not clone_state["banner"]) and "room=" not in clone_state["url"] and clone_toast["text"] == "공유된 서재를 내 서재로 복제했습니다." and clone_toast["hidden"] is False, {"toast": clone_toast, "inSharedVisit": clone_state["inSharedVisit"], "banner": clone_state["banner"], "url": clone_state["url"]})

        # ================================================================= #
        # ERROR BANNER — unknown slug (404)
        # ================================================================= #
        cur["step"] = "shared_error_load"
        await page.goto(f"{URL}?room={MISSING_SLUG}", wait_until="load", timeout=120000)
        await wait_ready(page)
        await page.wait_for_function("() => window.__readingAtlas.sharedRoom.mode() === 'error'", timeout=30000)
        await page.wait_for_timeout(250)
        err_state = await page.evaluate(
            """() => ({
                banner: !!document.querySelector('#shared-room-banner'),
                errorClass: !!document.querySelector('.shared-banner--error'),
                title: document.querySelector('#shared-room-banner .shared-banner__title')?.textContent.trim() || '',
                sub: document.querySelector('#shared-room-banner [data-shared-sub]')?.textContent.trim() || '',
                exit: document.querySelector('[data-shared-exit]')?.textContent.trim() || '',
                inPersonal: document.body.classList.contains('in-personal-library')
            })"""
        )
        ok("unknown slug → clean error banner (not entering a room)", err_state["banner"] and err_state["errorClass"] and err_state["title"] == "공유된 서재를 열 수 없습니다" and err_state["sub"] == "삭제되었거나 존재하지 않는 공유 서재입니다." and err_state["exit"] == "피바디로 돌아가기" and not err_state["inPersonal"], err_state)
        cur["step"] = "shared_error_exit"
        await page.click("[data-shared-exit]")
        await page.wait_for_function("() => window.__readingAtlas.sharedRoom.active() === false", timeout=8000)
        await page.wait_for_timeout(150)
        err_exit = await page.evaluate("() => ({ banner: !!document.querySelector('#shared-room-banner'), url: location.href, active: window.__readingAtlas.sharedRoom.active() })")
        ok("error banner exit → banner removed, ?room cleared", (not err_exit["banner"]) and err_exit["active"] is False and "room=" not in err_exit["url"], err_exit)

        # ---- console / network error audit (desktop context) ----
        # Only the deliberate unknown-slug lookup answered 404 (expected resource log).
        console_other = [e for e in err["console"] if not (f"[shared_error_load]" in e and "404" in e)]
        bad_other = [e for e in err["bad"] if not (f"[shared_error_load]" in e and " 404 " in e)]
        ok("desktop: zero unexpected console errors", len(console_other) == 0, console_other)
        ok("desktop: zero page errors", len(err["page"]) == 0, err["page"])
        ok("desktop: zero failed requests", len(err["failed"]) == 0, err["failed"])
        ok("desktop: zero unexpected >=400 responses", len(bad_other) == 0, bad_other)
        await ctx.close()

        # ================================================================= #
        # OFFLINE / UNCONFIGURED FALLBACK (fresh context, zero errors)
        # ================================================================= #
        step("offline_context")
        err_d = {"console": [], "page": [], "failed": [], "bad": []}
        mock_d = ApiMock()
        mock_d.cloud = False
        ctx_d = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        await ctx_d.add_init_script(seed_script())
        await ctx_d.route("**/api/**", mock_d.handle)
        page_d = await ctx_d.new_page()
        cur_d = attach_errors(page_d, err_d)
        cur_d["step"] = "offline_load"
        await page_d.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(page_d)
        await frames(page_d, 3)
        await call(page_d, "pause()")
        cur_d["step"] = "offline_library"
        await page_d.click("#btn-library")
        await page_d.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
        await wait_drawer_in(page_d)
        await page_d.wait_for_timeout(300)
        lib_d = await page_d.evaluate(LIB_STATE_JS)
        ok("unconfigured worker: pill is 로컬 저장, 공유 button present", lib_d["pillText"] == "로컬 저장" and lib_d["cards"][0]["shareLabel"] == "공유", lib_d["pillText"])

        cur_d["step"] = "offline_share"
        await page_d.click("#library-drawer [data-share-space]")
        await page_d.wait_for_function("() => { const t = document.querySelector('#library-drawer [data-lib-toast]'); return t && !t.hidden; }", timeout=8000)
        toast_d1 = await page_d.evaluate("() => document.querySelector('#library-drawer [data-lib-toast]')?.textContent.trim() || ''")
        ok("unconfigured share → honest toast", toast_d1 == UNCONFIGURED_TOAST, toast_d1)

        # turn the network off, then share again
        await page_d.wait_for_timeout(3500)  # let the previous toast clear
        cur_d["step"] = "offline_true"
        await ctx_d.set_offline(True)
        await page_d.click("#library-drawer [data-share-space]")
        await page_d.wait_for_function("() => { const t = document.querySelector('#library-drawer [data-lib-toast]'); return t && !t.hidden; }", timeout=8000)
        toast_d2 = await page_d.evaluate("() => document.querySelector('#library-drawer [data-lib-toast]')?.textContent.trim() || ''")
        ok("offline share → gentle offline toast, stays on local storage", "오프라인" in toast_d2 and "로컬 저장" in toast_d2, toast_d2)
        health_d = await call(page_d, "cloud.refresh()")
        ok("offline health check → { ok:false, db:'unconfigured' } without a network attempt", health_d == {"ok": False, "db": "unconfigured"}, health_d)
        ok("offline/unconfigured: zero console errors", len(err_d["console"]) == 0, err_d["console"])
        ok("offline/unconfigured: zero page errors", len(err_d["page"]) == 0, err_d["page"])
        ok("offline/unconfigured: zero failed requests", len(err_d["failed"]) == 0, err_d["failed"])
        ok("offline/unconfigured: zero >=400 responses", len(err_d["bad"]) == 0, err_d["bad"])
        await ctx_d.close()

        # ================================================================= #
        # MOBILE 390×844 — shared visit banner + joystick
        # ================================================================= #
        step("mobile_context")
        err_m = {"console": [], "page": [], "failed": [], "bad": []}
        mock_m = ApiMock()
        mock_m.cloud = True
        ctx_m = await browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=MOBILE_UA
        )
        await ctx_m.route("**/api/**", mock_m.handle)
        page_m = await ctx_m.new_page()
        cur_m = attach_errors(page_m, err_m)
        cur_m["step"] = "mobile_visit"
        await page_m.goto(f"{URL}?room={SHARED_SLUG}", wait_until="load", timeout=120000)
        await wait_ready(page_m)
        await page_m.wait_for_function("() => window.__readingAtlas.sharedRoom.mode() === 'visit'", timeout=30000)
        await frames(page_m, 16)
        await page_m.wait_for_timeout(300)
        mob = await page_m.evaluate(SHARED_VISIT_JS)
        ok("mobile: shared visit banner title/sub/buttons present", mob["mode"] == "visit" and mob["bannerTitle"] == SHARED_TITLE and "공유된 서재 (읽기 전용)" in mob["bannerSub"] and mob["cloneLabel"] == "내 서재로 복제하기" and mob["exitLabel"] == "피바디로 돌아가기", mob["bannerTitle"])
        ok("mobile: banner + both buttons fit inside 390px viewport (no overflow)", mob["bannerRect"] and mob["bannerRect"]["inView"] and mob["docOverflowX"] <= 0 and mob["cloneVisible"] and mob["exitVisible"], {"rect": mob["bannerRect"], "overflow": mob["docOverflowX"]})
        ok("mobile: touch joystick visible in shared visit (read-only walking)", mob["joystickHidden"] is False and mob["joystickRect"] and mob["joystickRect"]["w"] > 0, mob["joystickRect"])
        ok("mobile: no editing HUD mounted", not mob["hudPresent"], mob["hudPresent"])
        cur_m["step"] = "shot_mobile"
        shot_mob = os.path.join(QA_DIR, "ra-pr12-shared-visit-mobile.png")
        await page_m.screenshot(path=shot_mob, type="png", timeout=30000)
        ok("saved mobile shared visit screenshot (QA)", os.path.exists(shot_mob) and os.path.getsize(shot_mob) > 5000, shot_mob)
        ok("mobile: zero console/page/failed/>=400 errors", len(err_m["console"]) == 0 and len(err_m["page"]) == 0 and len(err_m["failed"]) == 0 and len(err_m["bad"]) == 0, err_m)
        await ctx_m.close()

        await browser.close()

    failed = [c for c in CHECKS if not c["ok"]]
    print(f"\n===== PR #12 UI CHECKS: {len(CHECKS) - len(failed)}/{len(CHECKS)} passed =====")
    if failed:
        print("FAILED:")
        for c in failed:
            print(f"  - {c['name']} :: {c['detail']}")
        raise SystemExit(1)
    print("ALL_PR12_CHECKS_PASSED")


if __name__ == "__main__":
    asyncio.run(main())
