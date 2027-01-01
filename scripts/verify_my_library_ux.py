#!/usr/bin/env python3
"""PR #11 verification — MY LIBRARY first-run entry UX.

Single pass, desktop (1280x720) + mobile (390x844):

  * First run (0 spaces): editorial welcome card replaces the bare empty lists —
    3 REAL 3D theme preview thumbnails (public/data/theme-previews/*.webp),
    theme selection (emerald border) and the 1-tap quick-start buttons
    (클래식 서재 바로 만들기 / 공동 건물 개인 방 바로 만들기 / 직접 설정해서 만들기)
  * 1-tap standalone quick start: creates a starter space (default starter furniture),
    saves to reading_atlas_spaces_v1, enters it immediately
  * Returning list: space card shows the theme preview thumbnail
  * 1-tap shared-building room quick start: creates a 'room' that the BuildingRoomRegistry
    assigns to classic-hall (101), enters it immediately; exit returns to the corridor
  * Create form: visual thumbnail theme selector, selection carried through to creation
  * focus({ preventScroll: true }) intact: #app.scrollLeft === 0 throughout
  * 0 broken images, 0 console / page / network errors
  * Screenshots: /workspace/browser/ra-pr11-mylibrary-empty.png
                 /workspace/browser/ra-pr11-mylibrary-list.png
                 /workspace/browser/ra-pr11-mylibrary-mobile.png
"""
import asyncio
import functools
import http.server
import json
import os
import threading

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/syslib/root/usr/lib/x86_64-linux-gnu")
from playwright.async_api import async_playwright  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(REPO, "dist")
OUT = "/workspace/browser"
QA_DIR = "/workspace/work/reading-atlas-pr11-qa"
PORT = 4199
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

EXPECT_THEMES = ["CLASSIC LIBRARY", "COZY READING ROOM", "MODERN STUDY"]
EXPECT_FILES = ["classic-library.webp", "cozy-reading-room.webp", "modern-study.webp"]
EXPECT_ACTIONS = ["클래식 서재 바로 만들기", "공동 건물 개인 방 바로 만들기", "직접 설정해서 만들기"]
EXPECT_LEAD = "내 서재를 만들면 3D로 꾸미고, 책장에서 고전 28권을 바로 꺼내 읽을 수 있어요."

CURRENT = {"step": "init"}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=DIST))
threading.Thread(target=srv.serve_forever, daemon=True).start()

RES = {}


def step(label):
    CURRENT["step"] = label
    print("[step]", label, flush=True)


def attach_errors(page, err):
    def on_console(m):
        if m.type == "error":
            err["console"].append(f"[{CURRENT['step']}] {m.text[:300]}")
        elif m.type == "warning" and ("CONTEXT_LOST" in m.text or "context lost" in m.text.lower() or "WebGL" in m.text):
            err.setdefault("warnings", []).append(f"[{CURRENT['step']}] {m.text[:200]}")

    page.on("console", on_console)
    page.on("pageerror", lambda e: err["page"].append(f"[{CURRENT['step']}] {str(e)[:300]}"))
    page.on("requestfailed", lambda r: err["failed"].append(f"{r.method} {r.url} :: {r.failure}"))
    page.on("response", lambda r: err["bad"].append(f"{r.status} {r.url}") if r.status >= 400 else None)


async def call(page, expr):
    return await page.evaluate(f"() => window.__readingAtlas.{expr}")


async def wait_ready(page):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=240000)


async def frames(page, n):
    # PeabodyScene.waitFrames only advances while the render loop is running (resume()).
    await page.evaluate("(n) => window.__readingAtlas.waitFrames(n)", n)


async def wait_drawer_in(page, timeout=10000):
    """Wait until the MY LIBRARY drawer slide-in transition has actually finished."""
    await page.wait_for_function(
        """() => {
            const d = document.querySelector('#library-drawer');
            if (!d || !d.classList.contains('is-open') || d.getAttribute('aria-hidden') !== 'false') return false;
            const r = d.getBoundingClientRect();
            return r.right <= innerWidth + 1 && r.left >= innerWidth - r.width - 1;
        }""",
        timeout=timeout,
    )


async def img_report(page, selector):
    imgs = await page.evaluate(
        """(sel) => Array.from(document.querySelectorAll(sel)).map(i => ({
            src: i.getAttribute('src'), complete: i.complete, nw: i.naturalWidth, nh: i.naturalHeight,
            loading: i.getAttribute('loading') || ''
        }))""",
        selector,
    )
    broken = [i for i in imgs if not i["complete"] or i["nw"] <= 0]
    return {"count": len(imgs), "broken": broken, "all": imgs}


async def ensure_images_loaded(page, selector, timeout=15000):
    """Lazy images: scroll each into view until decoded, then wait until all are complete."""
    await page.evaluate(
        """async (sel) => {
            for (const img of document.querySelectorAll(sel)) {
                if (img.complete && img.naturalWidth > 0) continue;
                img.scrollIntoView({ block: 'center' });
                await new Promise(r => setTimeout(r, 250));
            }
        }""",
        selector,
    )
    await page.wait_for_function(
        """(sel) => Array.from(document.querySelectorAll(sel)).every(i => i.complete && i.naturalWidth > 0)""",
        arg=selector,
        timeout=timeout,
    )


async def app_state(page):
    return await page.evaluate(
        """() => {
            const drawer = document.querySelector('#library-drawer');
            const body = drawer.querySelector('.library-drawer__body');
            const app = document.getElementById('app');
            const d = drawer.getBoundingClientRect();
            return {
                open: drawer.classList.contains('is-open') && drawer.getAttribute('aria-hidden') === 'false',
                drawerOnScreen: d.left >= innerWidth - d.width - 1 && d.right <= innerWidth + 1,
                appScrollLeft: app.scrollLeft,
                docScrollLeft: document.documentElement.scrollLeft || document.body.scrollLeft || 0,
                docOverflowX: document.documentElement.scrollWidth - innerWidth,
                drawerOverflowX: drawer.scrollWidth - drawer.clientWidth,
                bodyOverflowX: body.scrollWidth - body.clientWidth,
                drawer: { x: Math.round(d.x), w: Math.round(d.width), h: Math.round(d.height) },
                drawerScrollTop: drawer.scrollTop,
                vw: innerWidth, vh: innerHeight
            };
        }"""
    )


async def welcome_state(page):
    return await page.evaluate(
        """() => {
            const w = document.querySelector('#library-drawer [data-lib-welcome]');
            if (!w) return { present: false };
            const cards = Array.from(w.querySelectorAll('[data-quick-theme-grid] .lib-theme-card'));
            const grid = w.querySelector('[data-quick-theme-grid]');
            const btns = Array.from(w.querySelectorAll('.lib-quick-actions .lib-quick-btn'));
            const drawer = document.querySelector('#library-drawer');
            const dr = drawer.getBoundingClientRect();
            const wr = w.getBoundingClientRect();
            const cr = cards.map(c => c.getBoundingClientRect());
            const br = btns.map(b => b.getBoundingClientRect());
            const cardImgs = cards.map(c => { const i = c.querySelector('img'); return { src: i.getAttribute('src'), w: Math.round(i.getBoundingClientRect().width), h: Math.round(i.getBoundingClientRect().height), nw: i.naturalWidth }; });
            const oneRow = cr.length === 3 && cr.every(r => Math.abs(r.top - cr[0].top) < 1);
            const stacked = br.every((r, i) => i === 0 || r.top >= br[i-1].bottom - 1);
            return {
                present: true,
                lead: w.querySelector('.lib-welcome__lead')?.textContent.trim() || '',
                labels: Array.from(w.querySelectorAll('.lib-welcome__label')).map(e => e.textContent.trim()),
                names: cards.map(c => c.querySelector('.lib-theme-card__name')?.textContent.trim() || ''),
                moods: cards.map(c => c.querySelector('.lib-theme-card__mood')?.textContent.trim() || ''),
                selected: cards.filter(c => c.classList.contains('is-selected')).map(c => c.dataset.themeId),
                ariaChecked: cards.map(c => c.getAttribute('aria-checked')),
                actions: btns.map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
                cardImgs,
                themeCount: cards.length,
                oneRow,
                gridOverflowX: grid.scrollWidth - grid.clientWidth,
                stacked,
                btnWidths: br.map(r => Math.round(r.width)),
                btnInDrawer: br.every(r => r.left >= dr.left - 0.5 && r.right <= dr.right + 0.5),
                welcomeInDrawer: wr.left >= dr.left - 0.5 && wr.right <= dr.right + 0.5,
                welcomeBottom: Math.round(wr.bottom), drawerBottom: Math.round(dr.bottom),
                cardNameClipped: cards.map(c => { const n = c.querySelector('.lib-theme-card__name'); return n.scrollWidth - n.clientWidth; }),
                note: w.querySelector('.lib-welcome__note')?.textContent.trim() || '',
                headerSubHidden: document.querySelector('#library-drawer [data-lib-sub]').hidden,
                createRowHidden: document.querySelector('#library-drawer [data-lib-create-row]').hidden,
                sectionTitles: Array.from(document.querySelectorAll('#library-drawer .lib-section__title')).map(e => e.textContent.trim()),
                drawerScrollHeight: drawer.scrollHeight, drawerClientHeight: drawer.clientHeight
            };
        }"""
    )


async def list_state(page):
    return await page.evaluate(
        """() => {
            const drawer = document.querySelector('#library-drawer');
            const cards = Array.from(drawer.querySelectorAll('.lib-card'));
            const dr = drawer.getBoundingClientRect();
            return {
                welcomePresent: !!drawer.querySelector('[data-lib-welcome]'),
                cardCount: cards.length,
                cards: cards.map(c => {
                    const img = c.querySelector('.lib-card__media img');
                    const r = c.getBoundingClientRect();
                    const ir = img ? img.getBoundingClientRect() : null;
                    return {
                        id: c.dataset.spaceId,
                        name: c.querySelector('.lib-card__name')?.textContent.trim() || '',
                        meta: c.querySelector('.lib-card__meta')?.textContent.trim() || '',
                        imgSrc: img ? img.getAttribute('src') : null,
                        imgComplete: img ? (img.complete && img.naturalWidth > 0) : false,
                        imgNatural: img ? [img.naturalWidth, img.naturalHeight] : null,
                        imgSize: ir ? [Math.round(ir.width), Math.round(ir.height)] : null,
                        rect: { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height) },
                        inDrawer: r.left >= dr.left - 0.5 && r.right <= dr.right + 0.5
                    };
                }),
                headerSubHidden: drawer.querySelector('[data-lib-sub]').hidden,
                createRowHidden: drawer.querySelector('[data-lib-create-row]').hidden,
                overflowX: drawer.scrollWidth - drawer.clientWidth
            };
        }"""
    )


async def form_state(page):
    return await page.evaluate(
        """() => {
            const f = document.querySelector('#library-drawer [data-lib-form]');
            const cards = Array.from(f.querySelectorAll('[data-form-theme]'));
            const drawer = document.querySelector('#library-drawer');
            const fr = f.getBoundingClientRect(), dr = drawer.getBoundingClientRect();
            return {
                hidden: f.hidden,
                title: f.querySelector('[data-lib-form-title]')?.textContent.trim() || '',
                type: f.querySelector('[data-lib-type]')?.value,
                themeCardCount: cards.length,
                names: cards.map(c => c.querySelector('.lib-theme-card__name')?.textContent.trim() || ''),
                selected: cards.filter(c => c.classList.contains('is-selected')).map(c => c.dataset.formTheme),
                imgsLoaded: cards.every(c => { const i = c.querySelector('img'); return i && i.complete && i.naturalWidth > 0; }),
                legacySelect: !!f.querySelector('select[data-lib-theme]'),
                focused: document.activeElement === f.querySelector('[data-lib-name]'),
                formInDrawer: fr.left >= dr.left - 0.5 && fr.right <= dr.right + 0.5,
                overflowX: f.scrollWidth - f.clientWidth,
                appScrollLeft: document.getElementById('app').scrollLeft
            };
        }"""
    )


async def storage_state(page):
    return await page.evaluate(
        """() => {
            const raw = localStorage.getItem('reading_atlas_spaces_v1');
            let s = null;
            try { s = JSON.parse(raw || 'null'); } catch (e) { s = { error: String(e) }; }
            return {
                hasKey: raw !== null,
                version: s ? s.version : null,
                spaces: s && s.spaces ? Object.values(s.spaces).map(sp => ({ id: sp.id, type: sp.type, name: sp.name, themeId: sp.themeId, visibility: sp.visibility, desc: sp.description })) : [],
                layouts: s && s.layouts ? Object.values(s.layouts).map(l => ({ spaceId: l.spaceId, placements: (l.placements || []).length, version: l.version })) : [],
                journalUntouched: localStorage.getItem('reading_atlas_journal_v1') === null
            };
        }"""
    )


async def main():
    os.makedirs(QA_DIR, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    res = RES
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS, headless=True)

        # ================= DESKTOP 1280×720 =================
        step("desktop_load")
        d = {"errors": {"console": [], "page": [], "failed": [], "bad": []}}
        res["desktop"] = d
        ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = await ctx.new_page()
        attach_errors(page, d["errors"])
        await page.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(page)
        await page.evaluate("() => document.fonts.ready")
        await frames(page, 4)
        # Freeze the 3D loop while we drive the DOM drawer: under headless SwiftShader the
        # WebGL frames starve the CSS slide-in transition (we resume() only inside 3D rooms).
        await call(page, "pause()")
        d["storage_initial"] = await storage_state(page)

        # ---- open MY LIBRARY (first run, 0 spaces) ----
        step("open_library_empty")
        await page.click("#btn-library")
        await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
        await wait_drawer_in(page)
        await page.wait_for_timeout(250)
        await ensure_images_loaded(page, "#library-drawer .lib-theme-card img")
        d["welcome"] = await welcome_state(page)
        d["img_welcome"] = await img_report(page, "#library-drawer .lib-theme-card img")
        d["app_empty"] = await app_state(page)
        d["quick_bench"] = await page.evaluate(
            """() => Array.from(document.querySelectorAll('#library-drawer .lib-theme-card img')).map(i => ({
                src: i.getAttribute('src'), nw: i.naturalWidth, nh: i.naturalHeight,
                rendered: [Math.round(i.getBoundingClientRect().width), Math.round(i.getBoundingClientRect().height)]
            }))"""
        )

        step("shot_empty")
        empty_shot = os.path.join(OUT, "ra-pr11-mylibrary-empty.png")
        await page.screenshot(path=empty_shot, type="png", timeout=30000)
        d["empty_shot"] = empty_shot

        # ---- theme card selection in the welcome grid ----
        step("welcome_theme_select")
        await page.click("#library-drawer [data-quick-theme='cozy-reading-room']")
        await page.wait_for_timeout(150)
        d["welcome_after_cozy"] = await page.evaluate(
            """() => ({
                selected: Array.from(document.querySelectorAll('#library-drawer [data-quick-theme-grid] .lib-theme-card.is-selected')).map(c => c.dataset.themeId),
                ariaChecked: Array.from(document.querySelectorAll('#library-drawer [data-quick-theme-grid] .lib-theme-card')).map(c => c.getAttribute('aria-checked')),
                mainLabel: document.querySelector('#library-drawer [data-quick-standalone-label]')?.textContent.trim(),
                appScrollLeft: document.getElementById('app').scrollLeft
            })"""
        )
        await page.click("#library-drawer [data-quick-theme='classic-library']")
        await page.wait_for_timeout(150)
        d["welcome_after_classic"] = await page.evaluate(
            """() => ({
                selected: Array.from(document.querySelectorAll('#library-drawer [data-quick-theme-grid] .lib-theme-card.is-selected')).map(c => c.dataset.themeId),
                mainLabel: document.querySelector('#library-drawer [data-quick-standalone-label]')?.textContent.trim()
            })"""
        )

        # ---- full create form: visual theme selector + focus fix ----
        step("create_form")
        await page.click("#library-drawer [data-quick-form]")
        await page.wait_for_timeout(550)
        d["form_open"] = await form_state(page)
        await page.click("#library-drawer [data-form-theme='modern-study']")
        await page.wait_for_timeout(120)
        d["form_after_select"] = await form_state(page)
        d["app_after_focus"] = await app_state(page)
        await page.click("#library-drawer [data-lib-cancel]")
        await page.wait_for_timeout(150)
        d["form_closed"] = await form_state(page)

        # ---- 1-tap quick start: classic standalone ----
        step("quick_start_standalone")
        await call(page, "resume()")
        await page.click("#library-drawer [data-quick-standalone]")
        await page.wait_for_function("() => window.__readingAtlas.personalLibrary.activeSpace() !== null", timeout=20000)
        await frames(page, 14)
        d["after_quick_standalone"] = await page.evaluate(
            """() => {
                const ra = window.__readingAtlas;
                const sp = ra.personalLibrary.activeSpace();
                const drawer = document.querySelector('#library-drawer');
                return {
                    space: sp ? { id: sp.id, type: sp.type, name: sp.name, themeId: sp.themeId, visibility: sp.visibility } : null,
                    placements: ra.personalLibrary.editorSnapshot()?.placements?.length ?? null,
                    drawerOpen: drawer.classList.contains('is-open') || drawer.getAttribute('aria-hidden') !== 'true',
                    inPersonalLibrary: document.body.classList.contains('in-personal-library'),
                    uiTitle: document.querySelector('[data-pl-title]')?.textContent.trim(),
                    uiMeta: document.querySelector('[data-pl-meta]')?.textContent.trim(),
                    uiTheme: document.querySelector('[data-pl-theme]')?.textContent.trim(),
                    appScrollLeft: document.getElementById('app').scrollLeft
                };
            }"""
        )
        d["storage_after_standalone"] = await storage_state(page)

        # ---- exit back to Peabody, reopen MY LIBRARY → list with thumbnail ----
        step("back_to_list")
        await page.click("[data-pl-exit]")
        await page.wait_for_function("() => window.__readingAtlas.personalLibrary.activeSpace() === null", timeout=15000)
        await call(page, "resume()")
        await frames(page, 4)
        await call(page, "pause()")
        await page.click("#btn-library")
        await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
        await wait_drawer_in(page)
        await page.wait_for_timeout(250)
        await ensure_images_loaded(page, "#library-drawer .lib-card__media img")
        d["list_after_quick"] = await list_state(page)
        d["img_list"] = await img_report(page, "#library-drawer .lib-card__media img")
        d["app_list"] = await app_state(page)

        step("shot_list")
        list_shot = os.path.join(OUT, "ra-pr11-mylibrary-list.png")
        await page.screenshot(path=list_shot, type="png", timeout=30000)
        d["list_shot"] = list_shot

        # ---- delete → welcome again → 1-tap shared-building room ----
        step("quick_start_room")
        await page.click("#library-drawer [data-delete-space]")
        await page.wait_for_timeout(300)
        d["welcome_after_delete"] = await welcome_state(page)
        await call(page, "resume()")
        await page.click("#library-drawer [data-quick-room]")
        await page.wait_for_function("() => window.__readingAtlas.personalLibrary.activeSpace() !== null", timeout=20000)
        await frames(page, 14)
        d["after_quick_room"] = await page.evaluate(
            """() => {
                const ra = window.__readingAtlas;
                const sp = ra.personalLibrary.activeSpace();
                const snap = ra.building.snapshot();
                return {
                    space: sp ? { id: sp.id, type: sp.type, name: sp.name, themeId: sp.themeId, visibility: sp.visibility } : null,
                    placements: ra.personalLibrary.editorSnapshot()?.placements?.length ?? null,
                    buildingId: snap.buildingId,
                    assignedCount: snap.assignedCount,
                    rooms: snap.rooms,
                    exitLabel: document.querySelector('[data-pl-exit]')?.textContent.trim(),
                    inPersonalLibrary: document.body.classList.contains('in-personal-library')
                };
            }"""
        )
        d["storage_after_room"] = await storage_state(page)

        # exit room → shared building corridor (classic-hall)
        await page.click("[data-pl-exit]")
        await page.wait_for_function("() => document.body.classList.contains('in-shared-building')", timeout=15000)
        await frames(page, 10)
        d["after_room_exit"] = await page.evaluate(
            """() => ({
                inSharedBuilding: document.body.classList.contains('in-shared-building'),
                inPersonalLibrary: document.body.classList.contains('in-personal-library'),
                activeSpace: window.__readingAtlas.personalLibrary.activeSpace() ? true : false,
                building: window.__readingAtlas.building.snapshot()
            })"""
        )
        await call(page, "building.exit()")
        await page.wait_for_timeout(300)
        await call(page, "pause()")

        # ---- create form submit path (returns to list, card shows selected theme thumb) ----
        step("form_submit")
        await page.click("#btn-library")
        await page.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
        await wait_drawer_in(page)
        await page.wait_for_timeout(200)
        await page.click("#library-drawer [data-new-standalone]")
        await page.wait_for_timeout(550)
        await page.fill("#library-drawer [data-lib-name]", "모던 서재 테스트")
        await page.fill("#library-drawer [data-lib-desc]", "트래버틴과 차콜 우드의 정갈한 서재")
        await page.click("#library-drawer [data-form-theme='modern-study']")
        d["form_before_submit"] = await form_state(page)
        await page.click("#library-drawer [data-lib-submit]")
        await page.wait_for_timeout(500)
        await ensure_images_loaded(page, "#library-drawer .lib-card__media img")
        d["list_after_form"] = await list_state(page)
        d["form_after_submit"] = await form_state(page)
        d["storage_final"] = await storage_state(page)
        d["app_final"] = await app_state(page)
        d["img_final"] = await img_report(page, "#library-drawer .lib-card__media img")

        await ctx.close()

        # ================= MOBILE 390×844 =================
        step("mobile_load")
        m = {"errors": {"console": [], "page": [], "failed": [], "bad": []}}
        res["mobile"] = m
        mctx = await browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
            user_agent=MOBILE_UA,
        )
        mpage = await mctx.new_page()
        attach_errors(mpage, m["errors"])
        await mpage.goto(URL, wait_until="load", timeout=120000)
        await wait_ready(mpage)
        await mpage.evaluate("() => document.fonts.ready")
        await frames(mpage, 4)
        await call(mpage, "pause()")
        m["env"] = await mpage.evaluate("() => ({w: innerWidth, h: innerHeight, dpr: devicePixelRatio, isTouch: window.__readingAtlas.isTouch})")

        step("mobile_open_empty")
        await mpage.tap("#btn-library")
        await mpage.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
        await wait_drawer_in(mpage)
        await mpage.wait_for_timeout(250)
        await ensure_images_loaded(mpage, "#library-drawer .lib-theme-card img")
        m["welcome"] = await welcome_state(mpage)
        m["img_welcome"] = await img_report(mpage, "#library-drawer .lib-theme-card img")
        m["app_empty"] = await app_state(mpage)
        m["quick_bench"] = await mpage.evaluate(
            """() => Array.from(document.querySelectorAll('#library-drawer .lib-theme-card img')).map(i => ({
                src: i.getAttribute('src'), nw: i.naturalWidth, nh: i.naturalHeight,
                rendered: [Math.round(i.getBoundingClientRect().width), Math.round(i.getBoundingClientRect().height)]
            }))"""
        )

        step("shot_mobile")
        mobile_shot = os.path.join(OUT, "ra-pr11-mylibrary-mobile.png")
        await mpage.screenshot(path=mobile_shot, type="png", timeout=30000)
        m["mobile_shot"] = mobile_shot
        m["shot_metrics"] = await mpage.evaluate(
            """() => {
                const drawer = document.querySelector('#library-drawer');
                const w = drawer.querySelector('[data-lib-welcome]').getBoundingClientRect();
                return {
                    drawerScrollTop: drawer.scrollTop,
                    drawerClientH: drawer.clientHeight, drawerScrollH: drawer.scrollHeight,
                    welcome: { top: Math.round(w.top), bottom: Math.round(w.bottom), h: Math.round(w.height) },
                    vh: innerHeight
                };
            }"""
        )

        # mobile: tap theme card → label updates → 1-tap quick start → space entered
        step("mobile_interactions")
        await mpage.tap("#library-drawer [data-quick-theme='cozy-reading-room']")
        await mpage.wait_for_timeout(150)
        m["after_cozy"] = await mpage.evaluate(
            """() => ({
                selected: Array.from(document.querySelectorAll('#library-drawer [data-quick-theme-grid] .lib-theme-card.is-selected')).map(c => c.dataset.themeId),
                mainLabel: document.querySelector('#library-drawer [data-quick-standalone-label]')?.textContent.trim(),
                appScrollLeft: document.getElementById('app').scrollLeft
            })"""
        )
        await call(mpage, "resume()")
        await mpage.tap("#library-drawer [data-quick-standalone]")
        await mpage.wait_for_function("() => window.__readingAtlas.personalLibrary.activeSpace() !== null", timeout=20000)
        await frames(mpage, 10)
        m["after_quick"] = await mpage.evaluate(
            """() => {
                const ra = window.__readingAtlas;
                const sp = ra.personalLibrary.activeSpace();
                return {
                    space: sp ? { id: sp.id, type: sp.type, name: sp.name, themeId: sp.themeId } : null,
                    placements: ra.personalLibrary.editorSnapshot()?.placements?.length ?? null,
                    inPersonalLibrary: document.body.classList.contains('in-personal-library'),
                    appScrollLeft: document.getElementById('app').scrollLeft
                };
            }"""
        )
        m["storage"] = await storage_state(mpage)

        # back to list on mobile: thumbnail card fits without horizontal overflow
        await mpage.tap("[data-pl-exit]")
        await mpage.wait_for_function("() => window.__readingAtlas.personalLibrary.activeSpace() === null", timeout=15000)
        await call(mpage, "resume()")
        await frames(mpage, 4)
        await call(mpage, "pause()")
        await mpage.tap("#btn-library")
        await mpage.wait_for_selector("#library-drawer[aria-hidden='false']", timeout=15000)
        await wait_drawer_in(mpage)
        await mpage.wait_for_timeout(250)
        await ensure_images_loaded(mpage, "#library-drawer .lib-card__media img")
        m["list"] = await list_state(mpage)
        m["app_list"] = await app_state(mpage)
        m["img_list"] = await img_report(mpage, "#library-drawer .lib-card__media img")
        await mctx.close()
        await browser.close()

    # ================= REPORT =================
    d = res["desktop"]
    m = res["mobile"]
    w = d["welcome"]
    checks = {
        "desktop_zero_errors": not any(d["errors"].get(k) for k in ("console", "page", "failed", "bad")),
        "mobile_zero_errors": not any(m["errors"].get(k) for k in ("console", "page", "failed", "bad")),
        "storage_initially_empty": d["storage_initial"]["hasKey"] is False,
        "empty_welcome_present": w.get("present") is True and w.get("sectionTitles") == [],
        "empty_no_bare_zero_text": "0개" not in json.dumps(w, ensure_ascii=False),
        "intro_lead_exact": w.get("lead") == EXPECT_LEAD,
        "three_theme_cards": w.get("themeCount") == 3 and w.get("names") == EXPECT_THEMES,
        "theme_moods_present": all(len(x) > 0 for x in w.get("moods", [])) and len(w.get("moods", [])) == 3,
        "theme_thumbs_real_webp_520": [i["src"].split("/")[-1] for i in d["quick_bench"]] == EXPECT_FILES
        and all(i["nw"] == 520 and i["nh"] == 266 for i in d["quick_bench"])
        and all(i["rendered"][0] >= 90 and i["rendered"][1] >= 45 for i in d["quick_bench"]),
        "empty_0_broken_images": d["img_welcome"]["count"] == 3 and not d["img_welcome"]["broken"],
        "quick_actions_exact": w.get("actions") == EXPECT_ACTIONS,
        "default_selected_classic": w.get("selected") == ["classic-library"] and w.get("ariaChecked") == ["true", "false", "false"],
        "empty_shot_saved": os.path.getsize(d.get("empty_shot", "")) > 20000 and d["app_empty"]["drawerOnScreen"] is True,
        "welcome_theme_switch": d["welcome_after_cozy"]["selected"] == ["cozy-reading-room"]
        and d["welcome_after_cozy"]["mainLabel"] == "코지 리딩 룸 바로 만들기"
        and d["welcome_after_classic"]["selected"] == ["classic-library"]
        and d["welcome_after_classic"]["mainLabel"] == "클래식 서재 바로 만들기",
        "form_opens_with_visual_themes": d["form_open"]["hidden"] is False
        and d["form_open"]["themeCardCount"] == 3
        and d["form_open"]["legacySelect"] is False
        and d["form_open"]["imgsLoaded"] is True
        and d["form_open"]["selected"] == ["classic-library"]
        and d["form_open"]["title"].startswith("새 독립형 개인 도서관"),
        "form_theme_select_works": d["form_after_select"]["selected"] == ["modern-study"],
        "form_focus_and_scroll_fix": d["form_open"]["focused"] is True
        and d["app_after_focus"]["appScrollLeft"] == 0
        and d["app_after_focus"]["docScrollLeft"] == 0,
        "form_cancel_closes": d["form_closed"]["hidden"] is True,
        "quick_standalone_entered": d["after_quick_standalone"]["space"] is not None
        and d["after_quick_standalone"]["space"]["type"] == "standalone"
        and d["after_quick_standalone"]["space"]["themeId"] == "classic-library"
        and d["after_quick_standalone"]["space"]["name"] == "나의 클래식 서재"
        and d["after_quick_standalone"]["space"]["visibility"] == "PRIVATE"
        and d["after_quick_standalone"]["placements"] == 8
        and d["after_quick_standalone"]["inPersonalLibrary"] is True
        and d["after_quick_standalone"]["drawerOpen"] is False,
        "quick_standalone_persisted_starter_layout": d["storage_after_standalone"]["hasKey"] is True
        and len(d["storage_after_standalone"]["spaces"]) == 1
        and len(d["storage_after_standalone"]["layouts"]) == 1
        and d["storage_after_standalone"]["layouts"][0]["placements"] == 8
        and d["storage_after_standalone"]["journalUntouched"] is True,
        "list_shows_card_with_thumb": d["list_after_quick"]["welcomePresent"] is False
        and d["list_after_quick"]["cardCount"] == 1
        and d["list_after_quick"]["cards"][0]["name"] == "나의 클래식 서재"
        and d["list_after_quick"]["cards"][0]["imgSrc"].endswith("theme-previews/classic-library.webp")
        and d["list_after_quick"]["cards"][0]["imgComplete"] is True
        and d["list_after_quick"]["cards"][0]["imgSize"][0] >= 80
        and d["list_after_quick"]["cards"][0]["inDrawer"] is True
        and d["list_after_quick"]["headerSubHidden"] is False
        and d["list_after_quick"]["createRowHidden"] is False,
        "list_0_broken_images": d["img_list"]["count"] == 1 and not d["img_list"]["broken"],
        "list_shot_saved": os.path.getsize(d["list_shot"]) > 20000 and d["app_list"]["drawerOnScreen"] is True,
        "delete_returns_to_welcome": d["welcome_after_delete"].get("present") is True,
        "quick_room_in_classic_hall_entered": d["after_quick_room"]["space"] is not None
        and d["after_quick_room"]["space"]["type"] == "room"
        and d["after_quick_room"]["space"]["themeId"] == "classic-library"
        and d["after_quick_room"]["buildingId"] == "classic-hall"
        and d["after_quick_room"]["assignedCount"] == 1
        and d["after_quick_room"]["rooms"][0]["spaceId"] == d["after_quick_room"]["space"]["id"]
        and d["after_quick_room"]["rooms"][0]["roomNumber"] == "101"
        and d["after_quick_room"]["placements"] == 6
        and d["after_quick_room"]["exitLabel"] == "공동 건물 복도"
        and d["after_quick_room"]["inPersonalLibrary"] is True,
        "room_exit_returns_to_corridor": d["after_room_exit"]["inSharedBuilding"] is True
        and d["after_room_exit"]["inPersonalLibrary"] is False
        and d["after_room_exit"]["building"]["assignedCount"] == 1,
        "form_submit_creates_with_selected_theme": d["form_after_submit"]["hidden"] is True
        and any(s["name"] == "모던 서재 테스트" and s["themeId"] == "modern-study" for s in d["storage_final"]["spaces"])
        and any(c["name"] == "모던 서재 테스트" and c["imgSrc"].endswith("theme-previews/modern-study.webp") for c in d["list_after_form"]["cards"])
        and d["list_after_form"]["welcomePresent"] is False,
        "final_0_broken_images": not d["img_final"]["broken"] and d["img_final"]["count"] == 2,
        "desktop_app_scrollleft_zero": all(x["appScrollLeft"] == 0 and x["docScrollLeft"] == 0 for x in [d["app_empty"], d["app_after_focus"], d["app_list"], d["app_final"]]),
        "desktop_no_overflow": all(x["docOverflowX"] <= 0 and x["drawerOverflowX"] <= 0 and x["bodyOverflowX"] <= 0 for x in [d["app_empty"], d["app_list"], d["app_final"]]),
        "desktop_drawer_on_screen": d["app_empty"]["drawerOnScreen"] and d["app_list"]["drawerOnScreen"] and d["app_final"]["drawerOnScreen"],
        "desktop_welcome_above_fold": w.get("welcomeBottom", 9999) <= 720 and w.get("drawerScrollHeight", 0) <= 720,
        # ---- mobile ----
        "mobile_welcome_present": m["welcome"].get("present") is True and m["welcome"].get("themeCount") == 3,
        "mobile_three_cards_one_row": m["welcome"].get("oneRow") is True and len(set(m["welcome"].get("btnWidths", []))) == 1,
        "mobile_buttons_stacked": m["welcome"].get("stacked") is True and m["welcome"].get("btnInDrawer") is True,
        "mobile_quick_actions_exact": m["welcome"].get("actions") == EXPECT_ACTIONS and m["welcome"].get("lead") == EXPECT_LEAD,
        "mobile_thumbs_loaded": [i["src"].split("/")[-1] for i in m["quick_bench"]] == EXPECT_FILES
        and all(i["nw"] == 520 for i in m["quick_bench"])
        and m["img_welcome"]["count"] == 3 and not m["img_welcome"]["broken"],
        "mobile_no_horizontal_overflow": m["app_empty"]["docOverflowX"] <= 0
        and m["app_empty"]["drawerOverflowX"] <= 0
        and m["app_empty"]["bodyOverflowX"] <= 0
        and m["welcome"].get("gridOverflowX", 1) <= 0
        and m["welcome"].get("welcomeInDrawer") is True
        and m["app_empty"]["drawer"]["w"] == 390,
        "mobile_app_scrollleft_zero": m["app_empty"]["appScrollLeft"] == 0 and m["after_cozy"]["appScrollLeft"] == 0 and m["app_list"]["appScrollLeft"] == 0,
        "mobile_shot_saved": os.path.getsize(m["mobile_shot"]) > 20000 and m["app_empty"]["drawerOnScreen"] is True,
        "mobile_theme_tap_and_quick_start": m["after_cozy"]["selected"] == ["cozy-reading-room"]
        and m["after_cozy"]["mainLabel"] == "코지 리딩 룸 바로 만들기"
        and m["after_quick"]["space"] is not None
        and m["after_quick"]["space"]["type"] == "standalone"
        and m["after_quick"]["space"]["themeId"] == "cozy-reading-room"
        and m["after_quick"]["placements"] == 8
        and m["after_quick"]["inPersonalLibrary"] is True,
        "mobile_list_card_thumb_fits": m["list"]["cardCount"] == 1
        and m["list"]["cards"][0]["imgComplete"] is True
        and m["list"]["cards"][0]["inDrawer"] is True
        and m["list"]["overflowX"] <= 0
        and m["app_list"]["docOverflowX"] <= 0
        and not m["img_list"]["broken"],
    }
    res["checks"] = checks
    res["ok"] = all(checks.values())

    with open(os.path.join(QA_DIR, "verify-result.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)

    failed = [k for k, v in checks.items() if not v]
    print(json.dumps({"ok": res["ok"], "passed": len(checks) - len(failed), "total": len(checks), "failed": failed}, ensure_ascii=False))
    if failed:
        print("DESKTOP ERRORS:", json.dumps(d["errors"], ensure_ascii=False))
        print("MOBILE ERRORS:", json.dumps(m["errors"], ensure_ascii=False))
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
