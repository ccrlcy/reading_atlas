#!/usr/bin/env python3
"""Single-pass Playwright verification — Reading Atlas ATLAS · 40 visual archive PR.

Desktop 1280×720 + Mobile 390×844 (touch):
  * ATLAS · 40 grid renders 40 photo cards (40 cover thumbs) + 1 LIVE 3D / 39 COMING SOON /
    17 도면 badges; zero broken images (complete && naturalWidth > 0) after lazy-load scroll
  * Compact filter row: 전체 40 · LIVE 3D · 도면 보유 17 · era tabs · EN/KO search
  * Detail sub-view: photo gallery switcher + captions + Wikimedia Commons credit links,
    dedicated floor-plan viewer (원본 비율 ↔ 확대 보기) on a site with a real drawing,
    ← 목록으로 back, Coming Soon notice, peabody 피바디 3D 입장하기 CTA
  * Journal Visited/Save marks persist to localStorage reading_atlas_journal_v1
  * 0 console errors, 0 page errors, 0 failed requests, 0 HTTP >= 400
  * Screenshots: /workspace/browser/ra-pr10-atlas-grid.png
                 /workspace/browser/ra-pr10-atlas-detail.png
                 /workspace/browser/ra-pr10-atlas-mobile.png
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
DATA = os.path.join(REPO, "public", "data", "libraries.json")
OUT = "/workspace/browser"
QA_DIR = "/workspace/work/reading-atlas-pr10-qa"
PORT = 4198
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
JOURNAL_KEY = "reading_atlas_journal_v1"

DATA_JSON = json.load(open(DATA, encoding="utf-8"))
SITES = DATA_JSON["sites"]
ERAS = {
    "ancient": ("Ancient", "고대"),
    "medieval": ("Medieval / Baroque", "중세·바로크"),
    "modern": ("Modern", "근대·현대"),
    "philo": ("Philosophy Plaza / Cafe", "철학 광장·카페"),
}


def expected_matches(query: str) -> int:
    q = query.strip().lower()
    n = 0
    for s in SITES:
        era = ERAS.get(s["cat"], ("", ""))
        hay = " ".join(
            [s["name"], s["en"], s["city"], s["country"], s["year"], s["arch"], s["people"], s["catLabel"], era[0], era[1]]
        ).lower()
        if q in hay:
            n += 1
    return n


EXPECT = {
    "total": len(SITES),
    "floorplans": sum(1 for s in SITES if s["hasFloorPlan"]),
    "live": 1,
    "ancient": sum(1 for s in SITES if s["cat"] == "ancient"),
    "medieval": sum(1 for s in SITES if s["cat"] == "medieval"),
    "modern": sum(1 for s in SITES if s["cat"] == "modern"),
    "philo": sum(1 for s in SITES if s["cat"] == "philo"),
}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=DIST))
threading.Thread(target=srv.serve_forever, daemon=True).start()


def attach_errors(page, err):
    page.on("console", lambda m: err["console"].append(m.text[:300]) if m.type == "error" else None)
    page.on("pageerror", lambda e: err["page"].append(str(e)[:300]))
    page.on("requestfailed", lambda r: err["failed"].append(f"{r.method} {r.url} :: {r.failure}"))
    page.on("response", lambda r: err["bad"].append(f"{r.status} {r.url}") if r.status >= 400 else None)


RES = {}


def step(label):
    print("[step]", label, flush=True)


async def call(page, expr):
    return await page.evaluate(f"() => window.__readingAtlas.{expr}")


async def wait_ready(page):
    await page.wait_for_function("() => window.__readingAtlas && window.__readingAtlas.ready === true", timeout=240000)
    await call(page, "setTheme('day', true)")
    await call(page, "waitFrames(2)")


async def wait_cards(page):
    await page.wait_for_function(
        "() => document.querySelectorAll('#atlas-drawer .atlas-card').length === 40", timeout=25000
    )


async def scroll_grid_all(page):
    """Walk the drawer body top→bottom so lazy card images are fetched, then make sure any
    image Chromium's lazy queue deferred is scrolled into view until it decodes, and return to top."""
    await page.evaluate(
        """async () => {
            const el = document.querySelector('#atlas-drawer [data-body]');
            const step = Math.max(120, Math.floor(el.clientHeight * 0.5));
            for (let y = 0; y <= el.scrollHeight + step; y += step) {
                el.scrollTop = y;
                await new Promise(r => setTimeout(r, 120));
            }
            el.scrollTop = el.scrollHeight;
            await new Promise(r => setTimeout(r, 400));
        }"""
    )
    await page.evaluate(
        """async () => {
            const body = document.querySelector('#atlas-drawer [data-body]');
            const imgs = [...document.querySelectorAll('#atlas-drawer .atlas__grid img')];
            for (const img of imgs) {
                if (img.complete && img.naturalWidth > 0) continue;
                const r = img.getBoundingClientRect(), br = body.getBoundingClientRect();
                body.scrollTop += (r.top - br.top) - body.clientHeight / 2;
                await new Promise(res => setTimeout(res, 350));
                if (!(img.complete && img.naturalWidth > 0)) {
                    body.scrollTop += 1;
                    await new Promise(res => setTimeout(res, 500));
                }
            }
            body.scrollTop = 0;
        }"""
    )
    await page.wait_for_function(
        """() => Array.from(document.querySelectorAll('#atlas-drawer .atlas__grid img')).every(i => i.complete && i.naturalWidth > 0)""",
        timeout=30000,
    )
    await page.wait_for_timeout(200)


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


async def main():
    res = RES
    os.makedirs(QA_DIR, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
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
        await call(page, "pause()")

        # ---- open ATLAS · 40 from the nav button ----
        step("open_atlas_grid")
        await page.click("#btn-atlas")
        await wait_cards(page)
        await page.wait_for_timeout(400)
        d["state_initial"] = await call(page, "atlasState()")
        d["grid_img_report"] = await img_report(page, "#atlas-drawer .atlas__grid img")

        # ---- badges & card structure ----
        step("badges")
        d["badges"] = await page.evaluate(
            """() => ({
                live: document.querySelectorAll('#atlas-drawer .atlas__grid .atlas-card__status.is-live').length,
                soon: document.querySelectorAll('#atlas-drawer .atlas__grid .atlas-card__status.is-soon').length,
                plan: document.querySelectorAll('#atlas-drawer .atlas__grid .atlas-card__plan').length,
                liveText: Array.from(document.querySelectorAll('#atlas-drawer .atlas__grid .atlas-card__status.is-live')).map(e => e.textContent.trim()),
                soonText: document.querySelector('#atlas-drawer .atlas__grid .atlas-card__status.is-soon')?.textContent.trim(),
                planText: document.querySelector('#atlas-drawer .atlas__grid .atlas-card__plan')?.textContent.trim(),
                liveIds: Array.from(document.querySelectorAll('#atlas-drawer .atlas__grid .atlas-card.is-live')).map(c => c.dataset.id),
                peabodyLive: !!document.querySelector('#atlas-drawer .atlas-card[data-id="peabody"] .atlas-card__status.is-live'),
                radcliffePlan: !!document.querySelector('#atlas-drawer .atlas-card[data-id="radcliffe"] .atlas-card__plan'),
                cardTitles: document.querySelectorAll('#atlas-drawer .atlas-card__name').length,
                chips: Array.from(document.querySelectorAll('#atlas-drawer [data-scope] .atlas-chip')).map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
                eraTabs: Array.from(document.querySelectorAll('#atlas-drawer .atlas-tab')).map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
                searchPlaceholder: document.querySelector('#atlas-drawer [data-search]')?.placeholder,
                showing: document.querySelector('#atlas-drawer [data-showing]')?.textContent,
                legend: document.querySelector('#atlas-drawer .atlas__legend')?.innerText.replace(/\\s+/g, ' ').trim(),
            })"""
        )
        # first card cover uses a 420px thumb webp with 16:10 crop & lazy loading
        d["card_cover"] = await page.evaluate(
            """() => {
                const c = document.querySelector('#atlas-drawer .atlas-card');
                const img = c.querySelector('.atlas-card__img');
                const box = c.querySelector('.atlas-card__cover').getBoundingClientRect();
                const cs = getComputedStyle(img);
                return {
                    id: c.dataset.id, src: img.getAttribute('src'), loading: img.getAttribute('loading'),
                    objectFit: cs.objectFit, boxRatio: +(box.width / box.height).toFixed(2),
                    imgNat: [img.naturalWidth, img.naturalHeight], widthAttr: img.getAttribute('width'), heightAttr: img.getAttribute('height')
                };
            }"""
        )

        # ---- lazy-load all 40 covers and verify zero broken ----
        step("grid_scroll_lazy_load")
        await scroll_grid_all(page)
        d["grid_img_after_scroll"] = await img_report(page, "#atlas-drawer .atlas__grid img")
        d["grid_src_prefixes"] = sorted(set(i["src"].rsplit("/", 1)[0] for i in d["grid_img_after_scroll"]["all"]))

        # ---- filters + search ----
        step("filters")
        await page.click('#atlas-drawer [data-scope] [data-filter="live"]')
        await page.wait_for_timeout(150)
        d["filter_live"] = await call(page, "atlasState()")
        await page.click('#atlas-drawer [data-scope] [data-filter="floorplan"]')
        await page.wait_for_timeout(150)
        d["filter_floorplan"] = await call(page, "atlasState()")
        await page.click('#atlas-drawer .atlas-tab[data-filter="ancient"]')
        await page.wait_for_timeout(150)
        d["filter_ancient"] = await call(page, "atlasState()")
        await page.click('#atlas-drawer .atlas-tab[data-filter="modern"]')
        await page.wait_for_timeout(150)
        d["filter_modern"] = await call(page, "atlasState()")
        await page.click('#atlas-drawer [data-scope] [data-filter="all"]')
        await page.wait_for_timeout(150)
        d["filter_all"] = await call(page, "atlasState()")

        step("search")
        d["search"] = {}
        for key, q in [
            ("en_title", "peabody"),
            ("ko_title", "피바디"),
            ("ko_country", "오스트리아"),
            ("era_en", "Modern"),
            ("era_ko", "근대"),
            ("none", "zzzz"),
        ]:
            await page.fill("#atlas-drawer [data-search]", q)
            await page.wait_for_timeout(200)
            st = await call(page, "atlasState()")
            empty = await page.evaluate(
                "() => { const e = document.querySelector('#atlas-drawer [data-empty]'); return {hidden: e.hidden, text: e.textContent.trim()}; }"
            )
            d["search"][key] = {"q": q, "state": st, "expected": expected_matches(q), "empty": empty}
        await page.fill("#atlas-drawer [data-search]", "")
        await page.wait_for_timeout(200)
        d["search_cleared"] = await call(page, "atlasState()")

        # ---- screenshot 1: desktop grid ----
        step("shot_grid")
        await call(page, "resume()")
        await page.evaluate("() => { document.querySelector('#atlas-drawer [data-body]').scrollTop = 0; document.activeElement && document.activeElement.blur && document.activeElement.blur(); }")
        await page.wait_for_timeout(900)
        grid_shot = os.path.join(OUT, "ra-pr10-atlas-grid.png")
        await page.screenshot(path=grid_shot, type="png")
        d["grid_shot"] = grid_shot
        d["grid_shot_metrics"] = await page.evaluate(
            """() => {
                const sheet = document.querySelector('#atlas-drawer').getBoundingClientRect();
                const body = document.querySelector('#atlas-drawer [data-body]');
                const first = document.querySelector('#atlas-drawer .atlas-card').getBoundingClientRect();
                const second = document.querySelectorAll('#atlas-drawer .atlas-card')[1].getBoundingClientRect();
                const third = document.querySelectorAll('#atlas-drawer .atlas-card')[2].getBoundingClientRect();
                return {sheet: [sheet.x, sheet.width], bodyScrollH: body.scrollHeight, bodyClientH: body.clientHeight,
                        firstRowCardW: first.width, card1: [first.x, first.y, first.height], cols: second.x > first.x ? 2 : 1,
                        thirdY: third.y, docW: document.documentElement.scrollWidth, vw: innerWidth};
            }"""
        )

        # ---- detail view: radcliffe (photos + real 1814 floor plan) ----
        step("detail_radcliffe")
        await page.click('#atlas-drawer .atlas-card[data-id="radcliffe"] .atlas-card__cover')
        await page.wait_for_selector("#atlas-drawer .atlas-detail", timeout=5000)
        await page.wait_for_function(
            "() => { const i = document.querySelector('#atlas-drawer [data-gallery-img]'); return i && i.complete && i.naturalWidth > 0; }",
            timeout=15000,
        )
        await page.wait_for_function(
            "() => { const i = document.querySelector('#atlas-drawer [data-plan-img]'); return i && i.complete && i.naturalWidth > 0; }",
            timeout=15000,
        )
        await page.wait_for_timeout(250)
        d["detail_radcliffe"] = await page.evaluate(
            """() => {
                const root = document.querySelector('#atlas-drawer [data-detail-view]');
                const img = root.querySelector('[data-gallery-img]');
                const planImg = root.querySelector('[data-plan-img]');
                const frame = root.querySelector('[data-plan-frame]');
                return {
                    state: window.__readingAtlas.atlasState(),
                    title: root.querySelector('.atlas-detail__name')?.textContent,
                    en: root.querySelector('.atlas-detail__en')?.textContent,
                    kicker: root.querySelector('.atlas-detail__kicker')?.textContent.replace(/\\s+/g, ' ').trim(),
                    badges: Array.from(root.querySelectorAll('.atlas-detail__badges > *')).map(e => e.textContent.trim()),
                    soon: root.querySelector('.atlas-detail__soon')?.innerText.replace(/\\s+/g, ' ').trim(),
                    hasCta: !!root.querySelector('[data-enter]'),
                    gallery: { src: img.getAttribute('src'), nw: img.naturalWidth, nh: img.naturalHeight, objectFit: getComputedStyle(img).objectFit },
                    switcher: Array.from(root.querySelectorAll('[data-view-index]')).map(b => ({label: b.textContent.trim(), active: b.classList.contains('is-active'), nw: b.querySelector('img')?.naturalWidth})),
                    label: root.querySelector('[data-gallery-label]')?.textContent,
                    credit: root.querySelector('[data-gallery-credit]')?.innerText.replace(/\\s+/g, ' ').trim(),
                    creditLink: root.querySelector('[data-gallery-credit] a')?.getAttribute('href'),
                    creditLinkTarget: root.querySelector('[data-gallery-credit] a')?.getAttribute('target'),
                    plan: { exists: !!planImg, nw: planImg?.naturalWidth, nh: planImg?.naturalHeight, label: root.querySelector('.atlas-plan__label')?.textContent,
                            seg: Array.from(root.querySelectorAll('[data-plan-view]')).map(b => ({v: b.dataset.planView, active: b.classList.contains('is-active'), text: b.textContent.trim()})),
                            frame: { w: Math.round(frame.getBoundingClientRect().width), h: Math.round(frame.getBoundingClientRect().height),
                                     imgW: Math.round(planImg.getBoundingClientRect().width), imgH: Math.round(planImg.getBoundingClientRect().height),
                                     scrollW: frame.scrollWidth, clientW: frame.clientWidth, isZoom: frame.classList.contains('is-zoom') },
                            credit: root.querySelector('.atlas-plan__credit')?.innerText.replace(/\\s+/g, ' ').trim() },
                    listHidden: document.querySelector('#atlas-drawer [data-list-view]').hidden,
                    backText: root.querySelector('[data-detail-back]')?.textContent.replace(/\\s+/g, ' ').trim(),
                    intro: root.querySelector('.atlas-detail__intro')?.textContent.slice(0, 60),
                    specs: Array.from(root.querySelectorAll('.atlas-detail__specs > div')).map(r => r.querySelector('dt').textContent + ':' + r.querySelector('dd').textContent.slice(0, 26)),
                    points: root.querySelectorAll('.atlas-detail__points li').length
                };
            }"""
        )

        # switch gallery view to interior
        step("detail_switch_gallery")
        await page.click('#atlas-drawer [data-view-index="1"]')
        await page.wait_for_function(
            """() => { const i = document.querySelector('#atlas-drawer [data-gallery-img]'); return i && i.complete && i.naturalWidth > 0 && i.getAttribute('src').includes('interior-radcliffe'); }""",
            timeout=15000,
        )
        await page.wait_for_timeout(150)
        d["detail_switched"] = await page.evaluate(
            """() => ({
                src: document.querySelector('#atlas-drawer [data-gallery-img]').getAttribute('src'),
                label: document.querySelector('#atlas-drawer [data-gallery-label]').textContent,
                credit: document.querySelector('#atlas-drawer [data-gallery-credit]').innerText.replace(/\\s+/g, ' ').trim(),
                active: Array.from(document.querySelectorAll('#atlas-drawer [data-view-index]')).filter(b => b.classList.contains('is-active')).map(b => b.dataset.viewIndex)
            })"""
        )
        # all detail images loaded (gallery + switcher thumbs + plan)
        d["detail_img_report"] = await img_report(page, "#atlas-drawer [data-detail-view] img")
        # back to exterior view for the screenshot
        await page.click('#atlas-drawer [data-view-index="0"]')
        await page.wait_for_timeout(300)

        # ---- floor plan: fit (원본 비율) ↔ zoom (확대 보기) ----
        step("plan_toggle")
        d["plan_fit"] = await page.evaluate(
            """() => {
                const frame = document.querySelector('#atlas-drawer [data-plan-frame]');
                const img = document.querySelector('#atlas-drawer [data-plan-img]');
                const f = frame.getBoundingClientRect(), i = img.getBoundingClientRect();
                return {isZoom: frame.classList.contains('is-zoom'), frameW: Math.round(f.width), frameH: Math.round(f.height),
                        imgW: Math.round(i.width), imgH: Math.round(i.height), natW: img.naturalWidth, natH: img.naturalHeight,
                        fits: i.width <= f.width + 1 && i.height <= f.height + 1, aspectOk: Math.abs((i.width / i.height) - (img.naturalWidth / img.naturalHeight)) < 0.02,
                        cursor: getComputedStyle(img).cursor};
            }"""
        )
        await page.click('#atlas-drawer [data-plan-view="zoom"]')
        await page.wait_for_timeout(250)
        d["plan_zoom"] = await page.evaluate(
            """() => {
                const frame = document.querySelector('#atlas-drawer [data-plan-frame]');
                const img = document.querySelector('#atlas-drawer [data-plan-img]');
                const f = frame.getBoundingClientRect(), i = img.getBoundingClientRect();
                return {isZoom: frame.classList.contains('is-zoom'), state: window.__readingAtlas.atlasState().planZoom,
                        imgW: Math.round(i.width), imgH: Math.round(i.height), natW: img.naturalWidth, natH: img.naturalHeight,
                        natural: Math.round(i.width) === img.naturalWidth && Math.round(i.height) === img.naturalHeight,
                        scrollable: frame.scrollWidth > frame.clientWidth + 5 || frame.scrollHeight > frame.clientHeight + 5,
                        overflow: getComputedStyle(frame).overflowY,
                        seg: Array.from(document.querySelectorAll('#atlas-drawer [data-plan-view]')).map(b => ({v: b.dataset.planView, active: b.classList.contains('is-active')}))};
            }"""
        )
        # tap the drawing itself toggles back to fit
        await page.click("#atlas-drawer [data-plan-img]")
        await page.wait_for_timeout(250)
        d["plan_after_img_click"] = await page.evaluate(
            """() => { const f = document.querySelector('#atlas-drawer [data-plan-frame]'); return {isZoom: f.classList.contains('is-zoom'), state: window.__readingAtlas.atlasState().planZoom,
                seg: Array.from(document.querySelectorAll('#atlas-drawer [data-plan-view]')).map(b => ({v: b.dataset.planView, active: b.classList.contains('is-active')}))}; }"""
        )

        # ---- screenshot 2: detail with gallery + floor plan ----
        step("shot_detail")
        # scroll just enough that the full floor-plan block (frame + credit) sits in view while the gallery stays on screen
        d["detail_scroll"] = await page.evaluate(
            """() => {
                const body = document.querySelector('#atlas-drawer [data-body]');
                const bodyRect = body.getBoundingClientRect();
                const credit = document.querySelector('#atlas-drawer .atlas-plan__credit').getBoundingClientRect();
                const delta = credit.bottom - bodyRect.bottom + 10;
                body.scrollTop = Math.max(0, body.scrollTop + delta);
                const r = (sel) => { const e = document.querySelector(sel); const b = e.getBoundingClientRect(); return {top: Math.round(b.top), bottom: Math.round(b.bottom)}; };
                return {scrollTop: body.scrollTop, bodyTop: Math.round(bodyRect.top), bodyBottom: Math.round(bodyRect.bottom), vh: innerHeight,
                        name: r('#atlas-drawer .atlas-detail__name'), gallery: r('#atlas-drawer .atlas-gallery'),
                        stage: r('#atlas-drawer .atlas-gallery__stage'), caption: r('#atlas-drawer .atlas-gallery__caption'),
                        planHead: r('#atlas-drawer .atlas-plan__head'), frame: r('#atlas-drawer [data-plan-frame]'), credit: r('#atlas-drawer .atlas-plan__credit')};
            }"""
        )
        await page.wait_for_timeout(500)
        detail_shot = os.path.join(OUT, "ra-pr10-atlas-detail.png")
        await page.screenshot(path=detail_shot, type="png")
        d["detail_shot"] = detail_shot

        # ---- back to list ----
        step("detail_back")
        await page.evaluate("() => { document.querySelector('#atlas-drawer [data-body]').scrollTop = 0; }")
        await page.click("#atlas-drawer [data-detail-back]")
        await page.wait_for_timeout(300)
        d["after_back"] = await page.evaluate(
            """() => ({
                state: window.__readingAtlas.atlasState(),
                listHidden: document.querySelector('#atlas-drawer [data-list-view]').hidden,
                detailHidden: document.querySelector('#atlas-drawer [data-detail-view]').hidden,
                visibleCards: Array.from(document.querySelectorAll('#atlas-drawer .atlas-card')).filter(c => !c.hidden).length
            })"""
        )

        # ---- peabody detail: CTA + visit/save persistence ----
        step("detail_peabody")
        await page.click('#atlas-drawer .atlas-card[data-id="peabody"] .atlas-card__cover')
        await page.wait_for_selector("#atlas-drawer .atlas-detail", timeout=5000)
        await page.wait_for_function(
            "() => { const i = document.querySelector('#atlas-drawer [data-gallery-img]'); return i && i.complete && i.naturalWidth > 0; }",
            timeout=15000,
        )
        await page.wait_for_timeout(200)
        d["peabody_detail"] = await page.evaluate(
            """() => {
                const root = document.querySelector('#atlas-drawer [data-detail-view]');
                return {
                    state: window.__readingAtlas.atlasState(),
                    ctaText: root.querySelector('[data-enter]')?.textContent.replace(/\\s+/g, ' ').trim(),
                    hasSoon: !!root.querySelector('.atlas-detail__soon'),
                    hasPlan: !!root.querySelector('[data-plan-section]'),
                    badges: Array.from(root.querySelectorAll('.atlas-detail__badges > *')).map(e => e.textContent.trim()),
                    views: root.querySelectorAll('[data-view-index]').length,
                    gallerySrc: root.querySelector('[data-gallery-img]')?.getAttribute('src'),
                };
            }"""
        )
        # visit + save from detail → persists to reading_atlas_journal_v1
        await page.click("#atlas-drawer [data-detail-view] [data-visit]")
        await page.click("#atlas-drawer [data-detail-view] [data-save]")
        await page.wait_for_timeout(200)
        d["marks"] = await page.evaluate(
            """(k) => ({
                state: window.__readingAtlas.atlasState(),
                stored: JSON.parse(localStorage.getItem(k)).atlas,
                label: document.querySelector('#atlas-drawer [data-marks]').textContent,
                visitActive: document.querySelector('#atlas-drawer [data-detail-view] [data-visit]').classList.contains('is-active')
            })""",
            JOURNAL_KEY,
        )
        # CTA closes drawer and returns to the 3D scene
        await call(page, "resume()")
        await page.wait_for_timeout(500)
        frames_before_cta = await call(page, "stats().frames")
        await page.click("#atlas-drawer [data-enter]")
        await page.wait_for_timeout(700)
        d["frames_before_cta"] = frames_before_cta
        d["after_cta"] = await page.evaluate(
            """() => ({
                atlasOpen: document.querySelector('#atlas-drawer').classList.contains('is-open'),
                hasDrawer: document.body.classList.contains('has-drawer'),
                detailHidden: document.querySelector('#atlas-drawer [data-detail-view]').hidden,
                listHidden: document.querySelector('#atlas-drawer [data-list-view]').hidden,
                ready: window.__readingAtlas.ready,
                frames: window.__readingAtlas.stats().frames
            })"""
        )
        # reopen → starts on the list view with 40 cards intact
        await page.click("#btn-atlas")
        await wait_cards(page)
        await page.wait_for_timeout(300)
        d["reopened"] = await page.evaluate(
            """() => ({
                state: window.__readingAtlas.atlasState(),
                listHidden: document.querySelector('#atlas-drawer [data-list-view]').hidden,
                detailHidden: document.querySelector('#atlas-drawer [data-detail-view]').hidden,
                peabodyMarked: document.querySelector('#atlas-drawer .atlas-card[data-id="peabody"] [data-visit]').classList.contains('is-active')
            })"""
        )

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
        await call(mpage, "pause()")
        m["env"] = await mpage.evaluate("() => ({w: innerWidth, h: innerHeight, dpr: devicePixelRatio, isTouch: window.__readingAtlas.isTouch})")
        await mpage.click("#btn-atlas")
        await wait_cards(mpage)
        await mpage.wait_for_timeout(400)
        await scroll_grid_all(mpage)
        m["state_initial"] = await call(mpage, "atlasState()")
        m["grid_img_report"] = await img_report(mpage, "#atlas-drawer .atlas__grid img")
        m["layout"] = await mpage.evaluate(
            """() => {
                const sheet = document.querySelector('#atlas-drawer').getBoundingClientRect();
                const cards = Array.from(document.querySelectorAll('#atlas-drawer .atlas-card')).filter(c => !c.hidden);
                const r0 = cards[0].getBoundingClientRect(), r1 = cards[1].getBoundingClientRect();
                const body = document.querySelector('#atlas-drawer [data-body]');
                const cover = document.querySelector('#atlas-drawer .atlas-card__cover').getBoundingClientRect();
                const chips = Array.from(document.querySelectorAll('#atlas-drawer [data-scope] .atlas-chip')).map(b => b.getBoundingClientRect().width);
                return {
                    vw: innerWidth, sheetX: Math.round(sheet.x), sheetW: Math.round(sheet.width),
                    singleColumn: r1.top >= r0.bottom - 1 && Math.abs(r1.left - r0.left) < 1,
                    firstCard: {x: Math.round(r0.x), y: Math.round(r0.y), w: Math.round(r0.width), h: Math.round(r0.height)},
                    coverRatio: +(cover.width / cover.height).toFixed(2),
                    bodyOverflowX: body.scrollWidth - body.clientWidth,
                    docOverflowX: document.documentElement.scrollWidth - innerWidth,
                    chipWidths: chips.map(w => Math.round(w)),
                    scopeRowOverflow: (() => { const s = document.querySelector('#atlas-drawer [data-scope]'); return s.scrollWidth - s.clientWidth; })()
                };
            }"""
        )
        # mobile screenshot: intro + filters + top of first cards
        step("shot_mobile")
        await call(mpage, "resume()")
        await mpage.evaluate("() => { document.querySelector('#atlas-drawer [data-body]').scrollTop = 0; }")
        await mpage.wait_for_timeout(900)
        mobile_shot = os.path.join(OUT, "ra-pr10-atlas-mobile.png")
        await mpage.screenshot(path=mobile_shot, type="png", timeout=30000)
        m["mobile_shot"] = mobile_shot
        m["shot_metrics"] = await mpage.evaluate(
            """() => {
                const body = document.querySelector('#atlas-drawer [data-body]');
                const first = document.querySelector('#atlas-drawer .atlas-card').getBoundingClientRect();
                return {scrollTop: body.scrollTop, bodyH: body.clientHeight, firstCardTop: Math.round(first.top), firstCardBottom: Math.round(first.bottom), vh: innerHeight};
            }"""
        )

        # mobile detail: tap radcliffe card, gallery + plan fit/zoom, no overflow
        step("mobile_detail")
        await mpage.click('#atlas-drawer .atlas-card[data-id="radcliffe"] .atlas-card__cover')
        await mpage.wait_for_selector("#atlas-drawer .atlas-detail", timeout=8000)
        await mpage.wait_for_function(
            "() => { const i = document.querySelector('#atlas-drawer [data-plan-img]'); return i && i.complete && i.naturalWidth > 0; }",
            timeout=15000,
        )
        await mpage.wait_for_timeout(300)
        m["detail"] = await mpage.evaluate(
            """() => {
                const root = document.querySelector('#atlas-drawer [data-detail-view]');
                const body = document.querySelector('#atlas-drawer [data-body]');
                const frame = root.querySelector('[data-plan-frame]');
                const img = root.querySelector('[data-plan-img]');
                return {
                    state: window.__readingAtlas.atlasState(),
                    name: root.querySelector('.atlas-detail__name')?.textContent,
                    galleryLoaded: (() => { const i = root.querySelector('[data-gallery-img]'); return i.complete && i.naturalWidth > 0; })(),
                    planLoaded: img.complete && img.naturalWidth > 0,
                    bodyOverflowX: body.scrollWidth - body.clientWidth,
                    docOverflowX: document.documentElement.scrollWidth - innerWidth,
                    fit: {imgW: Math.round(img.getBoundingClientRect().width), frameW: Math.round(frame.getBoundingClientRect().width)}
                };
            }"""
        )
        await mpage.click('#atlas-drawer [data-plan-view="zoom"]')
        await mpage.wait_for_timeout(250)
        m["detail_zoom"] = await mpage.evaluate(
            """() => {
                const frame = document.querySelector('#atlas-drawer [data-plan-frame]');
                const img = document.querySelector('#atlas-drawer [data-plan-img]');
                return {isZoom: frame.classList.contains('is-zoom'), state: window.__readingAtlas.atlasState().planZoom,
                        natural: Math.round(img.getBoundingClientRect().width) === img.naturalWidth,
                        scrollable: frame.scrollWidth > frame.clientWidth + 5, bodyOverflowX: document.querySelector('#atlas-drawer [data-body]').scrollWidth - document.querySelector('#atlas-drawer [data-body]').clientWidth};
            }"""
        )
        m["detail_img_report"] = await img_report(mpage, "#atlas-drawer [data-detail-view] img")
        await mpage.evaluate("() => { document.querySelector('#atlas-drawer [data-plan-view=\"fit\"]').click(); }")
        await mpage.click("#atlas-drawer [data-detail-back]")
        await mpage.wait_for_timeout(250)
        m["after_back"] = await call(mpage, "atlasState()")
        await mctx.close()

        await browser.close()

    # ---- verdicts ----
    d = res["desktop"]
    m = res["mobile"]
    si = d["state_initial"]
    b = d["badges"]
    se = d["search"]
    dr = d["detail_radcliffe"]
    checks = {
        "desktop_zero_errors": not any(d["errors"].values()),
        "mobile_zero_errors": not any(m["errors"].values()),
        "grid_40_cards": si["total"] == 40 and si["visible"] == 40,
        "grid_40_thumbnails": si["thumbnails"] == 40 and b["cardTitles"] == 40,
        "grid_0_broken_images": d["grid_img_after_scroll"]["count"] == 40 and not d["grid_img_after_scroll"]["broken"],
        "cover_is_16_10_webp_thumb": abs(d["card_cover"]["boxRatio"] - 1.6) < 0.05
        and d["card_cover"]["objectFit"] == "cover"
        and d["card_cover"]["loading"] == "lazy"
        and "/thumbs/" in d["card_cover"]["src"]
        and d["card_cover"]["src"].endswith(".webp"),
        "badges_live_1_soon_39_plan_17": b["live"] == 1 and b["soon"] == 39 and b["plan"] == 17,
        "badge_texts": b["liveText"] == ["LIVE 3D"] and b["soonText"] == "COMING SOON" and b["planText"] == "도면",
        "live_peabody_only": b["liveIds"] == ["peabody"] and si["liveIds"] == ["peabody"] and si["comingSoon"] == 39,
        "plan_badge_radcliffe": b["radcliffePlan"] is True and si["floorPlanBadges"] == 17,
        "grid_zero_links": si["links"] == 0,
        "filter_chips_labels": b["chips"] == ["전체 40", "LIVE 3D", "도면 보유 17"],
        "filter_live_1": d["filter_live"]["visible"] == 1 and d["filter_live"]["activeTab"] == "live",
        "filter_floorplan_17": d["filter_floorplan"]["visible"] == 17 and d["filter_floorplan"]["activeTab"] == "floorplan",
        "filter_ancient_4": d["filter_ancient"]["visible"] == 4 and d["filter_ancient"]["activeTab"] == "ancient",
        "filter_modern_20": d["filter_modern"]["visible"] == 20,
        "filter_all_40": d["filter_all"]["visible"] == 40 and d["filter_all"]["activeTab"] == "all",
        "search_en_title": se["en_title"]["state"]["visible"] == se["en_title"]["expected"] == 1,
        "search_ko_title": se["ko_title"]["state"]["visible"] == se["ko_title"]["expected"] and se["ko_title"]["expected"] >= 1,
        "search_ko_country": se["ko_country"]["state"]["visible"] == se["ko_country"]["expected"] and se["ko_country"]["expected"] >= 1,
        "search_era_en_20": se["era_en"]["state"]["visible"] == se["era_en"]["expected"] == 20,
        "search_era_ko_20": se["era_ko"]["state"]["visible"] == se["era_ko"]["expected"] == 20,
        "search_none_empty_state": se["none"]["state"]["visible"] == 0 and se["none"]["empty"]["hidden"] is False,
        "search_cleared_40": d["search_cleared"]["visible"] == 40 and d["search_cleared"]["query"] == "",
        "detail_opens_radcliffe": dr["state"]["detailOpen"] is True and dr["state"]["detailSite"] == "radcliffe" and dr["listHidden"] is True,
        "detail_gallery_loaded": dr["gallery"]["nw"] > 0 and dr["gallery"]["objectFit"] == "contain" and len(dr["switcher"]) == 2,
        "detail_gallery_switcher_thumbs_loaded": all(s["nw"] > 0 for s in dr["switcher"]),
        "detail_radcliffe_has_2_views_1_plan": dr["state"]["detailViews"] == 2 and dr["state"]["detailHasPlan"] is True,
        "detail_caption_credit_attribution": "Txllxt" in dr["credit"] and "CC BY-SA 4.0" in dr["credit"] and "Wikimedia Commons" in dr["credit"]
        and "commons.wikimedia.org" in (dr["creditLink"] or "")
        and dr["creditLinkTarget"] == "_blank",
        "detail_plan_loaded": dr["plan"]["exists"] is True and dr["plan"]["nw"] > 0 and "원형 열람실" in dr["plan"]["label"],
        "detail_plan_credit": "Wellcome" in dr["plan"]["credit"] and "CC BY 4.0" in dr["plan"]["credit"],
        "detail_coming_soon_notice": "COMING SOON" in (dr["soon"] or "") and dr["hasCta"] is False,
        "detail_back_text": "목록으로" in (dr["backText"] or ""),
        "detail_specs_history": len(dr["specs"]) >= 5 and dr["points"] >= 3 and len(dr["intro"] or "") > 10,
        "detail_switch_view": d["detail_switched"]["src"].endswith("interior-radcliffe.webp")
        and "Stickinho" in d["detail_switched"]["credit"]
        and d["detail_switched"]["label"] != dr["label"]
        and d["detail_switched"]["active"] == ["1"],
        "detail_0_broken_images": d["detail_img_report"]["count"] >= 4 and not d["detail_img_report"]["broken"],
        "plan_fit_original_ratio": d["plan_fit"]["isZoom"] is False and d["plan_fit"]["fits"] is True and d["plan_fit"]["aspectOk"] is True
        and d["plan_fit"]["cursor"] == "zoom-in",
        "plan_zoom_1to1_scrollable": d["plan_zoom"]["isZoom"] is True and d["plan_zoom"]["state"] is True and d["plan_zoom"]["natural"] is True
        and d["plan_zoom"]["scrollable"] is True,
        "plan_seg_state": [x["active"] for x in d["plan_zoom"]["seg"]] == [False, True],
        "plan_tap_image_toggles_back": d["plan_after_img_click"]["isZoom"] is False and d["plan_after_img_click"]["state"] is False
        and [x["active"] for x in d["plan_after_img_click"]["seg"]] == [True, False],
        "detail_screenshot_frames_gallery_and_plan": d["detail_scroll"]["name"]["top"] >= d["detail_scroll"]["bodyTop"]
        and d["detail_scroll"]["name"]["bottom"] <= d["detail_scroll"]["bodyBottom"]
        and d["detail_scroll"]["stage"]["top"] >= d["detail_scroll"]["bodyTop"]
        and d["detail_scroll"]["stage"]["bottom"] <= d["detail_scroll"]["bodyBottom"]
        and d["detail_scroll"]["caption"]["bottom"] <= d["detail_scroll"]["bodyBottom"]
        and d["detail_scroll"]["frame"]["top"] >= d["detail_scroll"]["bodyTop"]
        and d["detail_scroll"]["frame"]["bottom"] <= d["detail_scroll"]["bodyBottom"]
        and d["detail_scroll"]["credit"]["bottom"] <= d["detail_scroll"]["bodyBottom"] + 2,
        "back_to_list_40": d["after_back"]["state"]["detailOpen"] is False and d["after_back"]["listHidden"] is False
        and d["after_back"]["detailHidden"] is True and d["after_back"]["visibleCards"] == 40,
        "peabody_detail_cta": d["peabody_detail"]["ctaText"] == "피바디 3D 입장하기 →" and d["peabody_detail"]["hasSoon"] is False
        and d["peabody_detail"]["hasPlan"] is False and "LIVE 3D" in d["peabody_detail"]["badges"],
        "marks_persist_localstorage": "peabody" in d["marks"]["stored"]["visited"] and "peabody" in d["marks"]["stored"]["saved"]
        and d["marks"]["label"] == "Visited 1 · Saved 1" and d["marks"]["visitActive"] is True,
        "cta_closes_drawer_returns_scene": d["after_cta"]["atlasOpen"] is False and d["after_cta"]["hasDrawer"] is False
        and d["after_cta"]["ready"] is True and d["after_cta"]["frames"] > 0,
        "reopen_starts_on_list": d["reopened"]["state"]["detailOpen"] is False and d["reopened"]["listHidden"] is False
        and d["reopened"]["detailHidden"] is True and d["reopened"]["state"]["total"] == 40 and d["reopened"]["peabodyMarked"] is True,
        "screenshots_exist": all(os.path.exists(p) and os.path.getsize(p) > 30000 for p in [
            os.path.join(OUT, "ra-pr10-atlas-grid.png"), os.path.join(OUT, "ra-pr10-atlas-detail.png"), os.path.join(OUT, "ra-pr10-atlas-mobile.png")]),
        "mobile_40_cards_0_broken": m["state_initial"]["total"] == 40 and m["grid_img_report"]["count"] == 40 and not m["grid_img_report"]["broken"],
        "mobile_single_column_full_width": m["layout"]["singleColumn"] is True and m["layout"]["sheetW"] == 390 and m["layout"]["sheetX"] == 0,
        "mobile_no_horizontal_overflow": m["layout"]["docOverflowX"] <= 0 and m["layout"]["bodyOverflowX"] <= 0
        and m["layout"]["scopeRowOverflow"] <= 0 and m["layout"]["coverRatio"] > 1.55,
        "mobile_detail_works": m["detail"]["name"] == "래드클리프 카메라" and m["detail"]["galleryLoaded"] is True
        and m["detail"]["planLoaded"] is True and m["detail"]["bodyOverflowX"] <= 0 and m["detail"]["docOverflowX"] <= 0,
        "mobile_plan_zoom_works": m["detail_zoom"]["isZoom"] is True and m["detail_zoom"]["natural"] is True
        and m["detail_zoom"]["scrollable"] is True and m["detail_zoom"]["bodyOverflowX"] <= 0,
        "mobile_detail_0_broken_images": m["detail_img_report"]["count"] >= 4 and not m["detail_img_report"]["broken"],
        "mobile_back_to_list": m["after_back"]["detailOpen"] is False and m["after_back"]["visible"] == 40,
    }
    res["checks"] = checks
    res["expected"] = EXPECT
    res["summary"] = {
        "passed": sum(1 for v in checks.values() if v),
        "total": len(checks),
        "failed": [k for k, v in checks.items() if not v],
    }
    with open(os.path.join(QA_DIR, "qa_pr10_result.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(json.dumps(res["summary"], ensure_ascii=False, indent=1))
    for k, v in checks.items():
        print(("PASS " if v else "FAIL ") + k)
    print("DESKTOP ERRORS:", json.dumps(d["errors"], ensure_ascii=False))
    print("MOBILE ERRORS:", json.dumps(m["errors"], ensure_ascii=False))
    return 0 if not res["summary"]["failed"] else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
