#!/usr/bin/env python3
"""Build the ATLAS · 40 visual archive assets + enriched public/data/libraries.json.

Reads the full 40-site archive (`data/libraries.json` + `data/assets/*.jpg`) and writes:
  public/data/atlas-assets/<plate>.webp          — full plates for the detail gallery /
                                                    floor-plan viewer (lightweight WebP)
  public/data/atlas-assets/thumbs/<plate>.webp   — cover thumbnails for the card grid
  public/data/libraries.json                     — slim metadata + image URLs, captions,
                                                    Wikimedia Commons credit/license, floor-plan flag

Budget: ~6 MB total for 145 WebP files (0 external requests, $0).
Run: python3 scripts/build_atlas_assets.py
"""
import io
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_JSON = os.path.join(ROOT, "data", "libraries.json")
OUT_DIR = os.path.join(ROOT, "public", "data", "atlas-assets")
THUMB_DIR = os.path.join(OUT_DIR, "thumbs")
OUT_JSON = os.path.join(ROOT, "public", "data", "libraries.json")

# Encoding policy — sources are modest (≤860 px photos, ≤1000 px plans), so a single
# crisp WebP per plate + a light cover thumbnail keeps detail lines legible and the
# whole payload lean.
THUMB_WIDTH = 420
THUMB_Q = 62
PHOTO_MAX = 700
PHOTO_Q = 56
DRAWING_MAX = 1000
DRAWING_Q = 76

SLOT_ORDER = {
    "exterior": 0,
    "exterior2": 1,
    "interior": 2,
    "interior2": 3,
    "interior3": 4,
    "dome": 5,
    "drawing": 6,
}

# Known source quirk: for 프룬크잘, exterior-prunksaal.jpg is actually the dome-ceiling
# fresco (interior) while the true exterior sits in exterior2-prunksaal.jpg.
SLOT_REMAP = {
    ("prunksaal", "data/assets/exterior-prunksaal.jpg"): {"slot": "dome", "kind": "interior"},
    ("prunksaal", "data/assets/exterior2-prunksaal.jpg"): {"slot": "exterior", "kind": "exterior"},
}


def webp_name(file_path: str) -> str:
    base = os.path.splitext(os.path.basename(file_path))[0]
    return f"{base}.webp"


def encode_plate(job):
    """job = (src_abs, dst_abs, mode, width_or_max)"""
    src, dst, mode, limit = job
    im = Image.open(src).convert("RGB")
    w, h = im.size
    if mode == "thumb":
        if w > limit:
            im = im.resize((limit, round(h * limit / w)), Image.LANCZOS)
        q = THUMB_Q
    elif mode == "drawing":
        if max(w, h) > limit:
            s = limit / max(w, h)
            im = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
        q = DRAWING_Q
    else:  # photo
        if max(w, h) > limit:
            s = limit / max(w, h)
            im = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
        q = PHOTO_Q
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=q, method=6)
    with open(dst, "wb") as f:
        f.write(buf.getvalue())
    return dst, im.size, len(buf.getvalue())


def kind_for(site_id: str, view: dict) -> tuple[str, str]:
    remap = SLOT_REMAP.get((site_id, view["file"]))
    if remap:
        return remap["slot"], remap["kind"]
    slot = view["slot"]
    if slot.startswith("exterior"):
        return slot, "exterior"
    if slot.startswith("interior"):
        return slot, "interior"
    if slot == "drawing":
        return slot, "drawing"
    return slot, "interior"


def main() -> int:
    full = json.load(open(SRC_JSON, encoding="utf-8"))
    os.makedirs(THUMB_DIR, exist_ok=True)

    # ---- plan all encodes -------------------------------------------------------------
    jobs = []
    sizes = {}
    seen_full = set()
    cover_files = set()
    site_plans = []

    for site in full["sites"]:
        sid = site["id"]
        views = []
        for v in site["views"]:
            slot, kind = kind_for(sid, v)
            entry = {
                "slot": slot,
                "kind": kind,
                "label": v["label"],
                "src": f"data/atlas-assets/{webp_name(v['file'])}",
                "w": v["w"],
                "h": v["h"],
                "author": v.get("author", ""),
                "lic": v.get("lic", ""),
                "page": v.get("page", ""),
            }
            entry["_srcfile"] = v["file"]
            views.append(entry)
            if v["file"] not in seen_full:
                seen_full.add(v["file"])
                src_abs = os.path.join(ROOT, v["file"])
                dst_abs = os.path.join(OUT_DIR, webp_name(v["file"]))
                mode = "drawing" if kind == "drawing" else "photo"
                limit = DRAWING_MAX if kind == "drawing" else PHOTO_MAX
                jobs.append((src_abs, dst_abs, mode, limit))
        cover_file = site["thumb"]
        cover_files.add(cover_file)
        site_plans.append((site, views, cover_file))

    for cf in sorted(cover_files):
        src_abs = os.path.join(ROOT, cf)
        dst_abs = os.path.join(THUMB_DIR, webp_name(cf))
        jobs.append((src_abs, dst_abs, "thumb", THUMB_WIDTH))

    workers = min(8, os.cpu_count() or 4)
    with ProcessPoolExecutor(max_workers=workers) as ex:
        results = list(ex.map(encode_plate, jobs))
    out_dims = {}
    for dst, enc_size, _bytes in results:
        rel = os.path.relpath(dst, os.path.join(ROOT, "public")).replace(os.sep, "/")
        sizes[rel] = os.path.getsize(dst)
        out_dims[rel] = enc_size

    # ---- build enriched slim JSON -----------------------------------------------------
    slim_template = json.load(open(OUT_JSON, encoding="utf-8"))
    slim_by_id = {s["id"]: s for s in slim_template["sites"]}
    # keep every existing slim field, then append the visual-archive fields
    SLIM_KEYS = [
        "id", "cat", "catLabel", "name", "en", "city", "country", "year", "arch",
        "people", "intro", "points", "scale", "mood", "plateCount", "hasDrawing",
    ]

    out_sites = []
    for site, views, cover_file in site_plans:
        base = slim_by_id.get(site["id"], {})
        out = {k: base[k] for k in SLIM_KEYS if k in base}
        # preserve anything unexpected that existed in the slim copy
        for k, v in base.items():
            if k not in out:
                out[k] = v

        views_sorted = sorted(views, key=lambda e: SLOT_ORDER.get(e["slot"], 9))
        photos = [v for v in views_sorted if v["kind"] != "drawing"]
        drawing = next((v for v in views_sorted if v["kind"] == "drawing"), None)

        def public_view(v):
            out_v = {k: v[k] for k in ("slot", "kind", "label", "src", "author", "lic", "page")}
            out_v["w"], out_v["h"] = out_dims[v["src"]]
            return out_v

        cover_src = next((v for v in views if v["_srcfile"] == cover_file), photos[0])
        thumb_rel = f"data/atlas-assets/thumbs/{webp_name(cover_file)}"
        thumb_size = out_dims[thumb_rel]
        full_im_size = out_dims[cover_src["src"]]

        out["hasFloorPlan"] = drawing is not None
        out["cover"] = {
            "thumb": thumb_rel,
            "full": cover_src["src"],
            "w": thumb_size[0],
            "h": thumb_size[1],
            "fullW": full_im_size[0],
            "fullH": full_im_size[1],
            "label": cover_src["label"],
            "author": cover_src["author"],
            "lic": cover_src["lic"],
            "page": cover_src["page"],
        }
        out["views"] = [public_view(v) for v in photos]
        out["floorPlan"] = public_view(drawing) if drawing else None
        out_sites.append(out)

    counts = dict(slim_template.get("counts", {}))
    counts.update(
        {
            "sites": len(out_sites),
            "plates": len(seen_full),
            "sitesWithDrawing": sum(1 for s in out_sites if s.get("hasDrawing")),
            "sitesWithFloorPlan": sum(1 for s in out_sites if s["hasFloorPlan"]),
            "thumbs": len(cover_files),
            "photos": sum(len(s["views"]) for s in out_sites),
        }
    )

    enriched = {
        "schema": slim_template.get("schema", full.get("schema")),
        "title": full.get("title", ""),
        "source": slim_template.get("source", full.get("source", "")),
        "assetBase": "data/atlas-assets/",
        "slotLabels": full.get("slotLabels", {}),
        "licenseNotice": full.get("licenseNotice", ""),
        "counts": counts,
        "categories": slim_template.get("categories", full.get("categories")),
        "categoryOrder": slim_template.get("categoryOrder", full.get("categoryOrder")),
        "sites": out_sites,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(enriched, f, ensure_ascii=False, separators=(",", ":"))

    total = sum(sizes.values())
    thumb_total = sum(v for k, v in sizes.items() if os.sep + "thumbs" + os.sep in k)
    full_total = total - thumb_total
    broken = [
        s["id"]
        for s in out_sites
        for v in ([s["cover"]] + s["views"] + ([s["floorPlan"]] if s["floorPlan"] else []))
        if not os.path.exists(os.path.join(ROOT, "public", v.get("src") or v.get("thumb")))
    ]
    print(f"plates: {len(seen_full)} full WebP + {len(cover_files)} cover thumbs = {len(sizes)} files")
    print(f"size: {total/1048576:.2f} MB total (full {full_total/1048576:.2f} MB + thumbs {thumb_total/1048576:.2f} MB)")
    print(f"public/data/libraries.json: {os.path.getsize(OUT_JSON)/1024:.1f} KB")
    print(f"sites: {len(out_sites)} · floor plans: {counts['sitesWithFloorPlan']} · photos: {counts['photos']}")
    print(f"missing referenced assets: {broken}")
    return 0 if not broken else 1


if __name__ == "__main__":
    sys.exit(main())
