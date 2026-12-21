"""Uygulama simgelerini üretir: python scripts/simge.py (Pillow gerekir)."""
from pathlib import Path
from PIL import Image, ImageDraw

B = 1024
im = Image.new("RGB", (B, B), "#1b64be")
c = ImageDraw.Draw(im)
# Yükselen üç çubuk: harcama grafiği.
for i, (ust, renk) in enumerate([(560, "#9dc8f7"), (430, "#cce3fd"), (290, "#ffffff")]):
    x = 262 + i * 180
    c.rounded_rectangle((x, ust, x + 140, 740), radius=36, fill=renk)
klasor = Path(__file__).parent.parent / "icons"
for n in (180, 192, 512):
    im.resize((n, n), Image.LANCZOS).save(klasor / f"icon-{n}.png", optimize=True)
