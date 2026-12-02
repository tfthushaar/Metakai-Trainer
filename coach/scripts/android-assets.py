"""Launcher icons and splash screens for the Android build of Metakai Coach, from the member app's artwork."""
import glob
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, '..', 'app', 'assets')
RES = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
DENSITY = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

icon = Image.open(os.path.join(ART, 'icon.png')).convert('RGBA')
foreground = Image.open(os.path.join(ART, 'android-icon-foreground.png')).convert('RGBA')
mark = Image.open(os.path.join(ART, 'splash-icon.png')).convert('RGBA')

for name, k in DENSITY.items():
    folder = os.path.join(RES, f'mipmap-{name}')
    size = round(48 * k)
    icon.resize((size, size), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher.png'))
    # Round icons: the square icon inside a circle.
    mask = Image.new('L', (size, size), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    round_icon = icon.resize((size, size), Image.LANCZOS)
    round_icon.putalpha(mask)
    round_icon.save(os.path.join(folder, 'ic_launcher_round.png'))
    fg = round(108 * k)
    foreground.resize((fg, fg), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher_foreground.png'))

# Splash screens: the mark centred on black, at each existing splash size.
for path in glob.glob(os.path.join(RES, 'drawable*', 'splash.png')):
    w, h = Image.open(path).size
    canvas = Image.new('RGB', (w, h), (0, 0, 0))
    side = round(min(w, h) * 0.28)
    m = mark.resize((side, side), Image.LANCZOS)
    canvas.paste(m, ((w - side) // 2, (h - side) // 2), m)
    canvas.save(path)

colors = os.path.join(RES, 'values', 'ic_launcher_background.xml')
open(colors, 'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#000000</color>\n</resources>\n')
print('icons and splash screens written')
