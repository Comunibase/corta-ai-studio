"""Passo 60: ícones PWA redondos, sem aresta quadrada.

Fonte: public/logo-full.png (transparente). Recorta só o C (sem o texto e
sem badge), centraliza menor sobre o fundo da marca preenchendo todo o
quadrado. Assim a máscara redonda do Android não corta canto nenhum e não
aparece o quadrado interno que o Jefferson viu no celular.

Uso: python3 scripts/generate-icons.py  (requer Pillow)
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
ICONS = PUBLIC / "icons"

BG_TOP = (20, 16, 51)
BG_BOTTOM = (58, 24, 110)


def extract_mark() -> Image.Image:
    logo = Image.open(PUBLIC / "logo-full.png").convert("RGBA")
    width, height = logo.size
    left = logo.crop((0, 0, int(width * 0.29), height))
    bbox = left.getchannel("A").getbbox()
    if bbox is None:
        raise SystemExit("logo-full.png sem conteúdo no recorte do C")
    return left.crop(bbox)


def background(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), BG_TOP)
    pixels = img.load()
    for y in range(size):
        t = y / max(size - 1, 1)
        color = tuple(round(BG_TOP[i] + (BG_BOTTOM[i] - BG_TOP[i]) * t) for i in range(3))
        for x in range(size):
            pixels[x, y] = color
    return img.convert("RGBA")


def compose(mark: Image.Image, size: int, fraction: float) -> Image.Image:
    canvas = background(size)
    target = round(size * fraction)
    scale = target / max(mark.size)
    resized = mark.resize(
        (max(1, round(mark.width * scale)), max(1, round(mark.height * scale))),
        Image.LANCZOS,
    )
    canvas.alpha_composite(resized, ((size - resized.width) // 2, (size - resized.height) // 2))
    return canvas


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    mark = extract_mark()
    print(f"C recortado: {mark.width}x{mark.height}")
    outputs = {
        "icon-192.png": (192, 0.72),
        "icon-512.png": (512, 0.72),
        "icon-maskable-192.png": (192, 0.58),
        "icon-maskable-512.png": (512, 0.58),
        "apple-touch-icon.png": (180, 0.72),
        "favicon-32.png": (32, 0.82),
        "favicon-16.png": (16, 0.82),
    }
    for name, (size, fraction) in outputs.items():
        compose(mark, size, fraction).convert("RGB").save(ICONS / name, optimize=True)
        print(f"{name}: {size}x{size} logo {round(fraction * 100)}%")
    mark_out = mark.copy()
    mark_out.thumbnail((512, 512), Image.LANCZOS)
    mark_out.save(PUBLIC / "logo-mark.png", optimize=True); compose(mark, 192, 0.72).convert("RGB").save(PUBLIC / "favicon.png", optimize=True); compose(mark, 64, 0.82).save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)]); [(ICONS / n).unlink(missing_ok=True) for n in ("maskable-192.png", "maskable-512.png")]
    print(f"logo-mark.png: {mark_out.width}x{mark_out.height}")


if __name__ == "__main__":
    main()
