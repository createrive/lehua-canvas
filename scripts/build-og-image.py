"""Compose web/public/og.png from the same assets the hero uses.

Social scrapers render OG cards small, so this is a deliberately calmer arrangement than the live
hero: wordmark and tagline on the left, a fan of real showcase covers and the figure on the right.
Re-run after changing the showcase picks or the hero figure.

Requires Pillow and a CJK font (Microsoft YaHei on Windows, falls back to any font listed below).

Usage:  python scripts/build-og-image.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "web" / "public"
MANIFEST = ROOT / "web" / "src" / "pages" / "home" / "showcase-manifest.json"
OUT = PUBLIC / "og.png"

WIDTH, HEIGHT = 1200, 630
INK = (7, 6, 13)
TEXT = (245, 243, 255)
MUTED = (160, 155, 187)
VIOLET = (124, 92, 255)
VIOLET_SOFT = (167, 139, 250)

FONT_CANDIDATES = [
    "C:/Windows/Fonts/msyhbd.ttc",
    "C:/Windows/Fonts/msyh.ttc",
    "C:/Windows/Fonts/simhei.ttf",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
]


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    raise SystemExit(f"No CJK font found. Tried: {FONT_CANDIDATES}")


def radial_glow(size: tuple[int, int], color: tuple[int, int, int], strength: float) -> Image.Image:
    """A soft circular falloff, drawn small and upscaled so the gradient stays smooth and cheap."""
    small = Image.new("L", (128, 128), 0)
    draw = ImageDraw.Draw(small)
    for step in range(64, 0, -1):
        alpha = int(255 * strength * (step / 64) ** 2.2)
        draw.ellipse((64 - step, 64 - step, 64 + step, 64 + step), fill=alpha)
    mask = small.resize(size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(size[0] // 40))
    layer = Image.new("RGB", size, color)
    out = Image.new("RGBA", size)
    out.paste(layer, (0, 0), mask)
    return out


def rounded(image: Image.Image, radius: int) -> Image.Image:
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, image.width - 1, image.height - 1), radius, fill=255)
    out = image.convert("RGBA")
    out.putalpha(mask)
    return out


def cover(path: Path, width: int, height: int) -> Image.Image:
    image = Image.open(path).convert("RGB")
    scale = max(width / image.width, height / image.height)
    image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
    left = (image.width - width) // 2
    top = (image.height - height) // 2
    return rounded(image.crop((left, top, left + width, top + height)), 14)


def main() -> None:
    canvas = Image.new("RGB", (WIDTH, HEIGHT), INK)

    # Portal glow behind the art side, plus a cooler wash bottom-left for depth.
    glow = radial_glow((820, 820), VIOLET, 0.62)
    canvas.paste(glow, (505, -95), glow)
    wash = radial_glow((640, 640), (76, 58, 214), 0.30)
    canvas.paste(wash, (-120, 260), wash)

    draw = ImageDraw.Draw(canvas)

    # Ring
    cx, cy, r = 880, 318, 214
    ring = Image.new("RGBA", (WIDTH, HEIGHT))
    ImageDraw.Draw(ring).ellipse((cx - r, cy - r, cx + r, cy + r), outline=(*VIOLET_SOFT, 190), width=3)
    ring = ring.filter(ImageFilter.GaussianBlur(2))
    canvas.paste(ring, (0, 0), ring)

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    picks = [manifest["hero"][i] for i in (6, 1, 10, 2, 7)]
    # Fanned around the ring, front-most first so later cards tuck behind.
    layout = [(-16, 470, 128, 196), (13, 638, 58, 142), (-9, 848, 52, 156), (15, 992, 214, 140), (-13, 686, 392, 146)]
    for item, (angle, x, y, width) in zip(picks, layout):
        source = PUBLIC / item["image"].lstrip("/")
        if not source.exists():
            continue
        card = cover(source, width, round(width * 4 / 3))
        card = card.rotate(angle, resample=Image.BICUBIC, expand=True)
        canvas.paste(card, (x, y), card)

    figure_path = PUBLIC / "hero-figure.webp"
    if figure_path.exists():
        figure = Image.open(figure_path).convert("RGBA")
        height = 330
        figure = figure.resize((round(figure.width * height / figure.height), height), Image.LANCZOS)
        canvas.paste(figure, (cx - figure.width // 2 - 20, cy + r - height + 84), figure)

    # Left column
    badge_font = load_font(20)
    title_font = load_font(84)
    tagline_font = load_font(38)
    body_font = load_font(22)

    x = 72
    badge = "海报 · PPT 插图 · 汇报配图"
    bw = draw.textlength(badge, font=badge_font)
    draw.rounded_rectangle((x, 150, x + bw + 36, 194), 22, fill=(38, 28, 74), outline=(*VIOLET_SOFT, 120))
    draw.text((x + 18, 163), badge, font=badge_font, fill=VIOLET_SOFT)

    # Title is justified to the tagline's width, same as the live hero.
    draw.text((x, 330), "把 ", font=tagline_font, fill=TEXT)
    lead = draw.textlength("把 ", font=tagline_font)
    draw.text((x + lead, 330), "想法", font=tagline_font, fill=VIOLET_SOFT)
    draw.text((x + lead + draw.textlength("想法", font=tagline_font), 330), " 画出来", font=tagline_font, fill=TEXT)
    tagline_width = draw.textlength("把 想法 画出来", font=tagline_font)
    draw.text((x, 216), "乐", font=title_font, fill=TEXT)
    draw.text((x + tagline_width - draw.textlength("画", font=title_font), 216), "画", font=title_font, fill=TEXT)

    draw.text((x, 406), "写一句描述就出图，再把结果摆上画布：", font=body_font, fill=MUTED)
    draw.text((x, 442), "对比方案、局部修改、接着迭代。", font=body_font, fill=MUTED)
    draw.text((x, 508), "AI 生图工作台 · canvas.lehua.chat", font=body_font, fill=(120, 115, 145))

    canvas.save(OUT, "PNG", optimize=True)
    print(f"wrote {OUT.relative_to(ROOT)}  {OUT.stat().st_size / 1024:.0f} KB  {canvas.size}")


if __name__ == "__main__":
    main()
