#!/usr/bin/env python3
"""
scripts/optimize_icons.py
Reduce los iconos comunes (public/assets/icons) y los de cada modo (public/assets/modes/<modo>) a 256x256 con paleta de 256 colores (PNG con alfa).
En pantalla se muestran como mucho a 80 px, así que 256 px cubre pantallas de densidad 3x.
Se puede ejecutar varias veces: los iconos ya optimizados se omiten.
"""

import glob
import os
from PIL import Image

ICON_SIZE = 256
ICON_PATTERNS = [
    os.path.join("public", "assets", "icons", "*", "*.png"),
    os.path.join("public", "assets", "modes", "*", "*", "*.png"),
]


def save_optimized(img, dest_file):
    icon = img.convert("RGBA").resize((ICON_SIZE, ICON_SIZE), Image.Resampling.LANCZOS)
    # FASTOCTREE es el método de Pillow que conserva el canal alfa.
    icon.quantize(256, method=Image.Quantize.FASTOCTREE).save(dest_file, format="PNG", optimize=True)


def main():
    files = sorted(path for pattern in ICON_PATTERNS for path in glob.glob(pattern))
    before = sum(os.path.getsize(f) for f in files)
    for path in files:
        with Image.open(path) as img:
            if img.mode == "P" and img.size == (ICON_SIZE, ICON_SIZE):
                continue
            img.load()
            save_optimized(img, path)
    after = sum(os.path.getsize(f) for f in files)
    print(f"{len(files)} iconos: {before / 1024:.0f} KiB -> {after / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
