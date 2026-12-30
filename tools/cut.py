"""緑背景の絵を切り抜き、おばけを4色にして app/assets に書き出す。

使い方: python obake-hamigaki/tools/cut.py
入力: 素材/raw/{ghost1..5,hood,germ}.png
出力: app/assets/{名前}_{色a..d}.webp と germ.webp、確認用の 素材/一覧.png
"""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / '素材' / 'raw', ROOT / 'app' / 'assets'
TINTS = {'a': None, 'b': (250, 184, 202), 'c': (168, 222, 156), 'd': (250, 218, 120)}
SIZE = 640
PNG = ROOT / '素材' / 'png'  # 素材ライブラリに置く透過PNG


def key(path):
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
    return out


def tint(im, color):
    """粘土の白い部分だけに色をのせる。目・ほほ・小物の色は残す"""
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
    painted = hi[..., None] / 255 * np.array(color, np.float32)
    p[..., :3] = rgb * (1 - m) + painted * m
    return Image.fromarray(p.clip(0, 255).astype(np.uint8))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    PNG.mkdir(parents=True, exist_ok=True)
    made = []
    for name in [f'ghost{i}' for i in range(1, 6)] + ['hood']:
        base = key(RAW / f'{name}.png')
        for c, col in TINTS.items():
            im = tint(base, col)
            im.save(OUT / f'{name}_{c}.webp', quality=88)
            im.save(PNG / f'おばけはみがき_{name}_{c}.png')
            made.append(im)
    germ = key(RAW / 'germ.png')
    germ.thumbnail((256, 256), Image.LANCZOS)
    germ.save(OUT / 'germ.webp', quality=88)
    germ.save(PNG / 'おばけはみがき_germ.png')
    made.append(germ)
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
