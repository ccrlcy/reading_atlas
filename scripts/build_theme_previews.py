#!/usr/bin/env python3
"""Build lightweight MY LIBRARY theme preview thumbnails (zero external cost).

Takes the real in-app 3D room captures (one per theme, produced by the PR #8
verification pass) and compresses them into crisp 520px WebP thumbnails used by
the MY LIBRARY drawer (first-run starter cards, create-form theme picker and
space-card thumbnails).

Source captures are 1280x720 Chromium screenshots that include the ~64px
in-room HUD bar at the top; the bar is cropped out so only the actual 3D room
remains. Output is written to public/data/theme-previews/.

Usage:
  python3 scripts/build_theme_previews.py [--src /workspace/browser] [--out public/data/theme-previews]
"""
import argparse
import os
from PIL import Image

THEMES = {
    'classic-library': 'ra-pr8-room-classic.png',
    'cozy-reading-room': 'ra-pr8-room-cozy-reading-room.png',
    'modern-study': 'ra-pr8-room-modern-study.png',
}

# Top HUD bar height of the in-room captures (px) — trimmed so only the 3D room shows.
CROP_TOP = 64
TARGET_W = 520
QUALITY = 74


def main() -> None:
    repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default='/workspace/browser')
    ap.add_argument('--out', default=os.path.join(repo, 'public', 'data', 'theme-previews'))
    ap.add_argument('--preview', default='', help='optional dir to also write PNG previews for inspection')
    args = ap.parse_args()

    os.makedirs(args.out, exist_ok=True)
    if args.preview:
        os.makedirs(args.preview, exist_ok=True)

    for theme_id, filename in THEMES.items():
        src = os.path.join(args.src, filename)
        im = Image.open(src).convert('RGB')
        w, h = im.size
        box = (0, CROP_TOP, w, h)
        im = im.crop(box)
        tw = TARGET_W
        th = round(im.height * tw / im.width)
        im = im.resize((tw, th), Image.LANCZOS)
        dst = os.path.join(args.out, f'{theme_id}.webp')
        im.save(dst, 'WEBP', quality=QUALITY, method=6)
        print(f'{dst}  {tw}x{th}  {os.path.getsize(dst) / 1024:.1f} KB')
        if args.preview:
            im.save(os.path.join(args.preview, f'{theme_id}.png'))


if __name__ == '__main__':
    main()
