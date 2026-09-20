"""Regenerate the homepage showcase: pinned prompt picks -> local WebP covers + a static manifest.

The homepage used to select its covers at runtime, which meant waiting on ~1 MB of registry JSON
before a single image request could even start. This bakes the selection into the bundle instead,
so the hero paints immediately.

Picks are pinned by title so the landing page does not change shape on its own when the upstream
registry reorders. Re-run this after editing HERO_PICKS / WALL_PICKS, or to refresh covers.

Requires Python 3.11+ with Pillow (`pip install pillow`). Not part of `npm run build` on purpose —
it writes committed assets and should only run when someone intends to change them. The project has
no Node image library and `npm install sharp` currently fails on a peer-dependency conflict.

Usage:  python scripts/build-home-showcase.py
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

REGISTRY = "https://raw.githubusercontent.com/yukkcat/image-prompts/main/dist/prompts.json"
ROOT = Path(__file__).resolve().parent.parent
IMAGE_DIR = ROOT / "web" / "public" / "showcase"
MANIFEST = ROOT / "web" / "src" / "pages" / "home" / "showcase-manifest.json"
INDEX_HTML = ROOT / "web" / "index.html"

# Hero slots carrying the highest --depth in hero-orbit.tsx, i.e. the frames a visitor reads first.
PRELOAD_SLOTS = (6, 1)

# Hero covers sit behind the floating cards at roughly 120-220px wide; the wall renders up to ~600px.
HERO_WIDTH = 480
WALL_WIDTH = 900
WEBP_QUALITY = 80

# Editorial fashion and poster work, picked by eye off a contact sheet of the registry.
# Titles are the stable key. Ordered so the strongest frames land in the orbit's front slots
# (hero index 6, 1, 10 and 2 carry the highest --depth in hero-orbit.tsx).
HERO_PICKS = [
    "怀旧动漫风电影海报",
    "黑色高定酒店套房写真",
    "双重曝光时尚肖像",
    "金色吊坠项链",
    "可爱珐琅别针",
    "都市飞鸟街头肖像",
    "都市落日时尚大片",
    "红跑道低角度夏日人像",
    "东京街头胶片人像",
    "原创宝可梦生成",
    "黑白排版侧脸肖像海报",
    "屋顶球场日落人像",
    "梦幻海底场景冰棍",
    "巨型游戏手柄街头 Campaign",
]

WALL_PICKS = [
    "唱片公司楼梯间写真人像",
    "Logo造型创意书架",
    "Y2K 金色时刻人像",
    "剪影艺术",
    "黑白时尚人像拼贴海报",
    "彩色矢量艺术海报",
    "运动时尚三联 Campaign",
    "定制Q版钥匙扣",
    "韩系极简氛围感少女写真",
    "Emoji簇绒地毯",
    "社交媒体相框融合",
    "Emoji奶油冰淇淋",
]

BLOCKED_TAGS = {"nsfw", "cosplay", "类脑"}


def fetch_registry() -> list[dict]:
    request = urllib.request.Request(REGISTRY, headers={"User-Agent": "infinite-canvas-showcase"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def resolve(prompts: list[dict], titles: list[str]) -> list[dict]:
    """Newest entry wins when a title repeats; a missing title is a hard error, not a silent gap."""
    by_title: dict[str, dict] = {}
    for prompt in prompts:
        if not prompt.get("coverUrl"):
            continue
        if {tag.strip().lower() for tag in prompt.get("tags", [])} & BLOCKED_TAGS:
            continue
        by_title.setdefault(prompt["title"], prompt)

    resolved, missing = [], []
    for title in titles:
        match = by_title.get(title)
        if match:
            resolved.append(match)
        else:
            missing.append(title)
    if missing:
        raise SystemExit(f"These pinned titles are no longer in the registry: {missing}")
    return resolved


def unwrap_camo(url: str) -> str:
    """GitHub's camo proxy 403s outside a github.com page, but hex-encodes the origin URL in its path."""
    parts = urllib.parse.urlsplit(url)
    if parts.netloc != "camo.githubusercontent.com":
        return url
    encoded = parts.path.strip("/").split("/")[-1]
    try:
        decoded = bytes.fromhex(encoded).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return url
    return decoded if decoded.startswith("http") else url


def download(url: str) -> bytes:
    """Some cover hosts (twimg, forum uploads) 403 a bare request, so send browser-ish headers."""
    url = unwrap_camo(url)
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
        "Accept": "image/avif,image/webp,image/png,image/*,*/*;q=0.8",
        "Referer": f"{urllib.parse.urlsplit(url).scheme}://{urllib.parse.urlsplit(url).netloc}/",
    }
    last: Exception | None = None
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(request, timeout=45) as response:
                return response.read()
        except Exception as error:  # noqa: BLE001 - retried, then reported per cover
            last = error
            time.sleep(1 + attempt)
    raise RuntimeError(f"{url} -> {last}")


def write_cover(prompt: dict, slot: str, index: int, width: int) -> tuple[str, int]:
    image = Image.open(io.BytesIO(download(prompt["coverUrl"])))
    image = image.convert("RGB")
    if image.width > width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)

    # Content hash in the filename lets _headers mark these immutable; regenerating a cover changes
    # the name, so browsers pick it up without a revalidation round trip on every visit.
    buffer = io.BytesIO()
    image.save(buffer, "WEBP", quality=WEBP_QUALITY, method=6)
    payload = buffer.getvalue()
    digest = hashlib.sha256(payload).hexdigest()[:8]
    name = f"{slot}-{index:02d}.{digest}.webp"
    (IMAGE_DIR / name).write_bytes(payload)
    return name, len(payload)


def build_slot(prompts: list[dict], slot: str, width: int) -> list[dict]:
    """One unreachable cover should name itself, not abort the whole regeneration."""
    def attempt(item: tuple[int, dict]):
        index, prompt = item
        try:
            return write_cover(prompt, slot, index, width), None
        except Exception as error:  # noqa: BLE001 - surfaced in the summary below
            return None, f"{prompt['title']}: {error}"

    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(attempt, enumerate(prompts)))

    entries: list[dict] = []
    failures: list[str] = []
    for prompt, (written, failure) in zip(prompts, results):
        if failure or not written:
            failures.append(failure or prompt["title"])
            continue
        name, size = written
        entries.append(
            {
                "id": prompt["id"],
                "title": prompt["title"],
                "prompt": prompt["prompt"],
                "tags": prompt.get("tags", [])[:3],
                "image": f"/showcase/{name}",
            }
        )
        print(f"  {name}  {size / 1024:6.1f} KB  {prompt['title']}")
    for failure in failures:
        print(f"  SKIPPED  {failure}")
    return entries


def write_preloads(hero: list[dict]) -> None:
    """Covers are content-hashed, so the preload hints have to be rewritten alongside them."""
    newline = chr(10)
    start = "<!-- showcase-preload:start -->"
    end = "<!-- showcase-preload:end -->"
    html = INDEX_HTML.read_text(encoding="utf-8")
    picks = [hero[slot] for slot in PRELOAD_SLOTS if slot < len(hero)]
    links = [f'        <link rel="preload" as="image" href="{item["image"]}" fetchpriority="high" />' for item in picks]
    block = newline.join([f"        {start}", *links, f"        {end}"])

    if start in html and end in html:
        head = html[: html.index(start)].rstrip()
        tail = html[html.index(end) + len(end) :].lstrip(" ")
        html = head + newline + block + tail
    else:
        html = html.replace("    </head>", block + newline + "    </head>", 1)

    INDEX_HTML.write_text(html, encoding="utf-8", newline=newline)
    print("  preloads -> " + ", ".join(item["image"] for item in picks))


def main() -> None:
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    for stale in IMAGE_DIR.glob("*.webp"):
        stale.unlink()

    prompts = fetch_registry()
    print(f"registry: {len(prompts)} prompts\n")

    print("hero:")
    hero = build_slot(resolve(prompts, HERO_PICKS), "hero", HERO_WIDTH)
    print("\nwall:")
    wall = build_slot(resolve(prompts, WALL_PICKS), "wall", WALL_WIDTH)

    MANIFEST.write_text(
        json.dumps({"hero": hero, "wall": wall}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    write_preloads(hero)

    total = sum(path.stat().st_size for path in IMAGE_DIR.glob("*.webp"))
    print(f"\nwrote {MANIFEST.relative_to(ROOT)} and {len(hero) + len(wall)} covers, {total / 1024:.0f} KB total")


if __name__ == "__main__":
    sys.exit(main())
