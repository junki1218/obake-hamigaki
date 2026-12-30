"""緑背景の絵を切り抜き、おばけを4色にして app/assets に書き出す。

使い方: python obake-hamigaki/tools/cut.py
入力: 素材/raw/{ghost1..5,hood2,germ,brush}.png
出力: app/assets/{名前}_{色a..d}.webp と germ.webp、確認用の 素材/一覧.png
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / '素材' / 'raw', ROOT / 'app' / 'assets'
TINTS = {'a': None, 'b': (250, 184, 202), 'c': (168, 222, 156), 'd': (250, 218, 120)}
SIZE = 640
PNG = ROOT / '素材' / 'png'  # 素材ライブラリに置く透過PNG


def hood_keep(size):
    """フード(hood2.png)のうち、色を付けないところ。目・角・歯・ほほ"""
    m = Image.new('L', size, 0)
    d = ImageDraw.Draw(m)
    for x, y, r in [(401, 355, 56), (623, 355, 56), (327, 435, 29), (697, 434, 28)]:
        d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    d.polygon([(300, 150), (370, 150), (399, 214), (385, 238), (362, 256), (336, 266), (300, 262)], fill=255)
    d.polygon([(724, 150), (654, 150), (626, 214), (640, 238), (664, 256), (690, 265), (724, 262)], fill=255)
    d.polygon([(388, 474), (412, 461), (441, 457), (446, 510), (388, 510)], fill=255)
    d.polygon([(636, 474), (612, 461), (582, 457), (578, 510), (636, 510)], fill=255)
    return m.filter(ImageFilter.GaussianBlur(1.5))


def key(path, keep=None):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = im.shape
    k = max(4, w // 50)
    corners = np.concatenate([im[:k, :k], im[:k, -k:], im[-k:, :k], im[-k:, -k:]]).reshape(-1, 3)
    bg = np.median(corners, axis=0)
    full = bg[1] - max(bg[0], bg[2])
    if full < 60:
        raise SystemExit(f'{path.name}: 背景が緑ではない {bg}')
    green = im[..., 1] - np.maximum(im[..., 0], im[..., 2])
    a = 1 - np.clip((green / full - 0.08) / 0.72, 0, 1)
    # ふちに混ざった緑を引いて、元の色に戻す
    rgb = np.clip((im - (1 - a[..., None]) * bg) / np.maximum(a[..., None], 0.05), 0, 255)
    rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]))
    ys, xs = np.where(a > 0.5)
    box = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    edge = min(box[0], box[1], w - box[2], h - box[3])
    print(f'{path.name}: {w}x{h} 背景{bg.astype(int).tolist()} 余白{edge}px 絵{box[2]-box[0]}x{box[3]-box[1]}')
    rgba = np.dstack([rgb, a * 255]).astype(np.uint8)[box[1]:box[3], box[0]:box[2]]
    out = Image.fromarray(rgba)
    out.thumbnail((SIZE, SIZE), Image.LANCZOS)
    if keep:
        return out, keep((w, h)).crop(box).resize(out.size, Image.LANCZOS)
    return out


def tint(im, color, keep=None):
    """粘土の白い部分だけに色をのせる。目・ほほ・小物の色は残す"""
    if keep is not None:
        color = color or (252, 248, 240)  # 白も塗り直して、ふちに残る色を消す
    if color is None:
        return im
    p = np.asarray(im).astype(np.float32)
    rgb = p[..., :3]
    hi, lo = rgb.max(-1), rgb.min(-1)
    sat = (hi - lo) / np.maximum(hi, 1)
    # ほほと口は赤みで見分ける。濃さだけで分けると、粘土の影がまだらに残る
    pink = (rgb[..., 0] - rgb[..., 1]) / np.maximum(hi, 1)
    blue = (rgb[..., 2] - rgb[..., 0]) / np.maximum(hi, 1)  # ぼうし・マント・柄は青寄り、粘土は黄寄り
    m = (np.clip((0.36 - sat) / 0.10, 0, 1) * np.clip((0.15 - pink) / 0.05, 0, 1)
         * np.clip((0.08 - blue) / 0.05, 0, 1))[..., None]
    if keep is not None:
        m = (1 - np.asarray(keep).astype(np.float32)[..., None] / 255)
    painted = hi[..., None] / 255 * np.array(color, np.float32)
    p[..., :3] = rgb * (1 - m) + painted * m
    return Image.fromarray(p.clip(0, 255).astype(np.uint8))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    PNG.mkdir(parents=True, exist_ok=True)
    made = []
    for name in [f'ghost{i}' for i in range(1, 6)] + ['hood']:
        base, keep = key(RAW / 'hood2.png', hood_keep) if name == 'hood' else (key(RAW / f'{name}.png'), None)
        for c, col in TINTS.items():
            im = tint(base, col, keep)
            im.save(OUT / f'{name}_{c}.webp', quality=88)
            im.save(PNG / f'おばけはみがき_{name}_{c}.png')
            made.append(im)
    germ = key(RAW / 'germ.png')
    germ.thumbnail((256, 256), Image.LANCZOS)
    germ.save(OUT / 'germ.webp', quality=88)
    germ.save(PNG / 'おばけはみがき_germ.png')
    made.append(germ)
    brush = key(RAW / 'brush.png')
    brush.save(OUT / 'brush.webp', quality=88)
    brush.save(PNG / 'おばけはみがき_brush.png')
    made.append(brush)
    cell, cols = 230, 4
    rows = -(-len(made) // cols)
    sheet = Image.new('RGB', (cell * cols, cell * rows), (70, 84, 130))
    for i, im in enumerate(made):
        t = im.copy(); t.thumbnail((cell - 16, cell - 16))
        sheet.paste(t, (i % cols * cell + (cell - t.width) // 2, i // cols * cell + (cell - t.height) // 2), t)
    sheet.save(ROOT / '素材' / '一覧.png')
    print('合計', sum(f.stat().st_size for f in OUT.glob('*.webp')) // 1024, 'KB')


if __name__ == '__main__':
    main()
