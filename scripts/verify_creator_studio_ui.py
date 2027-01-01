#!/usr/bin/env python3
"""PR #13 verification — CREATOR STUDIO UI (Playwright single pass).

Static `dist/` + stateful Playwright `/api/**` mock mirroring the Worker contract.

Desktop 1280×720 (mock D1 active):
  * top-nav STUDIO button present & crisp (no overlap / clipping)
  * MY STUDY → collected quote card carries `글로 발전시키기 →`
  * click → CREATOR STUDIO editor pre-filled: kind margin_note, title, starter body,
    structured source card (quote text + book/author)
  * 저장 → v1 (POST /api/creations, token = reading_atlas_owner_v1 UUID)
  * edit title + body → 저장 → v2 (PUT /api/creations/:id, version bump)
  * 버전 기록 → shows v2 & v1 (newest first)
  * ← 목록으로 → creation card (kind badge, title, excerpt, v2, 출처 1, 편집/삭제)
  * kind filter chips, + 새 글 쓰기 (essay + 출처 추가 picker + v1), 삭제 (DELETE)
  * journal key untouched · creations persist in reading_atlas_creations_v1
  * screenshots: /workspace/browser/ra-pr13-studio-editor.png, ra-pr13-studio-list.png
  * 0 console/page/network errors

Mobile 390×844 (mock D1 unconfigured → 로컬 저장):
  * nav column fits inside 390×844, no button overlaps, no horizontal overflow
  * STUDIO drawer opens with seeded creation cards + `로컬 저장` pill
  * editor view fits, 버전 기록 shows v2 & v1
  * screenshot: /workspace/browser/ra-pr13-studio-mobile.png
  * 0 console/page/network errors
"""
import asyncio
import functools
import http.server
import json
import os
import threading
import traceback
from urllib.parse import parse_qs, urlparse

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(REPO, "dist")
OUT = "/workspace/browser"
QA_DIR = "/workspace/work/reading-atlas-pr13-qa"
PORT = 4193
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
QUOTE_ID = "aurelius-iv-7"
KINDS = ["quote", "margin_note", "impression", "review", "essay", "recommendation"]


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
# Seed data                                                                   #
# --------------------------------------------------------------------------- #

SEED_JOURNAL = {
    "version": 1,
    "quotes": {
        QUOTE_ID: {
            "savedAt": "2026-12-31T10:00:00.000Z",
            "note": "판단을 내려놓는 연습.",
            "noteAt": "2026-12-31T10:02:00.000Z",
        }
    },
    "contemplationSeconds": 300,
    "atlas": {"visited": ["peabody"], "saved": []},
    "readBookIds": [QUOTE_ID],
    "updatedAt": "2026-12-31T10:05:00.000Z",
}


def make_seed_creations():
    return {
        "version": 1,
        "creations": [
            {
                "id": "cr_seed0001",
                "kind": "review",
                "title": "명상록 서평 — 흔들리는 아침을 위한 책",
                "body": "아우렐리우스는 황제의 자리에서도 매일 아침 자신을 기록했다. 이 책은 그 기록의 힘을 보여 준다.",
                "status": "saved",
                "currentVersion": 2,
                "createdAt": "2026-12-30T09:00:00.000Z",
                "updatedAt": "2027-01-01T08:10:00.000Z",
                "sources": [
                    {
                        "id": "src_seed0001",
                        "bookId": QUOTE_ID,
                        "quoteId": QUOTE_ID,
                        "authorName": "마르쿠스 아우렐리우스 · Marcus Aurelius",
                        "bookTitle": "명상록 (Meditations)",
                        "excerpt": "네 의견을 걷어내라. 그러면 “나는 상처받았다”는 불평도 함께 걷힌다.",
                        "createdAt": "2026-12-30T09:00:00.000Z",
                    }
                ],
                "versions": [
                    {"id": "v_seed0002", "versionNumber": 2, "title": "명상록 서평 — 흔들리는 아침을 위한 책", "body": "아우렐리우스는 황제의 자리에서도 매일 아침 자신을 기록했다. 이 책은 그 기록의 힘을 보여 준다.", "createdAt": "2027-01-01T08:10:00.000Z"},
                    {"id": "v_seed0001", "versionNumber": 1, "title": "명상록 서평", "body": "아우렐리우스의 기록.", "createdAt": "2026-12-30T09:00:00.000Z"},
                ],
                "cloudVersion": 0,
                "cloudSyncedAt": None,
            },
            {
                "id": "cr_seed0002",
                "kind": "essay",
                "title": "천천히 읽는 법에 대하여",
                "body": "빠르게 지나가는 문장 뒤에 남는 것은 생각이 아니라 여운이다. 오늘은 한 문단을 세 번 읽었다.",
                "status": "saved",
                "currentVersion": 1,
                "createdAt": "2026-12-31T13:00:00.000Z",
                "updatedAt": "2026-12-31T13:00:00.000Z",
                "sources": [],
                "versions": [
                    {"id": "v_seed0003", "versionNumber": 1, "title": "천천히 읽는 법에 대하여", "body": "빠르게 지나가는 문장 뒤에 남는 것은 생각이 아니라 여운이다. 오늘은 한 문단을 세 번 읽었다.", "createdAt": "2026-12-31T13:00:00.000Z"}
                ],
                "cloudVersion": 0,
                "cloudSyncedAt": None,
            },
        ],
        "updatedAt": "2027-01-01T08:10:00.000Z",
    }


class ApiMock:
    """Stateful mock of the Worker /api routes (same JSON contract as worker/index.ts)."""

    def __init__(self, cloud=False):
        self.cloud = cloud
        self.journal = None
        self.spaces = {}
        self.creations = {}  # id -> {owner, kind, title, body, status, currentVersion, createdAt, updatedAt, sources[], versions[]}
        self.requests = []
        self._seq = 0

    def _next_id(self, prefix):
        self._seq += 1
        return f"{prefix}{self._seq:06x}"

    def _summary(self, c):
        body = c["body"]
        return {
            "id": c["id"],
            "kind": c["kind"],
            "title": c["title"],
            "excerpt": body if len(body) <= 180 else body[:180] + "…",
            "status": c["status"],
            "currentVersion": c["currentVersion"],
            "sourceCount": len(c["sources"]),
            "createdAt": c["createdAt"],
            "updatedAt": c["updatedAt"],
        }

    def _detail(self, c):
        return {
            "id": c["id"],
            "kind": c["kind"],
            "title": c["title"],
            "body": c["body"],
            "status": c["status"],
            "currentVersion": c["currentVersion"],
            "createdAt": c["createdAt"],
            "updatedAt": c["updatedAt"],
            "sources": c["sources"],
        }

    async def handle(self, route):
        req = route.request
        parsed = urlparse(req.url)
        path = parsed.path
        query = parse_qs(parsed.query)
        method = req.method
        body_raw = req.post_data
        token = req.headers.get("x-owner-token")
        if path.startswith("/api/"):
            self.requests.append({"method": method, "path": path, "token": token, "body": body_raw, "query": query})
        try:
            if path == "/api/health":
                db = "d1" if self.cloud else "unconfigured"
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "db": db}))

            if not self.cloud:
                return await route.fulfill(status=503, content_type="application/json", body=json.dumps({"ok": False, "reason": "db_unconfigured"}))

            # ---- journal / spaces (existing PR #12 routes) ----
            if path == "/api/journal" and method == "PUT":
                body = json.loads(body_raw or "{}")
                self.journal = body.get("journal", body)
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "updatedAt": "2027-01-01T12:00:00.000Z"}))
            if path == "/api/journal" and method == "GET":
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "journal": self.journal, "updatedAt": None}))
            if path == "/api/spaces" and method == "GET":
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "spaces": []}))
            if path.startswith("/api/spaces/") and method == "PUT":
                sid = path.split("/")[3]
                body = json.loads(body_raw or "{}")
                self.spaces[sid] = body
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "id": sid, "created": True, "visibility": "private", "shareSlug": None, "updatedAt": "2027-01-01T12:00:00.000Z"}))

            # ---- creations (PR #13) ----
            if path == "/api/creations" and method == "GET":
                kind = (query.get("kind") or [None])[0]
                if kind is not None and kind not in KINDS:
                    return await route.fulfill(status=400, content_type="application/json", body=json.dumps({"ok": False, "reason": "invalid_kind"}))
                rows = [c for c in self.creations.values() if kind is None or c["kind"] == kind]
                rows.sort(key=lambda c: c["updatedAt"], reverse=True)
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "creations": [self._summary(c) for c in rows]}))

            if path == "/api/creations" and method == "POST":
                body = json.loads(body_raw or "{}")
                cid = body.get("id") or self._next_id("cr_")
                if cid in self.creations:
                    return await route.fulfill(status=409, content_type="application/json", body=json.dumps({"ok": False, "reason": "creation_exists"}))
                kind = body.get("kind")
                if kind not in KINDS:
                    return await route.fulfill(status=400, content_type="application/json", body=json.dumps({"ok": False, "reason": "invalid_kind"}))
                now = body.get("updatedAt") or "2027-01-01T12:00:00.000Z"
                created = body.get("createdAt") or now
                sources = []
                for i, s in enumerate(body.get("sources") or []):
                    sources.append({
                        "id": s.get("id") or self._next_id("src_"),
                        "bookId": s.get("bookId"),
                        "quoteId": s.get("quoteId"),
                        "authorName": s.get("authorName"),
                        "bookTitle": s.get("bookTitle"),
                        "excerpt": s.get("excerpt"),
                        "createdAt": s.get("createdAt") or now,
                    })
                rec = {
                    "id": cid,
                    "owner": token,
                    "kind": kind,
                    "title": body.get("title", ""),
                    "body": body.get("body", ""),
                    "status": body.get("status", "draft"),
                    "currentVersion": 1,
                    "createdAt": created,
                    "updatedAt": now,
                    "sources": sources,
                    "versions": [{"id": self._next_id("v_"), "versionNumber": 1, "title": body.get("title", ""), "body": body.get("body", ""), "createdAt": created}],
                }
                self.creations[cid] = rec
                return await route.fulfill(status=201, content_type="application/json", body=json.dumps({"ok": True, "creation": self._detail(rec)}))

            if path.startswith("/api/creations/"):
                parts = path.split("/")
                cid = parts[3]
                rec = self.creations.get(cid)
                if rec is None:
                    return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                if rec["owner"] != token:
                    return await route.fulfill(status=403, content_type="application/json", body=json.dumps({"ok": False, "reason": "forbidden"}))
                if len(parts) == 5 and parts[4] == "versions" and method == "GET":
                    vers = sorted(rec["versions"], key=lambda v: v["versionNumber"], reverse=True)
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "versions": vers}))
                if len(parts) == 4 and method == "GET":
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "creation": self._detail(rec)}))
                if len(parts) == 4 and method == "PUT":
                    body = json.loads(body_raw or "{}")
                    if "kind" in body and body["kind"] not in KINDS:
                        return await route.fulfill(status=400, content_type="application/json", body=json.dumps({"ok": False, "reason": "invalid_kind"}))
                    changed = False
                    for field in ("kind", "title", "body", "status"):
                        if field in body and body[field] != rec[field]:
                            rec[field] = body[field]
                            if field in ("title", "body"):
                                changed = True
                    now = "2027-01-01T12:30:00.000Z"
                    if changed:
                        rec["currentVersion"] += 1
                        rec["versions"].append({"id": self._next_id("v_"), "versionNumber": rec["currentVersion"], "title": rec["title"], "body": rec["body"], "createdAt": now})
                    rec["updatedAt"] = now
                    if "sources" in body and body["sources"] is not None:
                        rec["sources"] = [
                            {
                                "id": s.get("id") or self._next_id("src_"),
                                "bookId": s.get("bookId"),
                                "quoteId": s.get("quoteId"),
                                "authorName": s.get("authorName"),
                                "bookTitle": s.get("bookTitle"),
                                "excerpt": s.get("excerpt"),
                                "createdAt": s.get("createdAt") or now,
                            }
                            for s in body["sources"]
                        ]
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "versioned": changed, "creation": self._detail(rec)}))
                if len(parts) == 4 and method == "DELETE":
                    self.creations.pop(cid, None)
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "deleted": cid}))

            return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
        except Exception as exc:  # pragma: no cover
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


async def wait_mock(pred, timeout=10.0):
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        if pred():
            return True
        await asyncio.sleep(0.1)
    return pred()


async def wait_studio_in(page, timeout=15000):
    await page.wait_for_function(
        """() => {
            const d = document.querySelector('#creator-studio');
            if (!d || !d.classList.contains('is-open') || d.getAttribute('aria-hidden') !== 'false') return false;
            const r = d.getBoundingClientRect();
            return r.right <= innerWidth + 1 && r.left >= innerWidth - r.width - 2;
        }""",
        timeout=timeout,
    )


NAV_JS = """() => {
  const nav = document.querySelector('.top-nav');
  const nr = nav.getBoundingClientRect();
  const btns = Array.from(nav.querySelectorAll('.nav-btn')).map(b => {
    const r = b.getBoundingClientRect();
    return {
      id: b.id || b.dataset.action || b.textContent.trim(),
      inner: b.innerText.trim(),
      x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height,
      visible: r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden',
    };
  });
  const overlaps = [];
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const a = btns[i], b = btns[j];
    const ix = Math.min(a.right, b.right) - Math.max(a.x, b.x);
    const iy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
    if (ix > 0.5 && iy > 0.5) overlaps.push([a.id, b.id, Number(ix.toFixed(1)), Number(iy.toFixed(1))]);
  }
  const plate = document.querySelector('.plate');
  const pr = plate ? plate.getBoundingClientRect() : null;
  const plateOverlap = pr ? (Math.min(nr.right, pr.right) - Math.max(nr.left, pr.left) > 0.5 && Math.min(nr.bottom, pr.bottom) - Math.max(nr.top, pr.top) > 0.5) : false;
  const studio = document.querySelector('#btn-studio');
  const bottom = document.querySelector('.bottom');
  const br = bottom ? bottom.getBoundingClientRect() : null;
  const bottomOverlap = br ? (Math.min(nr.right, br.right) - Math.max(nr.left, br.left) > 0.5 && Math.min(nr.bottom, br.bottom) - Math.max(nr.top, br.top) > 0.5) : false;
  return {
    vw: innerWidth, vh: innerHeight,
    nav: { x: nr.x, y: nr.y, right: nr.right, bottom: nr.bottom, w: nr.width, h: nr.height },
    navInView: nr.left >= -0.5 && nr.right <= innerWidth + 0.5 && nr.top >= -0.5 && nr.bottom <= innerHeight + 0.5,
    btnCount: btns.length,
    btns,
    overlaps,
    plateOverlap,
    bottomOverlap,
    studioText: studio ? studio.innerText.trim() : null,
    studioVisible: studio ? (studio.getBoundingClientRect().width > 0 && studio.getBoundingClientRect().height > 0 && studio.getBoundingClientRect().right <= innerWidth + 0.5) : false,
    docOverflowX: document.documentElement.scrollWidth - innerWidth,
  };
}"""

STUDIO_DOM_JS = """() => {
  const root = document.querySelector('#creator-studio');
  if (!root) return null;
  const r = root.getBoundingClientRect();
  const body = root.querySelector('.studio__body');
  const br = body.getBoundingClientRect();
  const listView = root.querySelector('[data-studio-list-view]');
  const editorView = root.querySelector('[data-studio-editor-view]');
  const cards = Array.from(root.querySelectorAll('.scard')).map(c => ({
    id: c.dataset.creationId,
    kind: c.querySelector('.scard__kind')?.innerText.trim() || '',
    title: c.querySelector('.scard__title')?.textContent.trim() || '',
    excerpt: c.querySelector('.scard__excerpt')?.textContent.trim() || '',
    version: c.querySelector('[data-card-version]')?.textContent.trim() || '',
    sourceBadge: c.querySelector('[data-card-sources]')?.textContent.trim() || '',
    buttons: Array.from(c.querySelectorAll('.scard__actions button')).map(b => b.textContent.trim()),
    inView: (() => { const cr = c.getBoundingClientRect(); return cr.left >= r.left - 0.5 && cr.right <= r.right + 0.5; })(),
  }));
  const chips = Array.from(root.querySelectorAll('[data-kind-filter]')).map(c => ({ id: c.dataset.kindFilter, text: c.textContent.replace(/\\s+/g, ' ').trim(), active: c.classList.contains('is-active') }));
  const editorKinds = Array.from(root.querySelectorAll('[data-editor-kind]')).map(c => ({ id: c.dataset.editorKind, active: c.classList.contains('is-active'), text: c.textContent.replace(/\\s+/g, ' ').trim() }));
  const sources = Array.from(root.querySelectorAll('.ssource')).map(s => ({
    id: s.dataset.sourceId,
    book: s.querySelector('.ssource__book')?.textContent.trim() || '',
    author: s.querySelector('.ssource__author')?.textContent.trim() || '',
    excerpt: s.querySelector('.ssource__excerpt')?.textContent.trim() || '',
    top: s.getBoundingClientRect().top, bottom: s.getBoundingClientRect().bottom,
  }));
  const versionsEl = root.querySelector('[data-editor-versions]');
  const vr = versionsEl.getBoundingClientRect();
  const versions = Array.from(root.querySelectorAll('.sversion')).map(v => ({
    n: v.dataset.versionNumber,
    num: v.querySelector('.sversion__num')?.textContent.trim() || '',
    title: v.querySelector('.sversion__title')?.textContent.trim() || '',
    body: v.querySelector('.sversion__body')?.textContent.trim() || '',
  }));
  const saveBtn = root.querySelector('[data-studio-save]');
  const backBtn = root.querySelector('[data-studio-back]');
  const newBtn = root.querySelector('[data-studio-new]');
  const pill = root.querySelector('[data-studio-pill]');
  const titleInput = root.querySelector('[data-editor-title]');
  const bodyInput = root.querySelector('[data-editor-body]');
  const toast = root.querySelector('[data-studio-toast]');
  const picker = root.querySelector('[data-source-picker]');
  const rect = el => { const x = el.getBoundingClientRect(); return { x: Math.round(x.x), y: Math.round(x.y), w: Math.round(x.width), h: Math.round(x.height), bottom: Math.round(x.bottom), right: Math.round(x.right) }; };
  return {
    open: root.classList.contains('is-open') && root.getAttribute('aria-hidden') === 'false',
    drawer: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) },
    inViewport: r.left >= -1 && r.right <= innerWidth + 1.5 && r.top >= -1 && r.bottom <= innerHeight + 1.5,
    bodyOverflowX: body.scrollWidth - body.clientWidth,
    bodyScrollHeight: body.scrollHeight, bodyClientHeight: body.clientHeight,
    listHidden: listView.hidden, editorHidden: editorView.hidden,
    cards, chips, editorKinds, sources, versions,
    versionsHidden: versionsEl.hidden,
    versionsCount: versionsEl.querySelector('.sversions__count')?.textContent.trim() || '',
    versionsRect: { top: Math.round(vr.top), bottom: Math.round(vr.bottom) },
    versionsInView: !versionsEl.hidden && vr.top >= 0 && vr.bottom <= innerHeight + 1,
    pillText: pill?.textContent.trim() || '',
    pillState: pill?.dataset.cloudState || '',
    pillCloud: !!pill && pill.classList.contains('is-cloud'),
    titleValue: titleInput?.value ?? null,
    bodyValue: bodyInput?.value ?? null,
    countText: root.querySelector('[data-editor-count]')?.textContent.trim() || '',
    stateText: root.querySelector('[data-editor-state]')?.textContent.trim() || '',
    hintText: root.querySelector('[data-editor-hint]')?.textContent.trim() || '',
    toastHidden: toast ? toast.hidden : null,
    toastText: toast?.textContent.trim() || '',
    pickerHidden: picker ? picker.hidden : null,
    pickerQuotes: Array.from(root.querySelectorAll('[data-source-pick]')).map(b => ({ id: b.dataset.sourcePick, disabled: b.disabled, text: b.textContent.replace(/\\s+/g, ' ').trim() })),
    saveRect: saveBtn ? rect(saveBtn) : null,
    backRect: backBtn ? rect(backBtn) : null,
    newRect: newBtn ? rect(newBtn) : null,
    newVisible: !!newBtn && newBtn.getBoundingClientRect().width > 0 && newBtn.getBoundingClientRect().right <= innerWidth + 1 && newBtn.getBoundingClientRect().bottom <= innerHeight + 1,
    saveVisible: !!saveBtn && saveBtn.getBoundingClientRect().width > 0 && saveBtn.getBoundingClientRect().right <= innerWidth + 1,
    titleRect: titleInput ? rect(titleInput) : null,
    bodyRect: bodyInput ? rect(bodyInput) : null,
    docOverflowX: document.documentElement.scrollWidth - innerWidth,
  };
}"""


def journal_seed_script():
    return f"""
(() => {{
  try {{
    localStorage.setItem('reading_atlas_journal_v1', {json.dumps(json.dumps(SEED_JOURNAL))});
  }} catch (e) {{}}
}})();
"""


def creations_seed_script():
    return f"""
(() => {{
  try {{
    localStorage.setItem('reading_atlas_creations_v1', {json.dumps(json.dumps(make_seed_creations()))});
  }} catch (e) {{}}
}})();
"""


async def main():
    os.makedirs(QA_DIR, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)

    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS, headless=True)

        # ================================================================= #
        # DESKTOP 1280×720 — nav → MY STUDY → Studio → v1 → v2 → versions → list
        # ================================================================= #
        step("desktop_setup")
        err = {"console": [], "page": [], "failed": [], "bad": []}
        mock = ApiMock(cloud=True)
        ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        await ctx.add_init_script(journal_seed_script())
        await ctx.route("**/api/**", mock.handle)
        page = await ctx.new_page()
        cur = attach_errors(page, err)

        cur["step"] = "desktop_load"
        await page.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(page)
        await page.evaluate("() => document.fonts.ready")
        await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", 4)
        await call(page, "pause()")
        # let the startup cloud bootstrap (pull/push) settle
        await page.wait_for_timeout(1200)

        cur["step"] = "nav_desktop"
        nav = await page.evaluate(NAV_JS)
        ok("desktop: STUDIO button present in top nav (#btn-studio, rendered 'STUDIO')", nav["studioVisible"] and nav["studioText"] == "STUDIO", {"text": nav["studioText"], "n": nav["btnCount"]})
        ok("desktop: top nav fits inside 1280×720 (no clipping)", nav["navInView"] and nav["docOverflowX"] <= 0, nav["nav"])
        ok("desktop: no nav button overlap", len(nav["overlaps"]) == 0, nav["overlaps"])
        ok("desktop: nav clear of the top-left plate and bottom bar", (not nav["plateOverlap"]) and (not nav["bottomOverlap"]), {"plate": nav["plateOverlap"], "bottom": nav["bottomOverlap"], "nav": nav["nav"]})
        ok("desktop: nav shows 9 buttons (Walk · Atlas · Study · Studio · Library · 건물 · Dossier · Sound · Hide)", nav["btnCount"] == 9, nav["btnCount"])

        cur["step"] = "open_study"
        await page.click("#btn-study")
        await page.wait_for_selector("#journal-drawer[aria-hidden='false']", timeout=15000)
        await page.wait_for_function(
            """() => { const d = document.querySelector('#journal-drawer'); const r = d.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= innerWidth - r.width - 2; }""",
            timeout=15000,
        )
        await page.wait_for_timeout(300)
        study = await page.evaluate(
            """() => {
                const cards = Array.from(document.querySelectorAll('#journal-drawer .jcard'));
                return {
                    count: cards.length,
                    develops: cards.map(c => {
                        const b = c.querySelector('[data-develop]');
                        return b ? b.textContent.trim() : null;
                    }),
                    quoteId: cards[0]?.dataset.quoteId || '',
                };
            }"""
        )
        ok("MY STUDY lists the seeded collected quote card", study["count"] == 1 and study["quoteId"] == QUOTE_ID, study)
        ok("quote card carries '글로 발전시키기 →' button", study["develops"] == ["글로 발전시키기 →"], study["develops"])

        cur["step"] = "develop_quote"
        await page.click("#journal-drawer [data-develop]")
        await page.wait_for_selector("#creator-studio[aria-hidden='false']", timeout=15000)
        await wait_studio_in(page)
        await page.wait_for_timeout(250)
        st = await call(page, "studio.state()")
        dom = await page.evaluate(STUDIO_DOM_JS)
        ok("clicking 글로 발전시키기 opens CREATOR STUDIO in editor view", st["open"] and st["view"] == "editor" and dom["open"] and not dom["editorHidden"] and dom["listHidden"], {"view": st["view"], "editorHidden": dom["editorHidden"]})
        ok("MY STUDY closed when Studio opened (single drawer)", await page.evaluate("() => document.querySelector('#journal-drawer').getAttribute('aria-hidden') === 'true'"))
        ok("editor pre-filled with kind margin_note active", st["draft"]["kind"] == "margin_note" and any(k["id"] == "margin_note" and k["active"] for k in dom["editorKinds"]), dom["editorKinds"])
        ok("all 6 kind chips present in editor", [k["id"] for k in dom["editorKinds"]] == KINDS, [k["id"] for k in dom["editorKinds"]])
        ok("pre-filled title = '<작품명> · <저자>' (명상록 · 마르쿠스 아우렐리우스)", "명상록" in dom["titleValue"] and "마르쿠스 아우렐리우스" in dom["titleValue"], dom["titleValue"])
        ok("body carries gentle starter prompt", "떠오른 생각" in dom["bodyValue"] and dom["bodyValue"].strip().endswith("적어 보세요."), dom["bodyValue"])
        ok("character count shown (N자)", dom["countText"] == f"{len(dom['bodyValue'])}자", dom["countText"])
        ok("one structured source card attached (book + author + quote excerpt)", len(dom["sources"]) == 1 and "명상록" in dom["sources"][0]["book"] and "마르쿠스 아우렐리우스" in dom["sources"][0]["author"] and "의견" in dom["sources"][0]["excerpt"], dom["sources"])
        ok("source card has remove control", await page.evaluate("() => !!document.querySelector('#creator-studio .ssource [data-source-remove]')"))
        ok("editor state reads '새 글 · 아직 저장되지 않음 · 클라우드 동기화됨'", dom["stateText"].startswith("새 글 · 아직 저장되지 않음") and "클라우드 동기화됨" in dom["stateText"], dom["stateText"])

        cur["step"] = "save_v1"
        await page.click("[data-studio-save]")
        await page.wait_for_function("() => window.__readingAtlas.studio.state().currentVersion === 1", timeout=8000)
        await page.wait_for_timeout(200)
        st1 = await call(page, "studio.state()")
        dom1 = await page.evaluate(STUDIO_DOM_JS)
        ok("저장 creates the creation at v1 (versionNumbers [1])", st1["editingId"] and st1["currentVersion"] == 1 and st1["versionNumbers"] == [1] and st1["creationCount"] == 1, st1)
        ok("save toast + editor state confirm v1", "v1" in dom1["toastText"] and "저장됨 · v1" in dom1["stateText"], {"toast": dom1["toastText"], "state": dom1["stateText"]})
        local = await page.evaluate(
            """() => {
                const c = JSON.parse(localStorage.getItem('reading_atlas_creations_v1') || 'null');
                const j = localStorage.getItem('reading_atlas_journal_v1');
                return { c, j };
            }"""
        )
        c1 = local["c"]["creations"][0] if local["c"] and local["c"].get("creations") else None
        ok("localStorage reading_atlas_creations_v1 holds 1 creation: v1 snapshot + 1 source", local["c"]["creations"].__len__() == 1 and c1["currentVersion"] == 1 and len(c1["versions"]) == 1 and len(c1["sources"]) == 1 and c1["kind"] == "margin_note", c1 and list(c1.keys()))
        ok("reading_atlas_journal_v1 untouched by the studio", json.loads(local["j"]) == SEED_JOURNAL)

        synced_post = await wait_mock(lambda: any(r["method"] == "POST" and r["path"] == "/api/creations" for r in mock.requests), 8)
        post_req = next((r for r in mock.requests if r["method"] == "POST" and r["path"] == "/api/creations"), None)
        owner_token = await page.evaluate("() => localStorage.getItem('reading_atlas_owner_v1')")
        ok("cloud: POST /api/creations sent once D1 is active", synced_post and post_req is not None, len(mock.requests))
        ok("cloud: X-Owner-Token = anonymous UUID token from reading_atlas_owner_v1", post_req is not None and post_req["token"] == owner_token and len(owner_token or "") >= 16, post_req and post_req["token"])
        post_body = json.loads(post_req["body"]) if post_req and post_req["body"] else {}
        ok("cloud POST body carries id/kind/title/body/sources[1] (quoteId attached)", post_body.get("kind") == "margin_note" and len(post_body.get("sources") or []) == 1 and post_body["sources"][0].get("quoteId") == QUOTE_ID and post_body.get("status") == "saved", list(post_body.keys()))
        await wait_mock(lambda: (st1["editingId"] in mock.creations) and mock.creations[st1["editingId"]]["currentVersion"] == 1, 5)
        ok("cloud mock stored v1", st1["editingId"] in mock.creations and mock.creations[st1["editingId"]]["currentVersion"] == 1)
        await page.wait_for_timeout(300)

        cur["step"] = "edit_v2"
        new_title = "명상록 — 판단을 내려놓기"
        new_body = "네 의견을 걷어내라.\n\n오늘의 생각: 판단을 내려놓는 연습을 했다. 문장을 세 번 읽었다."
        await page.fill("[data-editor-title]", new_title)
        await page.fill("[data-editor-body]", new_body)
        await page.wait_for_timeout(150)
        dom_dirty = await page.evaluate(STUDIO_DOM_JS)
        ok("editing title/body flips state to '수정됨 · 저장하면 v2로 남습니다'", dom_dirty["stateText"].startswith("수정됨") and "v2" in dom_dirty["stateText"], dom_dirty["stateText"])
        ok("character count follows the edited body", dom_dirty["countText"] == f"{len(new_body)}자", dom_dirty["countText"])
        await page.click("[data-studio-save]")
        await page.wait_for_function("() => window.__readingAtlas.studio.state().currentVersion === 2", timeout=8000)
        await page.wait_for_timeout(200)
        st2 = await call(page, "studio.state()")
        dom2 = await page.evaluate(STUDIO_DOM_JS)
        ok("second 저장 bumps to v2 and keeps full history [2, 1]", st2["currentVersion"] == 2 and st2["versionNumbers"] == [2, 1], st2["versionNumbers"])
        ok("editor state now '저장됨 · v2 · 클라우드 동기화됨'", dom2["stateText"] == "저장됨 · v2 · 클라우드 동기화됨", dom2["stateText"])
        local2 = await page.evaluate(
            """() => {
                const c = JSON.parse(localStorage.getItem('reading_atlas_creations_v1'));
                return c.creations[0];
            }"""
        )
        ok("local store: 2 version snapshots (v2 newest) with old title kept in v1", len(local2["versions"]) == 2 and local2["versions"][0]["versionNumber"] == 2 and local2["versions"][0]["title"] == new_title and "명상록" in local2["versions"][1]["title"] and local2["versions"][1]["title"] != new_title, [v["title"] for v in local2["versions"]])

        synced_put = await wait_mock(
            lambda: any(r["method"] == "PUT" and r["path"] == f"/api/creations/{st2['editingId']}" for r in mock.requests), 8
        )
        await wait_mock(lambda: mock.creations.get(st2["editingId"], {}).get("currentVersion") == 2, 5)
        put_req = next((r for r in mock.requests if r["method"] == "PUT" and r["path"] == f"/api/creations/{st2['editingId']}"), None)
        put_body = json.loads(put_req["body"]) if put_req and put_req["body"] else {}
        ok("cloud: PUT /api/creations/:id pushed the v2 edit", synced_put and put_req is not None and put_body.get("title") == new_title and "오늘의 생각" in put_body.get("body", ""), put_req and list(put_body.keys()))
        ok("cloud mock: creation at v2 with versions [2,1] and source kept", mock.creations.get(st2["editingId"], {}).get("currentVersion") == 2 and sorted([v["versionNumber"] for v in mock.creations[st2["editingId"]]["versions"]], reverse=True) == [2, 1] and any(v["title"] == new_title for v in mock.creations[st2["editingId"]]["versions"]) and len(mock.creations[st2["editingId"]]["sources"]) == 1)

        cur["step"] = "versions_panel"
        # let the transient save toast / saved-flash clear so the capture is clean
        await page.wait_for_timeout(2300)
        await page.click("[data-studio-versions-toggle]")
        await page.wait_for_timeout(200)
        domv = await page.evaluate(STUDIO_DOM_JS)
        stv = await call(page, "studio.state()")
        ok("버전 기록 opens the version history panel (aria-expanded true)", stv["showVersions"] and not domv["versionsHidden"] and domv["versionsCount"] == "2", {"hidden": domv["versionsHidden"], "count": domv["versionsCount"]})
        ok("version history lists v2 then v1 (newest first) with their bodies", [v["n"] for v in domv["versions"]] == ["2", "1"] and domv["versions"][0]["num"] == "v2" and domv["versions"][1]["num"] == "v1" and "오늘의 생각" in domv["versions"][0]["body"] and "떠오른 생각" in domv["versions"][1]["body"], domv["versions"])
        ok("editor fits 1280×720: 버전 기록 panel & source card visible without clipping", domv["versionsInView"] and domv["sources"][0]["bottom"] <= 720 and domv["saveRect"]["y"] >= 0, {"versions": domv["versionsRect"], "sourceBottom": domv["sources"][0]["bottom"]})

        cur["step"] = "shot_editor"
        shot_editor = os.path.join(OUT, "ra-pr13-studio-editor.png")
        await page.screenshot(path=shot_editor, type="png", timeout=30000)
        ok("saved desktop editor screenshot (source card + version history visible)", os.path.exists(shot_editor) and os.path.getsize(shot_editor) > 12000, shot_editor)

        cur["step"] = "back_to_list"
        await page.click("[data-studio-back]")
        await page.wait_for_timeout(250)
        doml = await page.evaluate(STUDIO_DOM_JS)
        stl = await call(page, "studio.state()")
        ok("← 목록으로 returns to list view with 1 creation card", stl["view"] == "list" and not doml["listHidden"] and doml["editorHidden"] and len(doml["cards"]) == 1, {"view": stl["view"], "cards": len(doml["cards"])})
        card = doml["cards"][0] if doml["cards"] else {}
        ok("card shows kind badge 여백 노트 (Margin Note)", "여백 노트" in card.get("kind", "") and "MARGIN NOTE" in card.get("kind", "").upper(), card.get("kind"))
        ok("card shows updated title, excerpt, version v2 and source badge 출처 1", card.get("title") == new_title and "오늘의 생각" in card.get("excerpt", "") and card.get("version") == "v2" and card.get("sourceBadge") == "출처 1", card)
        ok("card has 편집 / 삭제 actions", card.get("buttons") == ["편집", "삭제"], card.get("buttons"))
        ok("list header pill reads '클라우드 동기화됨' (D1 active)", doml["pillText"] == "클라우드 동기화됨" and doml["pillState"] == "cloud" and doml["pillCloud"], doml["pillText"])
        ok("kind filter chips: 전체 + 6 kinds (7 chips)", [c["id"] for c in doml["chips"]] == ["all"] + KINDS and doml["chips"][0]["active"], [c["id"] for c in doml["chips"]])
        ok("+ 새 글 쓰기 emerald CTA visible inside list view", doml["newVisible"])

        cur["step"] = "shot_list"
        shot_list = os.path.join(OUT, "ra-pr13-studio-list.png")
        await page.screenshot(path=shot_list, type="png", timeout=30000)
        ok("saved desktop list screenshot (kind chips + creation card)", os.path.exists(shot_list) and os.path.getsize(shot_list) > 8000, shot_list)

        cur["step"] = "filters"
        await page.click("[data-kind-filter='essay']")
        await page.wait_for_timeout(150)
        f_empty = await page.evaluate(STUDIO_DOM_JS)
        ok("filter 여백→essay shows empty state (0 cards)", len(f_empty["cards"]) == 0 and await page.evaluate("() => !!document.querySelector('#creator-studio .studio__empty')"), len(f_empty["cards"]))
        await page.click("[data-kind-filter='margin_note']")
        await page.wait_for_timeout(150)
        f_one = await page.evaluate(STUDIO_DOM_JS)
        ok("filter 여백 노트 shows the 1 margin_note card", len(f_one["cards"]) == 1 and f_one["cards"][0]["kind"].startswith("여백 노트"), len(f_one["cards"]))
        await page.click("[data-kind-filter='all']")
        await page.wait_for_timeout(150)

        cur["step"] = "new_essay_with_source"
        await page.click("[data-studio-new]")
        await page.wait_for_timeout(250)
        st_new = await call(page, "studio.state()")
        dom_new = await page.evaluate(STUDIO_DOM_JS)
        ok("+ 새 글 쓰기 opens a blank editor (kind quote, no sources)", st_new["view"] == "editor" and st_new["editingId"] is None and dom_new["titleValue"] == "" and dom_new["bodyValue"] == "" and len(dom_new["sources"]) == 0, {"view": st_new["view"], "kind": st_new["draft"]["kind"]})
        await page.click("[data-editor-kind='essay']")
        await page.wait_for_timeout(150)
        st_kind = await call(page, "studio.state()")
        ok("kind chip switches draft to essay", st_kind["draft"]["kind"] == "essay", st_kind["draft"]["kind"])
        await page.fill("[data-editor-title]", "천천히 읽는 법 — 두 번째 기록")
        await page.fill("[data-editor-body]", "한 문단을 세 번 읽었다. 남는 것은 여운이다.")
        await page.click("[data-source-add]")
        await page.wait_for_timeout(200)
        dom_pick = await page.evaluate(STUDIO_DOM_JS)
        ok("+ 출처 추가 picker lists the collected quote from MY STUDY", not dom_pick["pickerHidden"] and len(dom_pick["pickerQuotes"]) == 1 and dom_pick["pickerQuotes"][0]["id"] == QUOTE_ID and not dom_pick["pickerQuotes"][0]["disabled"], dom_pick["pickerQuotes"])
        await page.click("[data-source-pick]")
        await page.wait_for_timeout(200)
        dom_added = await page.evaluate(STUDIO_DOM_JS)
        ok("picking the quote attaches a second-style source card (1 source, book + excerpt)", len(dom_added["sources"]) == 1 and "명상록" in dom_added["sources"][0]["book"] and "의견" in dom_added["sources"][0]["excerpt"], dom_added["sources"])
        ok("source remove control present; removing leaves 0 sources then re-add keeps 1", await page.evaluate("() => { const b = document.querySelector('#creator-studio [data-source-remove]'); if (!b) return false; b.click(); return true; }"))
        await page.wait_for_timeout(150)
        dom_removed = await page.evaluate(STUDIO_DOM_JS)
        ok("source card removed by × control", len(dom_removed["sources"]) == 0, len(dom_removed["sources"]))
        await page.click("[data-source-add]")
        await page.wait_for_timeout(150)
        await page.click("[data-source-pick]")
        await page.wait_for_timeout(150)
        await page.click("[data-studio-save]")
        await page.wait_for_function("() => window.__readingAtlas.studio.state().creationCount === 2 && window.__readingAtlas.studio.state().currentVersion === 1", timeout=8000)
        st_saved2 = await call(page, "studio.state()")
        ok("saving the new essay creates a 2nd creation at v1 with its source", st_saved2["creationCount"] == 2 and st_saved2["editingId"] is not None and st_saved2["editingId"] != st2["editingId"] and st_saved2["draft"]["kind"] == "essay", st_saved2["editingId"])
        await page.click("[data-studio-back]")
        await page.wait_for_timeout(250)
        dom_l2 = await page.evaluate(STUDIO_DOM_JS)
        ok("list now shows 2 cards (margin_note v2 + essay v1 with 출처 1)", len(dom_l2["cards"]) == 2 and any("에세이" in c["kind"] and c["version"] == "v1" and c["sourceBadge"] == "출처 1" for c in dom_l2["cards"]), dom_l2["cards"])

        cur["step"] = "delete"
        essay_id = st_saved2["editingId"]
        await wait_mock(lambda: essay_id in mock.creations, 8)
        await page.click(f"[data-studio-delete='{essay_id}']")
        await page.wait_for_function("() => window.__readingAtlas.studio.state().creationCount === 1", timeout=8000)
        await wait_mock(lambda: essay_id not in mock.creations, 6)
        await page.wait_for_timeout(200)
        dom_del = await page.evaluate(STUDIO_DOM_JS)
        del_reqs = [r for r in mock.requests if r["method"] == "DELETE" and r["path"] == f"/api/creations/{essay_id}"]
        ok("삭제 removes the card from the list and the local store", len(dom_del["cards"]) == 1 and dom_del["cards"][0]["version"] == "v2", len(dom_del["cards"]))
        ok("삭제 pushes DELETE /api/creations/:id to D1 (mock row gone)", len(del_reqs) == 1 and essay_id not in mock.creations, len(del_reqs))
        local3 = await page.evaluate("() => JSON.parse(localStorage.getItem('reading_atlas_creations_v1')).creations.length")
        ok("localStorage creations count back to 1", local3 == 1, local3)

        cur["step"] = "desktop_errors"
        ok("desktop: zero console errors", len(err["console"]) == 0, err["console"])
        ok("desktop: zero page errors", len(err["page"]) == 0, err["page"])
        ok("desktop: zero failed requests", len(err["failed"]) == 0, err["failed"])
        ok("desktop: zero >=400 responses", len(err["bad"]) == 0, err["bad"])
        await ctx.close()

        # ================================================================= #
        # MOBILE 390×844 — nav fit + studio list/editor (local only)
        # ================================================================= #
        step("mobile_context")
        err_m = {"console": [], "page": [], "failed": [], "bad": []}
        mock_m = ApiMock(cloud=False)
        ctx_m = await browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=MOBILE_UA
        )
        await ctx_m.add_init_script(journal_seed_script())
        await ctx_m.add_init_script(creations_seed_script())
        await ctx_m.route("**/api/**", mock_m.handle)
        page_m = await ctx_m.new_page()
        cur_m = attach_errors(page_m, err_m)
        cur_m["step"] = "mobile_load"
        await page_m.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(page_m)
        await page_m.evaluate("() => document.fonts.ready")
        await page_m.evaluate("(n) => window.__readingAtlas.waitFrames(n)", 6)
        await call(page_m, "pause()")
        await page_m.wait_for_timeout(400)

        cur_m["step"] = "mobile_nav"
        nav_m = await page_m.evaluate(NAV_JS)
        ok("mobile: STUDIO button present in nav column and fully inside 390px", nav_m["studioVisible"] and nav_m["studioText"] == "STUDIO", {"text": nav_m["studioText"]})
        ok("mobile: nav column fits inside 390×844 with no clipping", nav_m["navInView"] and nav_m["docOverflowX"] <= 0, {"nav": nav_m["nav"], "overflow": nav_m["docOverflowX"]})
        ok("mobile: no overlap between any nav buttons", len(nav_m["overlaps"]) == 0, nav_m["overlaps"])
        ok("mobile: nav clear of plate and bottom preset bar", (not nav_m["plateOverlap"]) and (not nav_m["bottomOverlap"]), {"plate": nav_m["plateOverlap"], "bottom": nav_m["bottomOverlap"], "nav": nav_m["nav"]})

        cur_m["step"] = "mobile_studio"
        await page_m.click("#btn-studio")
        await page_m.wait_for_selector("#creator-studio[aria-hidden='false']", timeout=15000)
        await wait_studio_in(page_m)
        await page_m.wait_for_timeout(350)
        dom_m = await page_m.evaluate(STUDIO_DOM_JS)
        st_m = await call(page_m, "studio.state()")
        ok("mobile: STUDIO drawer opens in list view over the full viewport", dom_m["open"] and st_m["view"] == "list" and dom_m["inViewport"] and dom_m["drawer"]["w"] == 390, dom_m["drawer"])
        ok("mobile: seeded creations render (2 cards, kinds 여백→서평/에세이, versions v2/v1)", len(dom_m["cards"]) == 2 and any(c["version"] == "v2" and c["sourceBadge"] == "출처 1" for c in dom_m["cards"]) and any(c["version"] == "v1" and "에세이" in c["kind"] for c in dom_m["cards"]), dom_m["cards"])
        ok("mobile: unconfigured D1 → pill reads '로컬 저장'", dom_m["pillText"] == "로컬 저장" and dom_m["pillState"] == "local" and not dom_m["pillCloud"], dom_m["pillText"])
        ok("mobile: 7 kind filter chips present", len(dom_m["chips"]) == 7, len(dom_m["chips"]))
        ok("mobile: + 새 글 쓰기 CTA fully visible, drawer has no horizontal overflow", dom_m["newVisible"] and dom_m["bodyOverflowX"] <= 0 and dom_m["docOverflowX"] <= 0, {"new": dom_m["newRect"], "overflow": dom_m["bodyOverflowX"]})

        cur_m["step"] = "shot_mobile"
        shot_mobile = os.path.join(OUT, "ra-pr13-studio-mobile.png")
        await page_m.screenshot(path=shot_mobile, type="png", timeout=30000)
        ok("saved mobile studio screenshot", os.path.exists(shot_mobile) and os.path.getsize(shot_mobile) > 12000, shot_mobile)

        cur_m["step"] = "mobile_editor"
        await page_m.click("[data-studio-edit='cr_seed0001']")
        await page_m.wait_for_timeout(300)
        st_me = await call(page_m, "studio.state()")
        dom_me = await page_m.evaluate(STUDIO_DOM_JS)
        ok("mobile: 편집 opens the seeded creation in the editor (v2, title loaded)", st_me["view"] == "editor" and st_me["currentVersion"] == 2 and "명상록 서평" in dom_me["titleValue"] and len(dom_me["sources"]) == 1, {"view": st_me["view"], "title": dom_me["titleValue"]})
        ok("mobile: editor controls fit inside 390px (저장 visible, title/body in drawer, no overflow)", dom_me["saveVisible"] and dom_me["bodyOverflowX"] <= 0 and dom_me["docOverflowX"] <= 0 and dom_me["inViewport"], {"save": dom_me["saveRect"], "overflow": dom_me["bodyOverflowX"]})
        await page_m.click("[data-studio-versions-toggle]")
        await page_m.wait_for_timeout(250)
        dom_mv = await page_m.evaluate(STUDIO_DOM_JS)
        ok("mobile: 버전 기록 shows v2 & v1 in the editor", not dom_mv["versionsHidden"] and [v["n"] for v in dom_mv["versions"]] == ["2", "1"], [v["n"] for v in dom_mv["versions"]])
        await page_m.screenshot(path=os.path.join(QA_DIR, "ra-pr13-studio-mobile-editor.png"), type="png", timeout=30000)
        await page_m.click("[data-studio-back]")
        await page_m.wait_for_timeout(250)
        st_mb = await call(page_m, "studio.state()")
        ok("mobile: ← 목록으로 returns to the 2-card list", st_mb["view"] == "list" and st_mb["visibleCount"] == 2, st_mb["view"])

        cur_m["step"] = "mobile_errors"
        ok("mobile: zero console errors", len(err_m["console"]) == 0, err_m["console"])
        ok("mobile: zero page errors", len(err_m["page"]) == 0, err_m["page"])
        ok("mobile: zero failed requests", len(err_m["failed"]) == 0, err_m["failed"])
        ok("mobile: zero >=400 responses", len(err_m["bad"]) == 0, err_m["bad"])
        await ctx_m.close()

        await browser.close()

    failed = [c for c in CHECKS if not c["ok"]]
    print(f"\n===== PR #13 UI CHECKS: {len(CHECKS) - len(failed)}/{len(CHECKS)} passed =====")
    if failed:
        print("FAILED:")
        for c in failed:
            print(f"  - {c['name']} :: {c['detail']}")
        raise SystemExit(1)
    print("ALL_PR13_CHECKS_PASSED")


if __name__ == "__main__":
    asyncio.run(main())
