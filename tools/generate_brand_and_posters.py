#!/usr/bin/env python3
"""
IRON CROWN: WRESTLING REVOLUTION v1.1.0 — Brand Logo Kit & 4K Official Event Posters Pipeline
- Generates Primary, Horizontal, Compact App Icon, Monochrome, Transparent PNG, and SVG logos
- Generates 7 Official Event Posters in 4K Landscape, 4K Portrait, Square, and Mobile Wallpaper
  composited with REAL in-game 3D WebGL2 wrestler captures (when available in tools/renders/)
- Updates Android mipmap launcher icons to match brand identity
"""

import hashlib
import json
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT / "public" / "assets" / "brand"
POSTERS_WEB = ROOT / "public" / "assets" / "posters"
POSTERS_PACK = ROOT / "asset-packs" / "events_posters"
RENDERS_DIR = ROOT / "tools" / "renders"

EVENTS = [
    {
        "id": "main_revolution",
        "title": "IRON CROWN",
        "subtitle": "WRESTLING REVOLUTION",
        "tagline": "THE ULTIMATE PRO WRESTLING EXPERIENCE",
        "colors": ((18, 22, 34), (168, 24, 30), (235, 192, 54)),
        "renders": ["vektor-kron", "valeria-sterling", "marcus-vance"],
    },
    {
        "id": "grand_crown",
        "title": "GRAND CROWN",
        "subtitle": "THE BIGGEST NIGHT",
        "tagline": "LIVE FROM GRAND CROWN STADIUM • 75,000 STRONG",
        "colors": ((10, 18, 42), (34, 96, 196), (250, 204, 21)),
        "renders": ["vektor-kron", "tariq-al-mansoor"],
    },
    {
        "id": "iron_pulse",
        "title": "IRON PULSE",
        "subtitle": "WEEKLY SHOW",
        "tagline": "LIVE FLAGSHIP TELEVISION BROADCAST EVERY WEEK",
        "colors": ((24, 8, 12), (220, 38, 38), (248, 250, 252)),
        "renders": ["darius-cole", "julian-mercer"],
    },
    {
        "id": "womens_revolution",
        "title": "WOMEN'S REVOLUTION",
        "subtitle": "EMPRESSES OF THE RING",
        "tagline": "CHAMPIONSHIP GALA • WORLD & TAG TITLES ON THE LINE",
        "colors": ((28, 10, 42), (168, 52, 204), (250, 204, 21)),
        "renders": ["valeria-sterling", "nadia-volkov", "sora-hayashi"],
    },
    {
        "id": "hardcore_domination",
        "title": "HARDCORE DOMINATION",
        "subtitle": "NO DISQUALIFICATION",
        "tagline": "TABLES • LADDERS • CHAIRS • KENDO • SLEDGEHAMMER",
        "colors": ((24, 14, 8), (234, 88, 12), (252, 211, 77)),
        "renders": ["marcus-vance", "callum-macleod"],
    },
    {
        "id": "championship_night",
        "title": "CHAMPIONSHIP NIGHT",
        "subtitle": "EVERY TITLE DEFENDED",
        "tagline": "WORLD • INTERCONTINENTAL • WOMEN'S • TAG • HARDCORE",
        "colors": ((14, 14, 20), (180, 134, 24), (254, 240, 138)),
        "renders": ["vektor-kron", "valeria-sterling"],
    },
    {
        "id": "royal_crown_rumble",
        "title": "ROYAL CROWN RUMBLE",
        "subtitle": "EVERY ATHLETE FOR THEMSELVES",
        "tagline": "OVER THE TOP ROPE • ROAD TO GRAND CROWN",
        "colors": ((12, 16, 36), (185, 28, 28), (234, 179, 8)),
        "renders": ["zane-morales", "kenji-takahashi", "marcus-vance"],
    },
]


def load_font(size: int, bold: bool = True):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]
    for c in candidates:
        if Path(c).exists():
            return ImageFont.truetype(c, size)
    return ImageFont.load_default()


def write_svg_logos():
    BRAND_DIR.mkdir(parents=True, exist_ok=True)
    primary_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 600">
  <defs>
    <linearGradient id="gold3d" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFF7C2"/>
      <stop offset="45%" stop-color="#E5B832"/>
      <stop offset="78%" stop-color="#9A6B10"/>
      <stop offset="100%" stop-color="#FDE68A"/>
    </linearGradient>
    <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#334155"/>
      <stop offset="50%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#1E293B"/>
    </linearGradient>
    <linearGradient id="crimson" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#991B1B"/>
      <stop offset="50%" stop-color="#EF4444"/>
      <stop offset="100%" stop-color="#991B1B"/>
    </linearGradient>
  </defs>
  <!-- Aggressive Steel Championship Shield -->
  <polygon points="600,32 820,104 770,295 600,355 430,295 380,104" fill="url(#steel)" stroke="url(#gold3d)" stroke-width="10"/>
  <!-- Crown Emblem -->
  <polygon points="462,248 438,120 532,174 600,82 668,174 762,120 738,248" fill="url(#gold3d)" stroke="#FEF9C3" stroke-width="6"/>
  <rect x="462" y="254" width="276" height="24" rx="5" fill="url(#crimson)" stroke="#FDE68A" stroke-width="3"/>
  <polygon points="600,60 618,80 600,100 582,80" fill="#EF4444" stroke="#FFF7C2" stroke-width="3"/>
  <!-- Typography -->
  <text x="600" y="452" text-anchor="middle" font-family="DejaVu Sans, Arial Black, sans-serif" font-weight="900" font-size="112" letter-spacing="14" fill="url(#gold3d)" stroke="#090D16" stroke-width="4">IRON CROWN</text>
  <rect x="210" y="474" width="780" height="44" rx="4" fill="url(#crimson)"/>
  <text x="600" y="506" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800" font-size="28" letter-spacing="16" fill="#FFFFFF">WRESTLING REVOLUTION</text>
  <text x="600" y="562" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="18" letter-spacing="6" fill="#CBD5E1">CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS</text>
</svg>"""
    (BRAND_DIR / "iron-crown-logo-primary.svg").write_text(primary_svg, encoding="utf-8")

    horiz_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 320">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFF7C2"/><stop offset="55%" stop-color="#D4AF37"/><stop offset="100%" stop-color="#85580A"/></linearGradient>
  </defs>
  <polygon points="155,34 265,78 242,226 155,274 68,226 45,78" fill="#0F172A" stroke="url(#g)" stroke-width="8"/>
  <polygon points="88,200 76,112 124,146 155,86 186,146 234,112 222,200" fill="url(#g)" stroke="#FEF9C3" stroke-width="4"/>
  <rect x="88" y="206" width="134" height="16" rx="3" fill="#DC2626"/>
  <text x="310" y="156" font-family="DejaVu Sans, Arial Black, sans-serif" font-weight="900" font-size="102" letter-spacing="10" fill="url(#g)">IRON CROWN</text>
  <text x="314" y="210" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800" font-size="34" letter-spacing="15" fill="#EF4444">WRESTLING REVOLUTION</text>
  <text x="314" y="256" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="18" letter-spacing="5" fill="#94A3B8">CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS</text>
</svg>"""
    (BRAND_DIR / "iron-crown-logo-horizontal.svg").write_text(horiz_svg, encoding="utf-8")

    mono_svg = primary_svg.replace('url(#gold3d)', '#FFFFFF').replace('url(#steel)', 'none').replace('url(#crimson)', '#FFFFFF').replace('#EF4444', '#FFFFFF').replace('#CBD5E1', '#FFFFFF').replace('#090D16', 'none').replace('fill="#FFFFFF">WRESTLING REVOLUTION', 'fill="#000000">WRESTLING REVOLUTION')
    (BRAND_DIR / "iron-crown-logo-mono.svg").write_text(mono_svg, encoding="utf-8")

    icon_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><linearGradient id="gi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFF7C2"/><stop offset="55%" stop-color="#D4AF37"/><stop offset="100%" stop-color="#85580A"/></linearGradient></defs>
  <rect width="512" height="512" rx="96" fill="#070A12"/>
  <polygon points="256,44 438,118 398,370 256,458 114,370 74,118" fill="#0F172A" stroke="url(#gi)" stroke-width="14"/>
  <polygon points="134,324 114,182 198,238 256,130 314,238 398,182 378,324" fill="url(#gi)" stroke="#FEF9C3" stroke-width="7"/>
  <rect x="134" y="336" width="244" height="30" rx="6" fill="#DC2626"/>
  <polygon points="256,98 278,124 256,150 234,124" fill="#EF4444" stroke="#FFF7C2" stroke-width="4"/>
</svg>"""
    (BRAND_DIR / "iron-crown-icon.svg").write_text(icon_svg, encoding="utf-8")


def draw_crown_emblem(img: Image.Image, cx: int, cy: int, scale: float, mono: bool = False):
    d = ImageDraw.Draw(img)
    s = scale
    # Steel hexagonal shield
    shield = [
        (cx, cy - 1.35 * s), (cx + 1.55 * s, cy - 0.85 * s), (cx + 1.25 * s, cy + 0.72 * s),
        (cx, cy + 1.25 * s), (cx - 1.25 * s, cy + 0.72 * s), (cx - 1.55 * s, cy - 0.85 * s),
    ]
    gold = (255, 255, 255, 255) if mono else (235, 192, 54, 255)
    gold_hi = (255, 255, 255, 255) if mono else (254, 243, 199, 255)
    steel = (0, 0, 0, 0) if mono else (15, 23, 42, 245)
    crimson = (255, 255, 255, 255) if mono else (220, 38, 38, 255)

    d.polygon(shield, fill=steel, outline=gold, width=max(3, int(s * 0.08)))
    crown = [
        (cx - 0.95 * s, cy + 0.36 * s), (cx - 1.12 * s, cy - 0.56 * s), (cx - 0.44 * s, cy - 0.14 * s),
        (cx, cy - 0.92 * s), (cx + 0.44 * s, cy - 0.14 * s), (cx + 1.12 * s, cy - 0.56 * s), (cx + 0.95 * s, cy + 0.36 * s),
    ]
    d.polygon(crown, fill=gold, outline=gold_hi, width=max(2, int(s * 0.045)))
    d.rounded_rectangle([cx - 0.95 * s, cy + 0.42 * s, cx + 0.95 * s, cy + 0.64 * s], radius=max(2, int(s * 0.06)), fill=crimson, outline=gold_hi, width=max(1, int(s * 0.025)))
    # Top diamond gem
    gem = [(cx, cy - 1.14 * s), (cx + 0.16 * s, cy - 0.94 * s), (cx, cy - 0.74 * s), (cx - 0.16 * s, cy - 0.94 * s)]
    d.polygon(gem, fill=crimson, outline=gold_hi, width=max(1, int(s * 0.025)))


def build_brand_pngs_and_android_icons():
    BRAND_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Primary Transparent Logo (2048x1024)
    img = Image.new("RGBA", (2048, 1024), (0, 0, 0, 0))
    draw_crown_emblem(img, 1024, 310, 190, mono=False)
    d = ImageDraw.Draw(img)
    f_big = load_font(176, True)
    f_sub = load_font(52, True)
    f_cred = load_font(32, True)
    d.text((1028, 636), "IRON CROWN", font=f_big, fill=(0, 0, 0, 210), anchor="mm")
    d.text((1024, 630), "IRON CROWN", font=f_big, fill=(245, 206, 74, 255), anchor="mm")
    d.rounded_rectangle([380, 740, 1668, 822], radius=8, fill=(185, 28, 28, 245), outline=(250, 204, 21, 255), width=3)
    d.text((1024, 781), "W R E S T L I N G   R E V O L U T I O N", font=f_sub, fill=(255, 255, 255, 255), anchor="mm")
    d.text((1024, 886), "CREATED BY SARDAR MOBEEN  •  MOBEEN DIGITAL SOLUTIONS", font=f_cred, fill=(226, 232, 240, 255), anchor="mm")
    img.save(BRAND_DIR / "iron-crown-logo-primary.png")

    # 2. Monochrome White Transparent PNG (2048x1024)
    mono = Image.new("RGBA", (2048, 1024), (0, 0, 0, 0))
    draw_crown_emblem(mono, 1024, 310, 190, mono=True)
    dm = ImageDraw.Draw(mono)
    dm.text((1024, 630), "IRON CROWN", font=f_big, fill=(255, 255, 255, 255), anchor="mm")
    dm.text((1024, 781), "W R E S T L I N G   R E V O L U T I O N", font=f_sub, fill=(255, 255, 255, 255), anchor="mm")
    dm.text((1024, 886), "CREATED BY SARDAR MOBEEN  •  MOBEEN DIGITAL SOLUTIONS", font=f_cred, fill=(255, 255, 255, 220), anchor="mm")
    mono.save(BRAND_DIR / "iron-crown-logo-mono.png")

    # 3. Horizontal Transparent Logo (2400x640)
    hor = Image.new("RGBA", (2400, 640), (0, 0, 0, 0))
    draw_crown_emblem(hor, 320, 320, 170, mono=False)
    dh = ImageDraw.Draw(hor)
    dh.text((620, 210), "IRON CROWN", font=load_font(168, True), fill=(245, 206, 74, 255), anchor="lm")
    dh.text((624, 345), "WRESTLING REVOLUTION", font=load_font(62, True), fill=(239, 68, 68, 255), anchor="lm")
    dh.text((624, 430), "CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS", font=load_font(32, True), fill=(203, 213, 225, 255), anchor="lm")
    hor.save(BRAND_DIR / "iron-crown-logo-horizontal.png")

    # 4. Compact App Icon (1024x1024) + sync to Android mipmaps
    icon = Image.new("RGBA", (1024, 1024), (7, 10, 18, 255))
    di = ImageDraw.Draw(icon)
    # Radial studio highlight
    yy, xx = np.mgrid[0:1024, 0:1024]
    rad = np.exp(-(((xx - 512) ** 2 + (yy - 460) ** 2) / (2 * 340 ** 2)))
    bg = np.array(icon, dtype=np.float32)
    bg[:, :, 0] += rad * 64
    bg[:, :, 1] += rad * 44
    bg[:, :, 2] += rad * 12
    icon = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), "RGBA")
    draw_crown_emblem(icon, 512, 480, 275, mono=False)
    icon.save(BRAND_DIR / "iron-crown-app-icon.png")

    res = ROOT / "android" / "app" / "src" / "main" / "res"
    densities = {"mipmap-mdpi": 48, "mipmap-hdpi": 72, "mipmap-xhdpi": 96, "mipmap-xxhdpi": 144, "mipmap-xxxhdpi": 192}
    for folder, sz in densities.items():
        resized = icon.resize((sz, sz), Image.LANCZOS)
        for name in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
            p = res / folder / name
            if p.exists():
                resized.save(p)


def make_stadium_backdrop(w: int, h: int, c_dark, c_mid, c_accent, seed: int) -> Image.Image:
    """Create dramatic stadium spotlight, smoke haze, and spark backdrop."""
    rng = np.random.default_rng(seed)
    yy = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, dtype=np.float32)[None, :]

    base = np.zeros((h, w, 3), dtype=np.float32)
    for ch in range(3):
        base[:, :, ch] = c_dark[ch] * (1.0 - yy * 0.55) + c_mid[ch] * np.exp(-((yy - 0.38) / 0.36) ** 2) * 0.65

    # Overhead arena spotlight beams converging on center
    for sx, angle, width in [(0.15, 0.38, 0.08), (0.85, -0.38, 0.08), (0.50, 0.0, 0.14)]:
        dx = xx - (sx + yy * angle)
        beam = np.exp(-(dx / (width + yy * 0.09)) ** 2) * (1.0 - yy * 0.35) * 0.42
        for ch in range(3):
            base[:, :, ch] += beam * c_accent[ch]

    # Volumetric arena smoke bands near bottom
    smoke = (np.sin(xx * 9.0 + seed) * np.cos(yy * 7.0) * 0.5 + 0.5) * np.clip((yy - 0.52) / 0.48, 0, 1) * 34.0
    base += smoke[:, :, None]

    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    d = ImageDraw.Draw(img)
    # Glowing pyro sparks
    for _ in range(180):
        px = int(rng.uniform(0, w))
        py = int(rng.uniform(0, h))
        r = int(rng.uniform(max(1, w // 900), max(3, w // 260)))
        alpha = int(rng.uniform(110, 240))
        d.ellipse([px - r, py - r, px + r, py + r], fill=(c_accent[0], c_accent[1], c_accent[2], alpha))
    return img


def composite_wrestler_renders(canvas: Image.Image, render_ids: list):
    """Composite REAL in-game 3D WebGL2 wrestler captures onto the poster."""
    w, h = canvas.size
    loaded = []
    for rid in render_ids:
        p = RENDERS_DIR / f"{rid}.png"
        if p.exists():
            im = Image.open(p).convert("RGBA")
            # Key out ONLY the exact dark-navy studio background (5, 6, 10) connected to the image edges
            # so black wrestling gear, hair, and boots remain 100% solid!
            arr = np.array(im, dtype=np.float32)
            bg_ref = arr[4, 4, :3]
            dist = np.max(np.abs(arr[:, :, :3] - bg_ref[None, None, :]), axis=2)
            is_bg = dist < 10.0
            # Flood-fill background mask from outer border so interior dark trunks/hair are never punched out
            h_im, w_im = is_bg.shape
            mask_bg = np.zeros((h_im, w_im), dtype=bool)
            stack = [(0, 0), (0, w_im - 1), (h_im - 1, 0), (h_im - 1, w_im - 1)]
            for r0 in range(0, h_im, 8):
                stack.append((r0, 0))
                stack.append((r0, w_im - 1))
            for c0 in range(0, w_im, 8):
                stack.append((0, c0))
                stack.append((h_im - 1, c0))
            while stack:
                rr, cc = stack.pop()
                if rr < 0 or rr >= h_im or cc < 0 or cc >= w_im or mask_bg[rr, cc] or not is_bg[rr, cc]:
                    continue
                mask_bg[rr, cc] = True
                stack.append((rr + 1, cc))
                stack.append((rr - 1, cc))
                stack.append((rr, cc + 1))
                stack.append((rr, cc - 1))
            alpha_img = Image.fromarray(np.where(mask_bg, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.2))
            arr[:, :, 3] = np.array(alpha_img, dtype=np.float32)
            loaded.append(Image.fromarray(arr.astype(np.uint8), "RGBA"))

    if not loaded:
        return

    count = len(loaded)
    for i, hero in enumerate(loaded):
        is_center = (i == 0)
        target_h = int(h * (0.76 if is_center else 0.64))
        scale = target_h / max(1, hero.height)
        target_w = int(hero.width * scale)
        rh = hero.resize((target_w, target_h), Image.LANCZOS)

        if count == 1:
            cx = w // 2
        elif count == 2:
            cx = int(w * (0.34 if i == 0 else 0.66))
        else:
            cx = int(w * (0.50 if i == 0 else 0.24 if i == 1 else 0.76))
        cy = int(h * (0.54 if is_center else 0.58))
        canvas.alpha_composite(rh, (cx - target_w // 2, cy - target_h // 2))


def render_poster_variant(ev: dict, w: int, h: int, out_path: Path, seed: int):
    c_dark, c_mid, c_acc = ev["colors"]
    canvas = make_stadium_backdrop(w, h, c_dark, c_mid, c_acc, seed)
    composite_wrestler_renders(canvas, ev["renders"])

    # Bottom cinematic dark vignette for crisp poster typography
    vig = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dv = ImageDraw.Draw(vig)
    for row in range(int(h * 0.52), h):
        frac = max(0.0, (row - h * 0.52) / (h * 0.48))
        a = int((frac ** 1.4) * 238)
        dv.line([(0, row), (w, row)], fill=(6, 8, 15, a))
    canvas.alpha_composite(vig)

    # Crown emblem top-center
    emblem_s = min(w, h) * 0.068
    draw_crown_emblem(canvas, w // 2, int(h * 0.10), emblem_s, mono=False)

    d = ImageDraw.Draw(canvas)
    border = max(4, min(w, h) // 180)
    d.rectangle([border * 3, border * 3, w - border * 3, h - border * 3], outline=(*c_acc, 210), width=border)

    title_sz = max(36, int(min(w, h) * 0.095))
    sub_sz = max(20, int(min(w, h) * 0.042))
    tag_sz = max(14, int(min(w, h) * 0.024))
    cred_sz = max(12, int(min(w, h) * 0.019))

    f_title = load_font(title_sz, True)
    f_sub = load_font(sub_sz, True)
    f_tag = load_font(tag_sz, True)
    f_cred = load_font(cred_sz, True)

    ty = int(h * 0.77)
    d.text((w // 2 + 4, ty + 4), ev["title"], font=f_title, fill=(0, 0, 0, 220), anchor="mm")
    d.text((w // 2, ty), ev["title"], font=f_title, fill=(*c_acc, 255), anchor="mm")

    sy = int(h * 0.855)
    d.text((w // 2, sy), ev["subtitle"], font=f_sub, fill=(255, 255, 255, 255), anchor="mm")
    d.text((w // 2, int(h * 0.912)), ev["tagline"], font=f_tag, fill=(226, 232, 240, 235), anchor="mm")
    d.text((w // 2, int(h * 0.955)), "IRON CROWN: WRESTLING REVOLUTION  •  CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS", font=f_cred, fill=(*c_acc, 230), anchor="mm")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(out_path, format="JPEG", quality=91, optimize=True)


def main():
    write_svg_logos()
    build_brand_pngs_and_android_icons()
    POSTERS_WEB.mkdir(parents=True, exist_ok=True)
    POSTERS_PACK.mkdir(parents=True, exist_ok=True)

    poster_manifest = []
    for i, ev in enumerate(EVENTS):
        # Compact web gallery preview (1280x720) bundled in base APK
        web_out = POSTERS_WEB / f"{ev['id']}.jpg"
        render_poster_variant(ev, 1280, 720, web_out, seed=100 + i * 7)

        # Full 4K & multi-aspect variants inside downloadable events_posters pack!
        variants = [
            ("4k_landscape", 3840, 2160),
            ("4k_portrait", 2160, 3840),
            ("square_2k", 2048, 2048),
            ("mobile_wallpaper", 1440, 3120),
        ]
        for vname, vw, vh in variants:
            out_p = POSTERS_PACK / f"{ev['id']}_{vname}.jpg"
            render_poster_variant(ev, vw, vh, out_p, seed=200 + i * 13 + vw)
            poster_manifest.append({"event": ev["id"], "variant": vname, "file": out_p.name, "bytes": out_p.stat().st_size, "res": f"{vw}x{vh}"})
        print(f"  Generated 4K poster suite for: {ev['title']} — {ev['subtitle']}")

    with open(POSTERS_PACK / "posters_index.json", "w", encoding="utf-8") as f:
        json.dump(poster_manifest, f, indent=2)
    print(f"DONE! Brand Kit + {len(EVENTS)} 4K Event Poster suites ({len(poster_manifest)} high-res files) built.")


if __name__ == "__main__":
    main()
