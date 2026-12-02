"""
Text-only icons for Metakai Train and Metakai Coach: the word "metakai" in Inter, white on black. The
product has no logo of its own (gyms upload theirs), but phones and browsers need an icon file, so it
is just the name. Run from the repository root:

    python scripts/make_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "app" / "assets"
PUBLIC = ROOT / "app" / "public" / "icons"
COACH = ROOT / "coach" / "public"
FONT = ROOT / "app" / "node_modules" / "@expo-google-fonts" / "inter" / "700Bold" / "Inter_700Bold.ttf"

BLACK = (0, 0, 0, 255)
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)


def text_image(size: int, text: str, scale: float, bg=BLACK, fg=WHITE, width: float = 0.86) -> Image.Image:
    """`text` centred on a square, its cap height `scale` of the square, no wider than `width` of it."""
    img = Image.new("RGBA", (size, size), bg)
    draw = ImageDraw.Draw(img)
    font_size = int(size * scale / 0.727)  # Inter's cap height is about 0.727 of its size
    font = ImageFont.truetype(str(FONT), font_size)
    left, top, right, bottom = draw.textbbox((0, 0), text, font=font)
    w, h = right - left, bottom - top
    while w > size * width and font_size > 8:  # long words shrink to fit
        font_size = int(font_size * 0.94)
        font = ImageFont.truetype(str(FONT), font_size)
        left, top, right, bottom = draw.textbbox((0, 0), text, font=font)
        w, h = right - left, bottom - top
    draw.text(((size - w) / 2 - left, (size - h) / 2 - top), text, font=font, fill=fg)
    return img


def main():
    word = "metakai"
    text_image(1024, word, 0.2).save(ASSETS / "icon.png")
    # Adaptive icons: the launcher shows only the middle 66%, so the word stays well inside it.
    text_image(1024, word, 0.12, bg=CLEAR, width=0.56).save(ASSETS / "android-icon-foreground.png")
    Image.new("RGBA", (1024, 1024), BLACK).save(ASSETS / "android-icon-background.png")
    text_image(1024, word, 0.12, bg=CLEAR, width=0.56).save(ASSETS / "android-icon-monochrome.png")
    text_image(1024, word, 0.13, bg=CLEAR).save(ASSETS / "splash-icon.png")
    text_image(96, word, 0.2).save(ASSETS / "favicon.png")
    text_image(96, word, 0.2, bg=CLEAR).save(ASSETS / "notification-icon.png")
    for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
        text_image(size, word, 0.2).save(PUBLIC / name)
    text_image(192, word, 0.2).save(COACH / "favicon.png")
    print("Text-only icons written")


if __name__ == "__main__":
    main()
