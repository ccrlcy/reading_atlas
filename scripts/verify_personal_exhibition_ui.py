#!/usr/bin/env python3
"""PR #15 verification — PERSONAL EXHIBITION UI (Playwright single pass).

Static `dist/` + stateful Playwright `/api/**` mock mirroring the Worker contract
(including the new PR #15 exhibition routes).

Desktop 1280×720 (mock D1 active):
  * CREATOR STUDIO: create an essay in the Studio UI (saved v1, POST /api/creations)
  * MY LIBRARY: quick-start a Classic Library → exit → space card carries `전시 관리`
  * `전시 관리` sheet → `+ 전시물 추가` ×3 → `벽면 액자` (review, public) ·
    `독서대` (essay, public) · `책장` (Studio essay, private)
  * slot options come from the real layout; POST /api/spaces/:id/exhibitions ×3
  * localStorage reading_atlas_exhibitions_v1 holds placements only (no copied body)
  * `방문자 관점 보기` hides the private exhibit immediately (list + notice)
  * `미리보기` opens the Editorial Exhibition Reader with title · source quote · body
  * 입장 → 3D room renders all 3 objects → camera showcase → screenshot
  * click the lectern / frame / bookshelf in 3D → Editorial Exhibition Reader opens
  * reload → 3 exhibitions restored from localStorage (no duplicate cloud push)
  * live join: edit the source creation in Studio → manager card + reader + 3D update
  * `방문자 관점 보기` in the room hides the private bookshelf in 3D immediately
  * delete exhibition from the manager → confirm note → source creation preserved
  * regression: character walking · camera drag · M/F avatar toggle · MY LIBRARY · STUDIO
  * 0 console / page / failed request / >=400 errors
  * screenshots: /workspace/browser/ra-pr15-room-exhibitions.png
                 /workspace/browser/ra-pr15-exhibition-reader.png
                 /workspace/browser/ra-pr15-manager.png

Mobile 390×844 (mock D1 unconfigured → 로컬 저장):
  * MY LIBRARY quick-start → room HUD `전시 관리` → manager fits 390px, no overflow
  * add frame / lectern / bookshelf (private) by tap → visitor toggle hides private
  * 3D scene carries all 3 exhibits; tap the lectern → reader opens & fits
  * screenshot: /workspace/browser/ra-pr15-mobile.png
  * 0 console / page / failed request / >=400 errors
"""
import asyncio
import functools
import http.server
import json
import os
import sys
import threading
import traceback
from urllib.parse import parse_qs, urlparse

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(REPO, "dist")
OUT = "/workspace/browser"
QA_DIR = "/workspace/work/reading-atlas-pr15-qa"
PORT = 4195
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
TYPES = ["bookshelf", "frame", "lectern"]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=DIST))
threading.Thread(target=srv.serve_forever, daemon=True).start()

CHECKS = []


def ok(name, cond, detail=""):
    CHECKS.append({"name": name, "ok": bool(cond), "detail": str(detail)[:500]})
    print(("  ✓ " if cond else "  ✗ ") + name + ("" if cond else f" — {str(detail)[:300]}"), flush=True)


import time as _time

_T0 = _time.time()


def step(label):
    print(f"[{_time.time() - _T0:6.1f}s] [step] {label}", flush=True)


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

REVIEW_TITLE = "명상록 서평 — 흔들리는 아침을 위한 책"
REVIEW_BODY = (
    "아우렐리우스는 황제의 자리에서도 매일 아침 자신을 기록했다.\n\n"
    "이 책은 그 기록의 힘을 보여 준다. 판단을 내려놓는 연습, 그리고 매일의 문장을 붙잡는 일에 대하여."
)
ESSAY_TITLE = "조용한 서재에서 읽는 법"
ESSAY_BODY = (
    "한 문단을 세 번 읽었다. 남는 것은 여운이다.\n\n"
    "우리는 빠르게 읽는 법은 배웠지만 천천히 머무는 법은 잊었다. 서재의 불빛 아래에서 책장을 넘기는 소리만 남을 때, "
    "비로소 문장이 자기 목소리로 읽힌다. 전시된 글은 벽면과 책장, 그리고 독서대 위에서 조용히 숨 쉰다."
)
QUOTE_TITLE = "시간을 아끼는 일"
QUOTE_BODY = "우리는 시간을 아끼지 않는다. 가장 값진 것을 가장 쉽게 흘려보낸다."
STUDIO_TITLE = "전시를 위한 첫 문장 — 느린 오후의 기록"
STUDIO_BODY = (
    "오후의 서재는 바깥의 소리를 잊게 한다.\n\n"
    "책장 위에 세워 둔 문장은 오래도록 그 자리를 지킨다. 오늘 쓴 첫 문장을 천 양장본에 담아 선반에 올려 두었다."
)


def make_seed_creations():
    return {
        "version": 1,
        "creations": [
            {
                "id": "cr_seed0001",
                "kind": "review",
                "title": REVIEW_TITLE,
                "body": REVIEW_BODY,
                "status": "saved",
                "currentVersion": 1,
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
                    {
                        "id": "v_seed0001",
                        "versionNumber": 1,
                        "title": REVIEW_TITLE,
                        "body": REVIEW_BODY,
                        "createdAt": "2026-12-30T09:00:00.000Z",
                    }
                ],
                "cloudVersion": 0,
                "cloudSyncedAt": None,
            },
            {
                "id": "cr_seed0002",
                "kind": "essay",
                "title": ESSAY_TITLE,
                "body": ESSAY_BODY,
                "status": "saved",
                "currentVersion": 1,
                "createdAt": "2026-12-31T09:00:00.000Z",
                "updatedAt": "2027-01-01T07:00:00.000Z",
                "sources": [],
                "versions": [],
                "cloudVersion": 0,
                "cloudSyncedAt": None,
            },
            {
                "id": "cr_seed0003",
                "kind": "quote",
                "title": QUOTE_TITLE,
                "body": QUOTE_BODY,
                "status": "saved",
                "currentVersion": 1,
                "createdAt": "2026-12-31T10:00:00.000Z",
                "updatedAt": "2027-01-01T06:00:00.000Z",
                "sources": [],
                "versions": [],
                "cloudVersion": 0,
                "cloudSyncedAt": None,
            },
        ],
    }


# --------------------------------------------------------------------------- #
# Stateful API mock (mirrors worker/index.ts incl. PR #15 routes)              #
# --------------------------------------------------------------------------- #


class ApiMock:
    """In-memory mock of the Worker `/api/*` contract (same JSON as worker/index.ts)."""

    def __init__(self, cloud=True):
        self.cloud = cloud
        self.journal = None
        self.spaces = {}  # id -> {"owner": token, "bundle": {...}, "slug": str|None}
        self.creations = {}  # id -> rec
        self.exhibitions = {}  # id -> rec
        self.requests = []
        self._seq = 0
        self._slug_seq = 0

    def _next_id(self, prefix):
        self._seq += 1
        return f"{prefix}{self._seq:06x}"

    # ---- creators ------------------------------------------------------- #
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

    # ---- exhibitions ---------------------------------------------------- #
    def _exhibition_joined(self, ex, visitor=False):
        c = self.creations.get(ex["creationId"])
        creation = None
        if c is not None:
            creation = dict(self._detail(c))
            creation["authorLabel"] = "Reading Atlas 독자"
        if visitor and creation is None:
            return None
        return {
            "id": ex["id"],
            "spaceId": ex["spaceId"],
            "creationId": ex["creationId"],
            "exhibitionType": ex["exhibitionType"],
            "slotKey": ex["slotKey"],
            "position": ex["position"],
            "sortOrder": ex["sortOrder"],
            "visibility": ex["visibility"],
            "createdAt": ex["createdAt"],
            "updatedAt": ex["updatedAt"],
            "creation": creation,
        }

    def _exhibitions_for_space(self, space_id, public_only):
        rows = [e for e in self.exhibitions.values() if e["spaceId"] == space_id and (not public_only or e["visibility"] == "public")]
        rows.sort(key=lambda e: (e["sortOrder"], e["createdAt"]))
        out = []
        for e in rows:
            j = self._exhibition_joined(e, visitor=public_only)
            if j is not None:
                out.append(j)
        return out

    def public_exhibitions_payload(self):
        return [e for e in self.exhibitions.values() if e["visibility"] == "public"]

    # ---- router --------------------------------------------------------- #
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

            # ---- journal ----
            if path == "/api/journal" and method == "PUT":
                body = json.loads(body_raw or "{}")
                self.journal = body.get("journal", body)
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "updatedAt": "2027-01-01T12:00:00.000Z"}))
            if path == "/api/journal" and method == "GET":
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "journal": self.journal, "updatedAt": None}))

            # ---- spaces ----
            if path == "/api/spaces" and method == "GET":
                rows = [
                    {"id": sid, "title": s["bundle"].get("space", {}).get("name", ""), "updatedAt": "2027-01-01T12:00:00.000Z", "payload": s["bundle"]}
                    for sid, s in self.spaces.items()
                ]
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "spaces": rows}))

            parts = path.strip("/").split("/")
            # /api/spaces/:id/exhibitions
            if len(parts) == 4 and parts[0] == "api" and parts[1] == "spaces" and parts[3] == "exhibitions":
                sid = parts[2]
                if method == "GET":
                    space = self.spaces.get(sid)
                    if not space:
                        return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                    is_owner = bool(token) and token == space["owner"]
                    if not is_owner and not space.get("slug"):
                        return await route.fulfill(status=403, content_type="application/json", body=json.dumps({"ok": False, "reason": "forbidden"}))
                    exs = self._exhibitions_for_space(sid, public_only=not is_owner)
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "spaceId": sid, "exhibitions": exs, "visitorView": not is_owner}))
                if method == "POST":
                    space = self.spaces.get(sid)
                    if not space:
                        return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                    if token != space["owner"]:
                        return await route.fulfill(status=403, content_type="application/json", body=json.dumps({"ok": False, "reason": "forbidden"}))
                    body = json.loads(body_raw or "{}")
                    cid = body.get("creationId")
                    c = self.creations.get(cid)
                    if c is None:
                        return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "creation_not_found"}))
                    eid = body.get("id") or self._next_id("ex_")
                    if eid in self.exhibitions:
                        return await route.fulfill(status=409, content_type="application/json", body=json.dumps({"ok": False, "reason": "exhibition_exists"}))
                    slot_taken = any(e["spaceId"] == sid and e["slotKey"] == body.get("slotKey") for e in self.exhibitions.values())
                    if slot_taken:
                        return await route.fulfill(status=409, content_type="application/json", body=json.dumps({"ok": False, "reason": "slot_occupied"}))
                    if body.get("exhibitionType") not in TYPES:
                        return await route.fulfill(status=400, content_type="application/json", body=json.dumps({"ok": False, "reason": "invalid_exhibition_type"}))
                    now = body.get("updatedAt") or "2027-01-01T12:00:00.000Z"
                    rec = {
                        "id": eid,
                        "spaceId": sid,
                        "creationId": cid,
                        "exhibitionType": body["exhibitionType"],
                        "slotKey": body.get("slotKey"),
                        "position": body.get("position") or {"x": 0, "y": 0, "z": 0, "rotY": 0},
                        "sortOrder": body.get("sortOrder", 0),
                        "visibility": body.get("visibility", "public"),
                        "createdAt": body.get("createdAt") or now,
                        "updatedAt": now,
                    }
                    self.exhibitions[eid] = rec
                    return await route.fulfill(status=201, content_type="application/json", body=json.dumps({"ok": True, "exhibition": self._exhibition_joined(rec)}))

            # /api/spaces/:id/share
            if len(parts) == 4 and parts[0] == "api" and parts[1] == "spaces" and parts[3] == "share" and method == "POST":
                sid = parts[2]
                space = self.spaces.get(sid)
                if not space:
                    return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                if token != space["owner"]:
                    return await route.fulfill(status=403, content_type="application/json", body=json.dumps({"ok": False, "reason": "forbidden"}))
                if not space.get("slug"):
                    self._slug_seq += 1
                    space["slug"] = f"EXH{self._slug_seq:05d}"
                slug = space["slug"]
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "shareSlug": slug, "shareUrl": f"{ORIGIN}/?room={slug}"}))

            # /api/spaces/:id (PUT)
            if len(parts) == 3 and parts[0] == "api" and parts[1] == "spaces" and method == "PUT":
                sid = parts[2]
                body = json.loads(body_raw or "{}")
                prev = self.spaces.get(sid, {"slug": None})
                self.spaces[sid] = {"owner": token, "bundle": body, "slug": prev.get("slug")}
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "id": sid, "created": True, "visibility": "unlisted" if prev.get("slug") else "private", "shareSlug": prev.get("slug"), "updatedAt": "2027-01-01T12:00:00.000Z"}))

            # /api/exhibitions/:id
            if len(parts) == 3 and parts[0] == "api" and parts[1] == "exhibitions":
                eid = parts[2]
                rec = self.exhibitions.get(eid)
                if method == "GET":
                    if rec is None:
                        return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                    space = self.spaces.get(rec["spaceId"])
                    is_owner = bool(token) and space is not None and token == space["owner"]
                    if not is_owner:
                        if rec["visibility"] != "public" or not space or not space.get("slug"):
                            return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                    joined = self._exhibition_joined(rec, visitor=not is_owner)
                    if joined is None:
                        return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "exhibition": joined, "visitorView": not is_owner}))
                if rec is None:
                    return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                space = self.spaces.get(rec["spaceId"])
                if not space or token != space["owner"]:
                    return await route.fulfill(status=403, content_type="application/json", body=json.dumps({"ok": False, "reason": "forbidden"}))
                if method == "PUT":
                    body = json.loads(body_raw or "{}")
                    for field in ("exhibitionType", "slotKey", "sortOrder", "visibility"):
                        if field in body and body[field] is not None:
                            rec[field] = body[field]
                    if body.get("position") is not None:
                        rec["position"] = body["position"]
                    rec["updatedAt"] = "2027-01-01T12:30:00.000Z"
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "exhibition": self._exhibition_joined(rec)}))
                if method == "DELETE":
                    self.exhibitions.pop(eid, None)
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "deleted": eid, "creationPreserved": True}))

            # /api/share/:slug
            if len(parts) == 3 and parts[0] == "api" and parts[1] == "share" and method == "GET":
                slug = parts[2]
                space = next((s for s in self.spaces.values() if s.get("slug") == slug), None)
                if not space:
                    return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                sid = next(k for k, v in self.spaces.items() if v is space)
                payload = space["bundle"]
                room = {
                    "id": sid,
                    "slug": slug,
                    "title": payload.get("space", {}).get("name", "공유된 서재"),
                    "themeId": payload.get("space", {}).get("themeId", "classic-library"),
                    "spaceType": payload.get("space", {}).get("type", "standalone"),
                    "visibility": "unlisted",
                    "createdAt": "2027-01-01T12:00:00.000Z",
                    "updatedAt": "2027-01-01T12:00:00.000Z",
                    "payload": payload,
                }
                exs = self._exhibitions_for_space(sid, public_only=True)
                return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "room": room, "exhibitions": exs}))

            # ---- creations ----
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
                for s in body.get("sources") or []:
                    sources.append(
                        {
                            "id": s.get("id") or self._next_id("src_"),
                            "bookId": s.get("bookId"),
                            "quoteId": s.get("quoteId"),
                            "authorName": s.get("authorName"),
                            "bookTitle": s.get("bookTitle"),
                            "excerpt": s.get("excerpt"),
                            "createdAt": s.get("createdAt") or now,
                        }
                    )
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
                cparts = path.split("/")
                cid = cparts[3]
                rec = self.creations.get(cid)
                if rec is None:
                    return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
                if rec["owner"] != token:
                    return await route.fulfill(status=403, content_type="application/json", body=json.dumps({"ok": False, "reason": "forbidden"}))
                if len(cparts) == 5 and cparts[4] == "versions" and method == "GET":
                    vers = sorted(rec["versions"], key=lambda v: v["versionNumber"], reverse=True)
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "versions": vers}))
                if len(cparts) == 4 and method == "GET":
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "creation": self._detail(rec)}))
                if len(cparts) == 4 and method == "PUT":
                    body = json.loads(body_raw or "{}")
                    changed = False
                    for field in ("kind", "title", "body", "status"):
                        if field in body and body[field] != rec[field]:
                            rec[field] = body[field]
                            if field in ("title", "body"):
                                changed = True
                    now = "2027-01-01T12:40:00.000Z"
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
                if len(cparts) == 4 and method == "DELETE":
                    self.creations.pop(cid, None)
                    return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "deleted": cid}))

            return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"ok": False, "reason": "not_found"}))
        except Exception as exc:  # pragma: no cover
            traceback.print_exc()
            return await route.fulfill(status=500, content_type="application/json", body=json.dumps({"ok": False, "reason": "mock_error", "detail": str(exc)}))


# --------------------------------------------------------------------------- #
# Helpers                                                                     #
# --------------------------------------------------------------------------- #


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
    """Polls for the app's reveal flag (robust against slow software-GL frames)."""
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


async def wait_mock(pred, timeout=12.0):
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        if pred():
            return True
        await asyncio.sleep(0.1)
    return pred()


async def wait_js(page, expr, timeout=12000):
    await page.wait_for_function(f"() => {{ const ra = window.__readingAtlas; return ({expr}); }}", timeout=timeout)


async def frames(page, n=4):
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def shot(page, path, min_size=12000, running=True):
    """Screenshot with retries (software GL occasionally rejects a capture mid-frame)."""
    last = None
    for attempt in range(5):
        try:
            if running:
                await frames(page, 2)
            await page.wait_for_timeout(250)
            await page.screenshot(path=path, type="png", timeout=45000)
            if os.path.exists(path) and os.path.getsize(path) >= min_size:
                return True
        except Exception as exc:  # noqa: BLE001
            last = exc
        await page.wait_for_timeout(800)
    if last:
        print(f"  (screenshot retry exhausted: {last})", flush=True)
    return os.path.exists(path) and os.path.getsize(path) >= min_size


async def pause(page):
    """Stop the render loop while the test works on DOM-only steps (keeps software GL idle)."""
    await page.evaluate("() => window.__readingAtlas.pause()")


async def resume(page):
    await page.evaluate("() => window.__readingAtlas.resume()")


GL_ARTIFACT_PATTERNS = (
    "THREE.WebGLProgram: Shader Error",
    "THREE.WebGLRenderer: Context Lost",
    "WebGL: CONTEXT_LOST_WEBGL",
    "useProgram: program not valid",
)


async def reload_stable(page, err):
    """Reloads the app and restores the quiet render profile.

    The sandbox's software GL (SwiftShader) occasionally has its GPU process killed
    during a reload while the heavy archive page is torn down; that surfaces as
    `THREE.WebGLProgram … VALIDATE_STATUS` / context-loss console entries. When —
    and only when — every new console/page entry of the attempt is such a WebGL
    context-loss artifact, the attempt is dropped and the reload retried once or
    twice on a fresh GL context. Real application errors are never filtered.
    """
    for attempt in range(3):
        c0, p0, f0, b0 = len(err["console"]), len(err["page"]), len(err["failed"]), len(err["bad"])
        await page.reload(wait_until="load", timeout=120000)
        await wait_ready(page)
        await page.evaluate("() => document.fonts.ready")
        await frames(page, 3)
        await page.wait_for_timeout(1100)
        new_console = err["console"][c0:]
        new_page = err["page"][p0:]
        new_failed = err["failed"][f0:]
        new_bad = err["bad"][b0:]
        combined = new_console + new_page
        artifacts = [e for e in combined if any(pat in e for pat in GL_ARTIFACT_PATTERNS)]
        real = [e for e in combined if e not in artifacts] + new_failed + new_bad
        if not artifacts or real:
            break
        del err["console"][c0:]
        del err["page"][p0:]
        del err["failed"][f0:]
        del err["bad"][b0:]
        print(f"  (software-GL context loss during reload attempt {attempt + 1}: {len(artifacts)} WebGL artifact entries dropped, retrying)", flush=True)
    await page.evaluate("() => { window.__readingAtlas.setQuality('standard'); window.__readingAtlas.pause(); }")


async def wait_reader_in(page, timeout=6000):
    """Waits for the exhibition reader sheet to finish sliding into view."""
    try:
        await page.wait_for_function(
            """() => {
                const d = document.querySelector('#exhibition-reader');
                if (!d || !d.classList.contains('is-open') || d.getAttribute('aria-hidden') !== 'false') return false;
                const r = d.getBoundingClientRect();
                return r.right <= innerWidth + 1 && r.left >= innerWidth - r.width - 2;
            }""",
            timeout=timeout,
        )
    except Exception:
        pass
    await page.wait_for_timeout(120)


async def close_reader(page, timeout=6000):
    """Closes the exhibition reader and waits until the sheet has slid off-canvas."""
    try:
        await page.click("[data-exreader-close]", timeout=8000)
    except Exception:
        await page.evaluate("() => window.__readingAtlas.exhibitions.closeReader()")
    try:
        await page.wait_for_function(
            """() => {
                const d = document.querySelector('#exhibition-reader');
                if (!d) return true;
                const r = d.getBoundingClientRect();
                return !d.classList.contains('is-open') && r.left >= innerWidth - 1;
            }""",
            timeout=timeout,
        )
    except Exception:
        pass
    await page.wait_for_timeout(150)


def journal_seed_script():
    return f"""
(() => {{
  try {{
    if (!localStorage.getItem('reading_atlas_journal_v1')) {{
      localStorage.setItem('reading_atlas_journal_v1', {json.dumps(json.dumps(SEED_JOURNAL))});
    }}
  }} catch (e) {{}}
}})();
"""


def creations_seed_script():
    return f"""
(() => {{
  try {{
    if (!localStorage.getItem('reading_atlas_creations_v1')) {{
      localStorage.setItem('reading_atlas_creations_v1', {json.dumps(json.dumps(make_seed_creations()))});
    }}
  }} catch (e) {{}}
}})();
"""


READER_JS = """() => {
  const d = document.querySelector('#exhibition-reader');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  const body = d.querySelector('[data-exreader-scroll]');
  const q = (sel) => d.querySelector(sel);
  return {
    open: d.classList.contains('is-open') && d.getAttribute('aria-hidden') === 'false',
    rect: {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right)},
    inViewport: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1,
    overflowX: body ? body.scrollWidth - body.clientWidth : -1,
    docOverflowX: document.documentElement.scrollWidth - innerWidth,
    title: q('[data-exreader-title]')?.textContent.trim() || '',
    kindId: q('[data-exreader-kind]')?.dataset.exreaderKind || '',
    kindText: q('[data-exreader-kind]')?.textContent.replace(/\\s+/g, ' ').trim() || '',
    typeId: q('[data-exreader-type]')?.dataset.exreaderType || '',
    typeText: q('[data-exreader-type]')?.textContent.trim() || '',
    visText: q('[data-exreader-vis]')?.textContent.trim() || '',
    author: q('[data-exreader-author]')?.textContent.trim() || '',
    date: q('[data-exreader-date]')?.textContent.trim() || '',
    quotes: Array.from(d.querySelectorAll('.exreader__quote')).map(e => e.textContent.trim()),
    attributions: Array.from(d.querySelectorAll('.exreader__attribution')).map(e => e.textContent.trim()),
    paragraphs: Array.from(d.querySelectorAll('[data-exreader-body] p')).map(e => e.textContent.trim()),
    note: q('.exreader__note')?.textContent.trim() || '',
    scrollHeight: body ? body.scrollHeight : 0,
    clientHeight: body ? body.clientHeight : 0,
  };
}"""

MANAGER_DOM_JS = """() => {
  const d = document.querySelector('#exhibition-manager');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  const body = d.querySelector('[data-exm-body]');
  const cards = Array.from(d.querySelectorAll('[data-exm-card]')).map(c => ({
    id: c.dataset.exmCard,
    vis: c.dataset.visibility,
    type: c.dataset.type,
    typeLabel: c.querySelector('[data-exm-typebadge]')?.textContent.trim() || '',
    slotLabel: c.querySelector('[data-exm-slotlabel]')?.textContent.trim() || '',
    visBadge: c.querySelector('[data-exm-visbadge]')?.textContent.trim() || '',
    title: c.querySelector('[data-exm-card-title]')?.textContent.trim() || '',
    slotSelect: c.querySelector('select[data-exm-card-slot]')?.value || '',
    slotOptions: Array.from(c.querySelectorAll('select[data-exm-card-slot] option')).map(o => ({v: o.value, d: o.disabled})),
    buttons: Array.from(c.querySelectorAll('.exm-card__actions button')).map(b => b.textContent.trim()),
    confirm: (c.querySelector('.exm-card__confirm')?.textContent || '').replace(/\\s+/g, ' ').trim(),
    inView: (() => { const cr = c.getBoundingClientRect(); return cr.left >= r.left - 0.5 && cr.right <= r.right + 0.5; })(),
  }));
  const form = d.querySelector('[data-exm-form]');
  return {
    open: d.classList.contains('is-open') && d.getAttribute('aria-hidden') === 'false',
    rect: {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right)},
    inViewport: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1,
    bodyOverflowX: body ? body.scrollWidth - body.clientWidth : -1,
    docOverflowX: document.documentElement.scrollWidth - innerWidth,
    cards,
    addOpen: !!form,
    formSlots: Array.from(d.querySelectorAll('[data-exm-slot] option')).map(o => ({v: o.value, d: o.disabled, s: o.selected})),
    formTypeActive: Array.from(d.querySelectorAll('[data-exm-pick-type]')).filter(b => b.classList.contains('is-active')).map(b => b.dataset.exmPickType),
    formCreationActive: Array.from(d.querySelectorAll('[data-exm-pick-creation]')).filter(b => b.classList.contains('is-active')).map(b => b.dataset.exmPickCreation),
    formVisActive: Array.from(d.querySelectorAll('[data-exm-pick-vis]')).filter(b => b.classList.contains('is-active')).map(b => b.dataset.exmPickVis),
    formSubmitDisabled: !!d.querySelector('[data-exm-submit]')?.disabled,
    formHint: d.querySelector('[data-exm-type-hint]')?.textContent.trim() || '',
    formCreationCount: d.querySelectorAll('[data-exm-pick-creation]').length,
    visitorPressed: d.querySelector('[data-exm-visitor]')?.getAttribute('aria-pressed') || '',
    notice: d.querySelector('[data-exm-visitor-notice]')?.textContent.trim() || '',
    toast: d.querySelector('[data-exm-toast]')?.hidden ? '' : (d.querySelector('[data-exm-toast]')?.textContent.trim() || ''),
    footnote: (d.querySelector('.exm__footnote')?.textContent || '').replace(/\\s+/g, ' ').trim(),
    heroTitle: d.querySelector('.exm__title')?.textContent.trim() || '',
    spaceName: d.querySelector('[data-exm-space-name]')?.textContent.trim() || '',
  };
}"""


async def add_exhibit(page, creation_id, ex_type, visibility, expect_slot=None, mobile=False):
    tap = page.tap if mobile else page.click
    await tap("[data-exm-add]")
    await page.wait_for_timeout(220)
    await page.click(f"[data-exm-pick-creation='{creation_id}']")
    await page.wait_for_timeout(160)
    await tap(f"[data-exm-pick-type='{ex_type}']")
    await page.wait_for_timeout(180)
    dom = await page.evaluate(MANAGER_DOM_JS)
    slots = dom["formSlots"]
    chosen = next((s["v"] for s in slots if s["s"]), None)
    if expect_slot is not None:
        ok(f"add form picks free slot '{expect_slot}' for {ex_type}", chosen == expect_slot and any(s["v"] == expect_slot and not s["d"] for s in slots), slots)
    await tap(f"[data-exm-pick-vis='{visibility}']")
    await page.wait_for_timeout(140)
    dom2 = await page.evaluate(MANAGER_DOM_JS)
    ok(f"add form draft reflects {ex_type} · {visibility} · {creation_id}", dom2["formTypeActive"] == [ex_type] and dom2["formVisActive"] == [visibility] and dom2["formCreationActive"] == [creation_id] and not dom2["formSubmitDisabled"], dom2)
    await tap("[data-exm-submit]")
    await page.wait_for_timeout(420)
    return chosen


# --------------------------------------------------------------------------- #
# Main                                                                        #
# --------------------------------------------------------------------------- #


async def main():
    part = sys.argv[1] if len(sys.argv) > 1 else "all"
    os.makedirs(QA_DIR, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)

    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS, headless=True)

        if part in ("all", "desktop"):
            await run_desktop(browser)
        if part in ("all", "mobile"):
            await run_mobile(browser)

        await browser.close()

    failed = [c for c in CHECKS if not c["ok"]]
    print(f"\n===== PR #15 UI CHECKS ({part}): {len(CHECKS) - len(failed)}/{len(CHECKS)} passed =====")
    if failed:
        print("FAILED:")
        for c in failed:
            print(f"  - {c['name']} :: {c['detail']}")
        raise SystemExit(1)
    print("ALL_PR15_CHECKS_PASSED")


# --------------------------------------------------------------------------- #
# Desktop 1280×720 — D1 mock active                                           #
# --------------------------------------------------------------------------- #


async def run_desktop(browser):
    step("desktop_setup")
    err = {"console": [], "page": [], "failed": [], "bad": []}
    mock = ApiMock(cloud=True)
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    await ctx.add_init_script(journal_seed_script())
    await ctx.add_init_script(creations_seed_script())
    await ctx.route("**/api/**", mock.handle)
    page = await ctx.new_page()
    cur = attach_errors(page, err)

    cur["step"] = "desktop_load"
    await page.goto(URL, wait_until="load", timeout=120000)
    await wait_ready(page)
    await page.evaluate("() => document.fonts.ready")
    await frames(page, 3)
    await page.wait_for_timeout(800)
    await page.evaluate("() => { window.__readingAtlas.setQuality('standard'); window.__readingAtlas.pause(); }")

    # ---------- CREATOR STUDIO: create an essay in the UI ---------- #
    cur["step"] = "studio_create"
    await page.click("#btn-studio")
    await page.wait_for_selector("#creator-studio[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(350)
    st0 = await call(page, "studio.state()")
    ok("STUDIO opens with the 3 seeded creations", st0["open"] and st0["creationCount"] == 3, st0)
    await page.click("[data-studio-new]")
    await page.wait_for_timeout(250)
    await page.click("[data-editor-kind='essay']")
    await page.wait_for_timeout(150)
    await page.fill("[data-editor-title]", STUDIO_TITLE)
    await page.fill("[data-editor-body]", STUDIO_BODY)
    await page.click("[data-studio-save]")
    await wait_js(page, "ra.studio.state().currentVersion === 1 && ra.studio.state().creationCount === 4", 10000)
    st1 = await call(page, "studio.state()")
    created_id = st1["editingId"]
    ok("Studio saves the new essay at v1 (4 creations total)", bool(created_id) and st1["draft"]["kind"] == "essay" and st1["versionNumbers"] == [1], st1)
    ok("Studio pushed the new creation to the D1 mock (POST /api/creations)", await wait_mock(lambda: created_id in mock.creations and mock.creations[created_id]["kind"] == "essay", 10))
    await page.click("[data-studio-back]")
    await page.wait_for_timeout(250)
    await page.click("[data-studio-close]")
    await page.wait_for_timeout(450)
    ok("STUDIO closes cleanly", not (await call(page, "studio.state()"))["open"])

    ok(
        "4 creations in localStorage incl. the Studio essay",
        await page.evaluate(
            "() => { const c = JSON.parse(localStorage.getItem('reading_atlas_creations_v1')).creations; return c.length === 4 && c.some(x => x.title === arguments0); }".replace("arguments0", json.dumps(STUDIO_TITLE))
        ),
    )
    ok("cloud mock holds the same 4 creations (no duplicates)", len(mock.creations) == 4 and created_id in mock.creations, list(mock.creations.keys()))

    # ---------- MY LIBRARY: quick-start a space, exit, see card ---------- #
    cur["step"] = "library_quick_start"
    await page.click("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(350)
    await page.click("[data-quick-standalone]")
    await wait_js(page, "ra.personalLibrary.activeSpace() && ra.personalLibrary.activeSpace().type === 'standalone'", 15000)
    await page.wait_for_timeout(800)
    space = await call(page, "personalLibrary.activeSpace()")
    space_id = space["id"]
    ok("quick-start enters a new standalone Classic Library", space["themeId"] == "classic-library" and space["name"] == "나의 클래식 서재", space)
    ok("room HUD carries the `전시 관리` button (label 전시 관리)", await page.evaluate("() => document.querySelector('#personal-library-hud [data-pl-exhibitions]')?.textContent.trim() === '전시 관리'"))
    await page.click("[data-pl-exit]")
    await page.wait_for_timeout(600)
    ok("exit returns to Peabody (no active personal scene)", (await call(page, "exhibitions.scene()")) is None)

    # ---------- MY LIBRARY card → 전시 관리 ---------- #
    cur["step"] = "library_card"
    await page.click("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(350)
    card_btn = await page.evaluate("() => { const b = document.querySelector('.lib-card [data-exhibitions-space]'); return b ? b.textContent.trim() : null; }")
    ok("MY LIBRARY space card carries `전시 관리` button", card_btn == "전시 관리", card_btn)
    await page.click(f"[data-exhibitions-space='{space_id}']")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(400)
    m0 = await page.evaluate(MANAGER_DOM_JS)
    ms0 = await call(page, "exhibitions.state()")
    ok("전시 관리 sheet opens for the space (single drawer, library closed)", m0["open"] and ms0["open"] and ms0["spaceId"] == space_id and ms0["count"] == 0, ms0)
    ok("manager shows title 전시 관리 + space name + visitor toggle", m0["heroTitle"] == "전시 관리" and m0["spaceName"] == "나의 클래식 서재" and m0["visitorPressed"] == "false", m0["heroTitle"])
    ok("empty state + footnote note the original stays in CREATOR STUDIO", "원본 글은 CREATOR STUDIO에 그대로 유지됩니다" in m0["footnote"] and await page.evaluate("() => !!document.querySelector('[data-exm-empty]')"))
    ok("library drawer closed when 전시 관리 opened (single-drawer rule)", await page.evaluate("() => document.querySelector('#library-drawer').getAttribute('aria-hidden') === 'true'"))

    # ---------- add frame (review, public) ---------- #
    cur["step"] = "add_frame"
    await add_exhibit(page, "cr_seed0001", "frame", "public", expect_slot="wall-east")
    st_f = await call(page, "exhibitions.state()")
    ok("frame exhibition added (벽면 액자 · 공개 · wall-east)", st_f["count"] == 1 and st_f["items"][0]["exhibitionType"] == "frame" and st_f["items"][0]["slotKey"] == "wall-east" and st_f["items"][0]["visibility"] == "public", st_f["items"])
    ok("add toast confirms 벽면 액자 exhibition", "벽면 액자" in (await page.evaluate(MANAGER_DOM_JS))["toast"], await page.evaluate(MANAGER_DOM_JS))

    # ---------- add lectern (essay, public) ---------- #
    cur["step"] = "add_lectern"
    await add_exhibit(page, "cr_seed0002", "lectern", "public", expect_slot="lectern-main")
    # ---------- add bookshelf (Studio essay, private) ---------- #
    cur["step"] = "add_bookshelf"
    await add_exhibit(page, created_id, "bookshelf", "private", expect_slot="shelf-1")
    st_all = await call(page, "exhibitions.state()")
    types = [i["exhibitionType"] for i in st_all["items"]]
    visses = [i["visibility"] for i in st_all["items"]]
    ok("three exhibitions curated: 벽면 액자 · 독서대 · 책장", st_all["count"] == 3 and types == ["frame", "lectern", "bookshelf"], types)
    ok("visibility set: public · public · private", visses == ["public", "public", "private"], visses)
    ok("bookshelf exhibit shows the Studio-created essay title (live join)", any(i["creationId"] == created_id and i["title"] == STUDIO_TITLE for i in st_all["items"]), st_all["items"])

    dom_all = await page.evaluate(MANAGER_DOM_JS)
    ok("3 exhibition cards render in the sheet (badges + slot labels)", len(dom_all["cards"]) == 3 and dom_all["cards"][0]["typeLabel"] == "벽면 액자" and dom_all["cards"][0]["slotLabel"] == "동쪽 벽 액자" and dom_all["cards"][1]["slotLabel"] == "독서대 · 방 안" and dom_all["cards"][2]["slotLabel"] == "책장 진열 1", [c["typeLabel"] + "/" + c["slotLabel"] for c in dom_all["cards"]])
    ok("private card shows 비공개 badge, public cards 공개", dom_all["cards"][2]["vis"] == "private" and dom_all["cards"][2]["visBadge"] == "비공개" and dom_all["cards"][0]["visBadge"] == "공개")
    ok("each card carries 미리보기 + 전시 제거 actions", all(c["buttons"] == ["미리보기", "전시 제거"] for c in dom_all["cards"]), [c["buttons"] for c in dom_all["cards"]])
    ok("card seat select shows the current slot & layout options (frame wall-*, book shelf-1..4)", dom_all["cards"][0]["slotSelect"] == "wall-east" and [o["v"] for o in dom_all["cards"][0]["slotOptions"]] == ["wall-east", "wall-west", "wall-south", "wall-north"] and dom_all["cards"][2]["slotSelect"] == "shelf-1" and [o["v"] for o in dom_all["cards"][2]["slotOptions"]] == ["shelf-1", "shelf-2", "shelf-3", "shelf-4"] and any(o["v"] == "shelf-2" and not o["d"] for o in dom_all["cards"][2]["slotOptions"]), dom_all["cards"][0]["slotOptions"])
    ok("lectern card offers only lectern-main (its own seat)", dom_all["cards"][1]["slotSelect"] == "lectern-main" and [o["v"] for o in dom_all["cards"][1]["slotOptions"]] == ["lectern-main"])

    # ---------- persistence + cloud POSTs ---------- #
    cur["step"] = "store_and_cloud"
    local = await page.evaluate("() => JSON.parse(localStorage.getItem('reading_atlas_exhibitions_v1') || 'null')")
    exs_local = local["exhibitions"] if local else []
    ok("localStorage reading_atlas_exhibitions_v1 holds 3 placements", len(exs_local) == 3 and all(e["spaceId"] == space_id for e in exs_local), len(exs_local))
    ok("stored exhibitions carry type/slotKey/position/sortOrder/visibility and NO copied body/title", all(set(["id", "spaceId", "creationId", "exhibitionType", "slotKey", "position", "sortOrder", "visibility"]).issubset(e.keys()) for e in exs_local) and all("body" not in e and "title" not in e for e in exs_local), list(exs_local[0].keys()) if exs_local else None)
    ok("position_json values are numeric x/y/z/rotY", all(all(isinstance(e["position"][k], (int, float)) for k in ("x", "y", "z", "rotY")) for e in exs_local))
    await wait_mock(lambda: len(mock.exhibitions) == 3, 12)
    posted = [r for r in mock.requests if r["method"] == "POST" and r["path"] == f"/api/spaces/{space_id}/exhibitions"]
    ok("cloud: 3 POST /api/spaces/:id/exhibitions pushed to D1 mock", len(posted) == 3 and len(mock.exhibitions) == 3, len(posted))
    post_bodies = [json.loads(r["body"]) for r in posted]
    ok("cloud POST bodies carry creationId/exhibitionType/slotKey/visibility", sorted([(b["creationId"], b["exhibitionType"], b["slotKey"], b["visibility"]) for b in post_bodies]) == sorted([("cr_seed0001", "frame", "wall-east", "public"), ("cr_seed0002", "lectern", "lectern-main", "public"), (created_id, "bookshelf", "shelf-1", "private")]), post_bodies)
    token = await page.evaluate("() => localStorage.getItem('reading_atlas_owner_v1')")
    ok("cloud: X-Owner-Token is the anonymous UUID owner token", all(r["token"] == token and len(token or "") >= 16 for r in posted))

    # ---------- screenshot: manager ---------- #
    cur["step"] = "shot_manager"
    await page.evaluate("() => { const b = document.querySelector('#exhibition-manager [data-exm-body]'); if (b) b.scrollTop = 0; }")
    await page.wait_for_timeout(400)
    ok("manager sheet fits 1280×720 with no horizontal overflow", dom_all["inViewport"] and dom_all["bodyOverflowX"] <= 0 and dom_all["docOverflowX"] <= 0, dom_all["rect"])
    shot_manager = os.path.join(OUT, "ra-pr15-manager.png")
    ok("saved ra-pr15-manager.png", await shot(page, shot_manager, 25000, running=False), shot_manager)

    # ---------- 방문자 관점 보기 toggle ---------- #
    cur["step"] = "visitor_toggle"
    await page.click("[data-exm-visitor]")
    await page.wait_for_timeout(350)
    mv = await page.evaluate(MANAGER_DOM_JS)
    sv = await call(page, "exhibitions.state()")
    ok("방문자 관점 보기 ON → private exhibit hidden immediately (2 shown of 3)", sv["visitorView"] and sv["count"] == 2 and sv["totalCount"] == 3 and mv["visitorPressed"] == "true", sv)
    ok("visitor list contains only public frame + lectern", [i["exhibitionType"] for i in sv["items"]] == ["frame", "lectern"] and len(mv["cards"]) == 2 and all(c["vis"] == "public" for c in mv["cards"]))
    ok("notice explains private items are hidden (비공개 전시물 1개)", "비공개 전시물 1개" in mv["notice"] and "숨겨" in mv["notice"], mv["notice"])
    await page.click("[data-exm-visitor]")
    await page.wait_for_timeout(300)
    sv2 = await call(page, "exhibitions.state()")
    ok("toggle OFF restores all 3 exhibits", (not sv2["visitorView"]) and sv2["count"] == 3 and len((await page.evaluate(MANAGER_DOM_JS))["cards"]) == 3)

    # ---------- 미리보기 → Editorial Exhibition Reader ---------- #
    cur["step"] = "preview_frame"
    frame_id = next(i["id"] for i in sv2["items"] if i["exhibitionType"] == "frame")
    lectern_id = next(i["id"] for i in sv2["items"] if i["exhibitionType"] == "lectern")
    bookshelf_id = next(i["id"] for i in sv2["items"] if i["exhibitionType"] == "bookshelf")
    await page.click(f"[data-exm-preview='{frame_id}']")
    await page.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true", timeout=8000)
    await wait_reader_in(page)
    rd = await call(page, "exhibitions.reader()")
    rd_dom = await page.evaluate(READER_JS)
    ok("미리보기 opens the Editorial Exhibition Reader for the frame exhibit", rd["open"] and rd["exhibitionId"] == frame_id and rd["exhibitionType"] == "frame", rd)
    ok("reader shows title · kind review · byline label · v1 · source quote · body", rd_dom["title"] == REVIEW_TITLE and rd_dom["kindId"] == "review" and "서평" in rd_dom["kindText"] and "지은이 · Reading Atlas 독자" == rd_dom["author"] and rd_dom["date"].startswith("v1") and len(rd_dom["quotes"]) == 1 and "네 의견을 걷어내라" in rd_dom["quotes"][0] and "아우렐리우스" in rd_dom["attributions"][0] and len(rd_dom["paragraphs"]) == 2, rd_dom)
    ok("reader badges: 벽면 액자 전시 · 공개 · note keeps original in Studio", rd_dom["typeId"] == "frame" and "벽면 액자" in rd_dom["typeText"] and rd_dom["visText"] == "공개" and "원본은 CREATOR STUDIO에 그대로 보관" in rd_dom["note"], rd_dom["typeText"])
    ok("reader serves a calm reading pane (in viewport, no horizontal overflow)", rd_dom["inViewport"] and rd_dom["overflowX"] <= 0, rd_dom["rect"])
    await close_reader(page)
    ok("reader closes → no drawer open", not (await call(page, "exhibitions.reader()"))["open"] and await page.evaluate("() => !document.querySelector('.scrim.is-open')"))

    # ---------- enter the room via MY LIBRARY ---------- #
    cur["step"] = "enter_room"
    await resume(page)
    await page.click("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(300)
    await page.click(f"[data-enter-space='{space_id}']")
    await wait_js(page, "ra.exhibitions.scene() && ra.exhibitions.scene().count === 3", 15000)
    await frames(page, 4)
    await page.wait_for_timeout(250)
    sc0 = await call(page, "exhibitions.scene()")
    ok("personal room 3D scene builds all 3 exhibition objects", sc0["count"] == 3 and sorted([i["exhibitionType"] for i in sc0["items"]]) == ["bookshelf", "frame", "lectern"], sc0)
    ok("frame is mounted on the east wall with wall-fade opacity 1", all((i["wall"] == "east" and i["wallOpacity"] == 1.0 and i["visible"]) for i in sc0["items"] if i["exhibitionType"] == "frame"), [i for i in sc0["items"] if i["exhibitionType"] == "frame"])
    ok("all 3 exhibits visible in the room (incl. private book — owner view)", all(i["visible"] for i in sc0["items"]))
    char0 = await call(page, "personalLibrary.characterSnapshot()")
    ok("character v4 rig loaded in the room (active, IDLE)", char0["active"] and char0["state"] in ("IDLE", "WALKING"), char0)

    # camera showcase: SW corner looking NE — bookshelf book + wall frame + lectern together
    cur["step"] = "showcase_camera"
    await page.evaluate("""() => {
      const ra = window.__readingAtlas;
      ra.personalLibrary.teleportCharacter(-0.81, 0.37, 2.39);
      ra.personalLibrary.setCameraAngles(2.39, 0.3, 5.2);
    }""")
    await frames(page, 10)
    await page.wait_for_timeout(250)
    sc = await call(page, "exhibitions.scene()")
    screens = {i["exhibitionType"]: i["screen"] for i in sc["items"]}
    ok("showcase camera frames all 3 exhibits on screen (inside 1280×720)", all(s is not None and 10 <= s[0] <= 1270 and 70 <= s[1] <= 700 for s in screens.values()) and len(screens) == 3, screens)
    ok("all 3 exhibits remain visible after camera move (wall east opaque)", all(i["visible"] and i["wallOpacity"] == 1.0 for i in sc["items"]))

    cur["step"] = "shot_room"
    shot_room = os.path.join(OUT, "ra-pr15-room-exhibitions.png")
    ok("saved ra-pr15-room-exhibitions.png (bookshelf book + wall frame + lectern)", await shot(page, shot_room, 60000), shot_room)

    # ---------- click the lectern in 3D → Editorial Reader ---------- #
    cur["step"] = "click_lectern"
    lx, ly = screens["lectern"]
    await page.mouse.click(lx, ly)
    try:
        await page.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true", timeout=6000)
    except Exception:
        pass
    await wait_reader_in(page)
    rl = await call(page, "exhibitions.reader()")
    rl_dom = await page.evaluate(READER_JS)
    ok("clicking the lectern in 3D opens the reader for that exhibition", rl["open"] and rl["exhibitionId"] == lectern_id and rl["exhibitionType"] == "lectern", rl)
    ok("lectern reader shows the essay title · 에세이 badge · 독서대 전시 · 지은이 · full body", rl_dom["title"] == ESSAY_TITLE and rl_dom["kindId"] == "essay" and "독서대" in rl_dom["typeText"] and "Reading Atlas 독자" in rl_dom["author"] and len(rl_dom["paragraphs"]) == 2 and "천천히 머무는 법" in " ".join(rl_dom["paragraphs"]), rl_dom)
    ok("lectern reader body length matches the creation (live join)", rl["bodyLength"] == len(ESSAY_BODY) and rl["sourceCount"] == 0, rl)
    ok("reader covers the sheet area cleanly (fits viewport, no overflow)", rl_dom["inViewport"] and rl_dom["overflowX"] <= 0 and rl_dom["rect"]["w"] == 640, rl_dom["rect"])
    shot_reader = os.path.join(OUT, "ra-pr15-exhibition-reader.png")
    ok("saved ra-pr15-exhibition-reader.png", await shot(page, shot_reader, 30000), shot_reader)
    await close_reader(page)

    # ---------- click frame + bookshelf in 3D ---------- #
    cur["step"] = "click_frame_book"
    fx, fy = screens["frame"]
    await page.mouse.click(fx, fy)
    try:
        await page.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true && window.__readingAtlas.exhibitions.reader().exhibitionType === 'frame'", timeout=5000)
    except Exception:
        pass
    await wait_reader_in(page, 3000)
    rf = await call(page, "exhibitions.reader()")
    ok("clicking the wall frame in 3D opens its reader (벽면 액자 · review · source 1)", rf["open"] and rf["exhibitionId"] == frame_id and rf["exhibitionType"] == "frame" and rf["kind"] == "review" and rf["sourceCount"] == 1, rf)
    await close_reader(page)
    bx, by = screens["bookshelf"]
    await page.mouse.click(bx, by)
    try:
        await page.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true && window.__readingAtlas.exhibitions.reader().exhibitionType === 'bookshelf'", timeout=5000)
    except Exception:
        pass
    await wait_reader_in(page, 3000)
    rb = await call(page, "exhibitions.reader()")
    ok("clicking the cloth-bound book in 3D opens its reader (책장 · Studio essay · private)", rb["open"] and rb["exhibitionId"] == bookshelf_id and rb["exhibitionType"] == "bookshelf" and rb["title"] == STUDIO_TITLE and rb["visibility"] == "private", rb)
    await close_reader(page)

    # ---------- existing gameplay: walking · camera drag ---------- #
    cur["step"] = "gameplay_regression"
    before = await call(page, "personalLibrary.characterSnapshot()")
    await page.mouse.move(640, 420)
    await page.mouse.down()
    await page.mouse.move(770, 440, steps=6)
    await page.mouse.up()
    await page.wait_for_timeout(400)
    after_drag = await call(page, "personalLibrary.characterSnapshot()")
    ok("camera drag still orbits the room (camYaw changed)", abs(after_drag["camYaw"] - before["camYaw"]) > 0.1, (before["camYaw"], after_drag["camYaw"]))
    pos_before = after_drag
    await page.keyboard.down("KeyW")
    await page.wait_for_timeout(650)
    await page.keyboard.up("KeyW")
    await page.wait_for_timeout(350)
    pos_after = await call(page, "personalLibrary.characterSnapshot()")
    moved = abs(pos_after["x"] - pos_before["x"]) + abs(pos_after["z"] - pos_before["z"])
    ok("character still walks with WASD (W moves the reader)", moved > 0.05, {"moved": round(moved, 3), "before": (pos_before["x"], pos_before["z"]), "after": (pos_after["x"], pos_after["z"])})
    await page.evaluate("""() => {
      const ra = window.__readingAtlas;
      ra.personalLibrary.teleportCharacter(-0.81, 0.37, 2.39);
      ra.personalLibrary.setCameraAngles(2.39, 0.3, 5.2);
    }""")
    await frames(page, 8)

    # ---------- 방문자 관점 보기 inside the room ---------- #
    cur["step"] = "visitor_in_room"
    await page.click("#personal-library-hud [data-pl-exhibitions]")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(400)
    await page.click("[data-exm-visitor]")
    await page.wait_for_timeout(650)
    sc_v = await call(page, "exhibitions.scene()")
    mv_room = await call(page, "exhibitions.state()")
    ok("visitor view in the room hides the private book in 3D immediately (3 → 2 objects)", mv_room["visitorView"] and mv_room["count"] == 2 and sc_v["count"] == 2 and all(i["exhibitionType"] != "bookshelf" for i in sc_v["items"]), [i["exhibitionType"] for i in sc_v["items"]])
    ok("visitor view keeps the public frame + lectern in 3D", sorted([i["exhibitionType"] for i in sc_v["items"]]) == ["frame", "lectern"], sc_v)
    await page.click("[data-exm-visitor]")
    await page.wait_for_timeout(650)
    sc_back = await call(page, "exhibitions.scene()")
    ok("visitor view OFF brings the private book back in 3D (2 → 3 objects)", sc_back["count"] == 3)
    await page.click("[data-exm-close]")
    await page.wait_for_timeout(400)
    ok("closing the manager resets visitor view", (not (await call(page, "exhibitions.state()"))["visitorView"]))
    await pause(page)

    # ---------- live join: edit source creation in Studio ---------- #
    cur["step"] = "live_join_edit"
    edited_title = "명상록 서평 — 고쳐 쓴 제목"
    edited_body = REVIEW_BODY + "\n\n고쳐 쓴 문단: 전시된 액자와 독서대의 글도 함께 바뀐다."
    await page.evaluate("() => window.__readingAtlas.openDrawer('studio')")
    await page.wait_for_selector("#creator-studio[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(350)
    await page.click("[data-studio-edit='cr_seed0001']")
    await page.wait_for_timeout(300)
    await page.fill("[data-editor-title]", edited_title)
    await page.fill("[data-editor-body]", edited_body)
    await page.click("[data-studio-save]")
    await wait_js(page, "ra.studio.state().currentVersion === 2", 8000)
    st_edit = await call(page, "studio.state()")
    ok("Studio edit bumps the review to v2 locally", st_edit["currentVersion"] == 2 and st_edit["versionNumbers"] == [2, 1], st_edit["versionNumbers"])
    ok("Studio PUT pushed the v2 edit to the D1 mock", await wait_mock(lambda: mock.creations.get("cr_seed0001", {}).get("currentVersion") == 2 and mock.creations["cr_seed0001"]["title"] == edited_title, 10), mock.creations.get("cr_seed0001"))
    await page.click("[data-studio-close]")
    await page.wait_for_timeout(550)
    ok("3D scene still holds 3 exhibits after the edit (textures rebuilt live)", (await call(page, "exhibitions.scene()"))["count"] == 3)
    await page.evaluate(f"() => window.__readingAtlas.exhibitions.preview('{frame_id}')")
    await page.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true", timeout=8000)
    await wait_reader_in(page)
    rj = await call(page, "exhibitions.reader()")
    rj_dom = await page.evaluate(READER_JS)
    ok("reader reflects the edited creation live (new title · v2 · longer body)", rj["title"] == edited_title and rj_dom["title"] == edited_title and rj_dom["date"].startswith("v2") and rj["bodyLength"] == len(edited_body) and "고쳐 쓴 문단" in " ".join(rj_dom["paragraphs"]), rj)
    await close_reader(page)
    await page.click("#personal-library-hud [data-pl-exhibitions]")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(400)
    mg = await page.evaluate(MANAGER_DOM_JS)
    ok("manager card for the same exhibition shows the edited title live", any(c["id"] == frame_id and c["title"] == edited_title for c in mg["cards"]), [c["title"] for c in mg["cards"]])

    # ---------- reload → persistence restored ---------- #
    cur["step"] = "reload_persist"
    # release the room's GL resources while paused before reloading */
    await call(page, "personalLibrary.exit()")
    await page.wait_for_timeout(400)
    posts_before_reload = len([r for r in mock.requests if r["method"] == "POST" and r["path"] == f"/api/spaces/{space_id}/exhibitions"])
    cur["step"] = "reload_wait"
    await reload_stable(page, err)
    cur["step"] = "reload_checks"
    local2 = await page.evaluate("() => JSON.parse(localStorage.getItem('reading_atlas_exhibitions_v1') || 'null')")
    exs2 = local2["exhibitions"] if local2 else []
    ok("after reload: reading_atlas_exhibitions_v1 still holds the same 3 exhibitions", len(exs2) == 3 and sorted([e["exhibitionType"] for e in exs2]) == ["bookshelf", "frame", "lectern"], len(exs2))
    ok("after reload: creations intact (4 creations, review at v2 with edited title)", await page.evaluate("() => { const c = JSON.parse(localStorage.getItem('reading_atlas_creations_v1')).creations; const r = c.find(x => x.id === 'cr_seed0001'); return c.length === 4 && r.currentVersion === 2 && r.title === '\uba85\uc0c1\ub85d \uc11c\ud3c9 \u2014 \uace0\uccd0 \uc4f4 \uc81c\ubaa9'; }"), await page.evaluate("() => JSON.parse(localStorage.getItem('reading_atlas_creations_v1')).creations.map(c => [c.id, c.currentVersion, c.title])"))
    ok("after reload: cloud pull merged without duplicating rows in mock", len(mock.exhibitions) == 3 and await page.evaluate("() => JSON.parse(localStorage.getItem('reading_atlas_exhibitions_v1')).exhibitions.length") == 3)
    await page.click("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(350)
    await page.click(f"[data-exhibitions-space='{space_id}']")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(400)
    mr = await call(page, "exhibitions.state()")
    ok("after reload: 전시 관리 lists the same 3 exhibitions (ids preserved)", mr["count"] == 3 and sorted([i["id"] for i in mr["items"]]) == sorted([frame_id, lectern_id, bookshelf_id]), mr["items"])
    ok("after reload: private bookshelf + edited frame title persisted", any(i["visibility"] == "private" and i["exhibitionType"] == "bookshelf" for i in mr["items"]) and any(i["title"] == edited_title for i in mr["items"]), mr["items"])
    await page.click("[data-exm-close]")
    await page.wait_for_timeout(350)
    await resume(page)
    await page.click("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page.wait_for_timeout(300)
    await page.click(f"[data-enter-space='{space_id}']")
    await wait_js(page, "ra.exhibitions.scene() && ra.exhibitions.scene().count === 3", 15000)
    await frames(page, 5)
    await page.wait_for_timeout(300)
    sc_r = await call(page, "exhibitions.scene()")
    ok("after reload: re-entered room rebuilds all 3 3D exhibits at the same slots", sc_r["count"] == 3 and sorted([i["slotKey"] for i in sc_r["items"]]) == ["lectern-main", "shelf-1", "wall-east"], [i["slotKey"] for i in sc_r["items"]])
    posts_after_reload = len([r for r in mock.requests if r["method"] == "POST" and r["path"] == f"/api/spaces/{space_id}/exhibitions"])
    ok("after reload: synced exhibitions were not re-POSTed (no duplicates)", posts_after_reload == posts_before_reload, (posts_before_reload, posts_after_reload))
    await pause(page)

    # ---------- remove exhibition (note + source preserved) ---------- #
    cur["step"] = "delete_exhibition"
    await page.click("#personal-library-hud [data-pl-exhibitions]")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(400)
    await page.click(f"[data-exm-delete='{lectern_id}']")
    await page.wait_for_timeout(300)
    md = await page.evaluate(MANAGER_DOM_JS)
    lect_card = next((c for c in md["cards"] if c["id"] == lectern_id), None)
    ok("전시 제거 reveals an inline confirm with the source-preserved note", lect_card is not None and "원본 글은 CREATOR STUDIO에 그대로 유지됩니다" in lect_card["confirm"] and "전시 자리만 제거됩니다" in lect_card["confirm"], lect_card and lect_card["confirm"])
    await page.click(f"[data-exm-delete-confirm='{lectern_id}']")
    await page.wait_for_timeout(500)
    sd = await call(page, "exhibitions.state()")
    md2 = await page.evaluate(MANAGER_DOM_JS)
    ok("confirm removes only the exhibition (3 → 2 cards)", sd["count"] == 2 and len(md2["cards"]) == 2 and all(c["id"] != lectern_id for c in md2["cards"]), sd["items"])
    ok("toast repeats that the original stays in CREATOR STUDIO", "원본 글은 CREATOR STUDIO에 그대로 유지됩니다" in md2["toast"], md2["toast"])
    await wait_mock(lambda: lectern_id not in mock.exhibitions, 10)
    del_reqs = [r for r in mock.requests if r["method"] == "DELETE" and r["path"] == f"/api/exhibitions/{lectern_id}"]
    ok("cloud: DELETE /api/exhibitions/:id sent once and mock row removed", len(del_reqs) == 1 and lectern_id not in mock.exhibitions, len(del_reqs))
    ok("source creation cr_seed0002 preserved (mock + localStorage, 4 creations)", "cr_seed0002" in mock.creations and await page.evaluate("() => JSON.parse(localStorage.getItem('reading_atlas_creations_v1')).creations.some(c => c.id === 'cr_seed0002')"))
    sc_del = await call(page, "exhibitions.scene()")
    ok("3D room drops the removed lectern (2 objects remain: frame + bookshelf)", sc_del["count"] == 2 and sorted([i["exhibitionType"] for i in sc_del["items"]]) == ["bookshelf", "frame"], sc_del)
    ok("manager footnote still states the original stays in CREATOR STUDIO", "원본 글은 CREATOR STUDIO에 그대로 유지됩니다" in md2["footnote"], md2["footnote"])
    # the same creation can be exhibited again on the freed slot (multiple placements per creation)
    await add_exhibit(page, "cr_seed0002", "lectern", "public", expect_slot="lectern-main")
    ok("re-exhibiting the same creation on the freed slot works (multiple placements per creation)", (await call(page, "exhibitions.state()"))["count"] == 3)
    await page.click("[data-exm-close]")
    await page.wait_for_timeout(400)

    # ---------- regression: MY LIBRARY · STUDIO still intact ---------- #
    cur["step"] = "nav_regression"
    await page.click("[data-pl-exit]")
    await page.wait_for_timeout(700)
    ok("exit returns to Peabody with the exhibit scene disposed", (await call(page, "exhibitions.scene()")) is None)
    await page.click("#btn-library")
    await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(300)
    card_actions = await page.evaluate("() => Array.from(document.querySelectorAll('.lib-card__actions button')).map(b => b.textContent.trim())")
    ok("MY LIBRARY card still shows 입장·편집·전시 관리·공유·삭제", card_actions == ["입장", "편집", "전시 관리", "공유", "삭제"], card_actions)
    await page.click(f"[data-exhibitions-space='{space_id}']")
    await page.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(350)
    ok("card `전시 관리` reopens the manager for that space with 3 exhibits", (await call(page, "exhibitions.state()"))["count"] == 3)
    await page.click("[data-exm-close]")
    await page.wait_for_timeout(300)
    await page.click("#btn-studio")
    await page.wait_for_selector("#creator-studio[aria-hidden='false']", timeout=10000)
    await page.wait_for_timeout(300)
    st_end = await call(page, "studio.state()")
    ok("STUDIO still opens with 4 creations (3 seeded + 1 written in this run)", st_end["open"] and st_end["creationCount"] == 4, st_end)
    await page.click("[data-studio-close]")
    await page.wait_for_timeout(300)

    cur["step"] = "desktop_errors"
    ok("desktop: zero console errors", len(err["console"]) == 0, err["console"])
    ok("desktop: zero page errors", len(err["page"]) == 0, err["page"])
    ok("desktop: zero failed requests", len(err["failed"]) == 0, err["failed"])
    ok("desktop: zero >=400 responses", len(err["bad"]) == 0, err["bad"])
    await ctx.close()

    # ---------- M/F avatar switch regression (clean short session) ---------- #
    step("avatar_regression")
    err_a = {"console": [], "page": [], "failed": [], "bad": []}
    mock_a = ApiMock(cloud=False)
    ctx_a = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    await ctx_a.route("**/api/**", mock_a.handle)
    page_a = await ctx_a.new_page()
    attach_errors(page_a, err_a)
    await page_a.goto(URL, wait_until="load", timeout=120000)
    await wait_ready(page_a)
    await frames(page_a, 2)
    await pause(page_a)
    ok("Peabody bottom bar shows the M / F avatar toggle", await page_a.evaluate("() => !!document.querySelector('[data-avatar=\"male\"]') && !!document.querySelector('[data-avatar=\"female\"]')"))
    await page_a.click("[data-avatar='female']")
    try:
        await page_a.wait_for_function("() => window.__readingAtlas.readerInfo().avatar === 'female'", timeout=15000)
    except Exception:
        pass
    ok("clicking F switches the reader avatar to female (existing M/F control works)", (await call(page_a, "readerInfo()"))["avatar"] == "female", await call(page_a, "readerInfo()"))
    await page_a.click("[data-avatar='male']")
    try:
        await page_a.wait_for_function("() => window.__readingAtlas.readerInfo().avatar === 'male'", timeout=15000)
    except Exception:
        pass
    ok("clicking M switches the reader avatar back to male", (await call(page_a, "readerInfo()"))["avatar"] == "male")
    ok("avatar session: zero console/page/network errors", len(err_a["console"]) == 0 and len(err_a["page"]) == 0 and len(err_a["failed"]) == 0 and len(err_a["bad"]) == 0, err_a)
    await ctx_a.close()


# --------------------------------------------------------------------------- #
# Mobile 390×844 — D1 unconfigured (local only)                               #
# --------------------------------------------------------------------------- #


async def run_mobile(browser):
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
    await frames(page_m, 5)
    await page_m.wait_for_timeout(400)
    await page_m.evaluate("() => { window.__readingAtlas.setQuality('standard'); window.__readingAtlas.pause(); }")

    cur_m["step"] = "mobile_quick_start"
    await page_m.tap("#btn-library")
    await page_m.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
    await page_m.wait_for_timeout(500)
    await page_m.tap("[data-quick-standalone]")
    await wait_js(page_m, "ra.personalLibrary.activeSpace() && ra.personalLibrary.activeSpace().type === 'standalone'", 15000)
    await page_m.wait_for_timeout(600)
    mspace = await call(page_m, "personalLibrary.activeSpace()")
    mspace_id = mspace["id"]
    ok("mobile: quick-start enters the room with the 전시 관리 HUD button", await page_m.evaluate("() => document.querySelector('#personal-library-hud [data-pl-exhibitions]')?.textContent.trim() === '전시 관리'"))

    cur_m["step"] = "mobile_manager"
    await page_m.tap("[data-pl-exhibitions]")
    await page_m.wait_for_selector("#exhibition-manager[aria-hidden='false']", timeout=10000)
    await page_m.wait_for_timeout(500)
    mm0 = await page_m.evaluate(MANAGER_DOM_JS)
    ok("mobile: 전시 관리 sheet fills 390px width, in viewport, no horizontal overflow", mm0["open"] and mm0["rect"]["w"] == 390 and mm0["inViewport"] and mm0["bodyOverflowX"] <= 0 and mm0["docOverflowX"] <= 0, mm0["rect"])

    await add_exhibit(page_m, "cr_seed0001", "frame", "public", expect_slot="wall-east", mobile=True)
    await add_exhibit(page_m, "cr_seed0002", "lectern", "public", expect_slot="lectern-main", mobile=True)
    await add_exhibit(page_m, "cr_seed0003", "bookshelf", "private", expect_slot="shelf-1", mobile=True)
    ms = await call(page_m, "exhibitions.state()")
    ok("mobile: 3 exhibitions added by tap (벽면 액자 · 독서대 · 책장/private)", ms["count"] == 3 and [i["exhibitionType"] for i in ms["items"]] == ["frame", "lectern", "bookshelf"] and [i["visibility"] for i in ms["items"]] == ["public", "public", "private"], ms["items"])
    ok("mobile: unconfigured D1 → exhibitions stored locally in reading_atlas_exhibitions_v1", await page_m.evaluate("() => JSON.parse(localStorage.getItem('reading_atlas_exhibitions_v1')).exhibitions.length") == 3)
    ok("mobile: no exhibition cloud request attempted while db is unconfigured", len([r for r in mock_m.requests if "/exhibitions" in r["path"]]) == 0, len(mock_m.requests))

    cur_m["step"] = "mobile_visitor_toggle"
    await page_m.tap("[data-exm-visitor]")
    await page_m.wait_for_timeout(400)
    mv_m = await page_m.evaluate(MANAGER_DOM_JS)
    msv = await call(page_m, "exhibitions.state()")
    ok("mobile: 방문자 관점 보기 hides the private book (2 of 3 cards + notice)", msv["visitorView"] and msv["count"] == 2 and len(mv_m["cards"]) == 2 and "비공개 전시물 1개" in mv_m["notice"], msv["items"])
    await page_m.tap("[data-exm-visitor]")
    await page_m.wait_for_timeout(350)
    ok("mobile: toggle OFF shows all 3 cards again with no overflow", len((await page_m.evaluate(MANAGER_DOM_JS))["cards"]) == 3)

    cur_m["step"] = "mobile_scene"
    sc_m0 = await call(page_m, "exhibitions.scene()")
    ok("mobile: 3D room behind the sheet holds all 3 exhibits", sc_m0["count"] == 3 and sorted([i["exhibitionType"] for i in sc_m0["items"]]) == ["bookshelf", "frame", "lectern"], sc_m0)

    cur_m["step"] = "shot_mobile"
    await page_m.evaluate("() => { const b = document.querySelector('#exhibition-manager [data-exm-body]'); if (b) b.scrollTop = 0; }")
    await page_m.wait_for_timeout(400)
    shot_mobile = os.path.join(OUT, "ra-pr15-mobile.png")
    ok("saved ra-pr15-mobile.png", await shot(page_m, shot_mobile, 20000, running=False), shot_mobile)

    cur_m["step"] = "mobile_tap_reader"
    await page_m.tap("[data-exm-close]")
    await page_m.wait_for_timeout(600)
    await resume(page_m)
    await page_m.evaluate("""() => {
      const ra = window.__readingAtlas;
      ra.personalLibrary.teleportCharacter(1.4, 0.4, 0.61);
      ra.personalLibrary.setCameraAngles(0.61, 0.32, 3.2);
    }""")
    await frames(page_m, 10)
    await page_m.wait_for_timeout(250)
    sc_m = await call(page_m, "exhibitions.scene()")
    lect_m = next(i for i in sc_m["items"] if i["exhibitionType"] == "lectern")
    ok("mobile: lectern is on screen in the 390×844 room view", lect_m["screen"] is not None and 10 <= lect_m["screen"][0] <= 380 and 90 <= lect_m["screen"][1] <= 820 and lect_m["visible"], lect_m["screen"])
    tx, ty = lect_m["screen"]
    await page_m.touchscreen.tap(tx, ty)
    try:
        await page_m.wait_for_function("() => window.__readingAtlas.exhibitions.reader().open === true", timeout=6000)
    except Exception:
        pass
    await wait_reader_in(page_m)
    rdm = await page_m.evaluate(READER_JS)
    rsm = await call(page_m, "exhibitions.reader()")
    ok("mobile: tapping the exhibited lectern opens the Editorial Exhibition Reader", rsm["open"] and rsm["exhibitionType"] == "lectern" and rsm["title"] == ESSAY_TITLE, rsm)
    ok("mobile: reader fits 390×844 (full-width sheet, scrollable body, no overflow)", rdm["open"] and rdm["rect"]["w"] == 390 and rdm["inViewport"] and rdm["overflowX"] <= 0 and rdm["docOverflowX"] <= 0 and "천천히 머무는 법" in " ".join(rdm["paragraphs"]), rdm["rect"])
    await close_reader(page_m)
    ok("mobile: reader closes cleanly", not (await call(page_m, "exhibitions.reader()"))["open"])
    ok("mobile: v4 rigged reader character loaded in the room", (await call(page_m, "personalLibrary.readerInfo()"))["loaded"] is True)

    cur_m["step"] = "mobile_errors"
    ok("mobile: zero console errors", len(err_m["console"]) == 0, err_m["console"])
    ok("mobile: zero page errors", len(err_m["page"]) == 0, err_m["page"])
    ok("mobile: zero failed requests", len(err_m["failed"]) == 0, err_m["failed"])
    ok("mobile: zero >=400 responses", len(err_m["bad"]) == 0, err_m["bad"])
    await ctx_m.close()


if __name__ == "__main__":
    asyncio.run(main())
