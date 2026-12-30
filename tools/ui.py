"""Canva で作った背景とアイコンを app/assets/ui に書き出す。

使い方: python obake-hamigaki/tools/ui.py
入力: 素材/raw/icons.png（緑背景・横3×縦2）、bg_tall.png（無いものは飛ばす）
"""
from PIL import Image
from cut import RAW, OUT, PNG, ROOT, key

NAMES = ['gear', 'back', 'camera', 'clock', 'bubble', 'star']
UI = OUT / 'ui'


def main():
    UI.mkdir(parents=True, exist_ok=True)
    sheet = RAW / 'icons.png'
    if sheet.exists():
        im = Image.open(sheet).convert('RGB')
        w, h = im.width // 3, im.height // 2
        cells = []
        for i, n in enumerate(NAMES):
            x, y = i % 3 * w, i // 3 * h
            part = RAW / f'_icon_{n}.png'
            im.crop((x, y, x + w, y + h)).save(part)
            icon = key(part)
            part.unlink()
            icon.save(PNG / f'おばけはみがき_icon_{n}.png')
            icon.thumbnail((192, 192), Image.LANCZOS)
            icon.save(UI / f'{n}.webp', quality=90)
            cells.append(icon)
        view = Image.new('RGB', (220 * 6, 220), (255, 248, 234))
        view.paste((41, 50, 92), (0, 110, 1320, 220))
        for i, c in enumerate(cells):
            view.paste(c, (i * 220 + (220 - c.width) // 2, (220 - c.height) // 2), c)
        view.save(ROOT / '素材' / 'アイコン一覧.png')
    for n in ('bg_tall',):
        p = RAW / f'{n}.png'
        if p.exists():
            im = Image.open(p).convert('RGB')
            im.thumbnail((1600, 1600), Image.LANCZOS)
            im.save(UI / f'{n}.webp', quality=92)
            print(n, im.size, (UI / f'{n}.webp').stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
