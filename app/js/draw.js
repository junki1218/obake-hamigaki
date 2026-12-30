// 絵は assets/ の webp（tools/cut.py が作る）。読めないときは、下の仮の絵をその場で描く。
export const PALETTE = [
  { id: 'a', name: 'しろ', light: '#ffffff', base: '#e6ebf2', dark: '#aab6c8' },
  { id: 'b', name: 'もも', light: '#ffe3ea', base: '#f5b3c4', dark: '#c97a90' },
  { id: 'c', name: 'みどり', light: '#e2f7dc', base: '#a5d99a', dark: '#6aa361' },
  { id: 'd', name: 'きいろ', light: '#fff5cf', base: '#f5d574', dark: '#c49c35' },
];

const images = {};
const load = name => { const im = images[name] = new Image(); im.src = `assets/${name}.webp`; return im; };
const names = ['germ', 'brush', 'ui/star', ...PALETTE.flatMap(c => ['hood', 'ghost1', 'ghost2', 'ghost3', 'ghost4', 'ghost5'].map(n => `${n}_${c.id}`))];
/** 絵がそろうのを待つ。1枚読めなくても、仮の絵で続ける */
export const ready = Promise.all(names.map(n => load(n).decode().catch(() => {})));

/** 高さか幅を決めて、まんなかを原点に描く */
function sprite(g, key, { w, h }) {
  const im = images[key];
  if (!im?.complete || !im.naturalWidth) return false;
  const k = im.naturalWidth / im.naturalHeight;
  w ??= h * k; h = w / k;
  g.drawImage(im, -w / 2, -h / 2, w, h);
  return true;
}
function clay(g, c, r) { // 左上から光が当たる粘土のような陰影
  const k = g.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.25);
  k.addColorStop(0, c.light); k.addColorStop(0.55, c.base); k.addColorStop(1, c.dark);
  return k;
}
function shadow(g, r) { g.shadowColor = 'rgba(20,20,50,.35)'; g.shadowBlur = r * 0.25; g.shadowOffsetY = r * 0.1; }
const noShadow = g => { g.shadowColor = 'transparent'; };
function eyes(g, r, y, gap, mood) {
  g.fillStyle = '#2d2a3a'; g.strokeStyle = '#2d2a3a'; g.lineWidth = r * 0.07; g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    if (mood === 'happy') { g.arc(s * gap, y + r * 0.05, r * 0.11, Math.PI, 0); g.stroke(); }
    else { g.ellipse(s * gap, y, r * 0.09, r * 0.13, 0, 0, 7); g.fill(); }
  }
}

// 絵の中の口の位置（幅・高さに対する割合）と、とじた口の幅
const MOUTH = [[0.5, 0.43, 0.144], [0.517, 0.429, 0.112], [0.514, 0.519, 0.112], [0.491, 0.524, 0.11], [0.501, 0.519, 0.108]];
/** 相棒の中心から見た口の位置。食べるとき、口をばいきんに合わせるのに使う */
export function mouthOf(level, color, r) {
  const im = images[`ghost${level}_${color.id}`], [mx, my] = MOUTH[level - 1], h = r * 2.5;
  return { x: im?.naturalWidth ? (mx - 0.5) * h * im.naturalWidth / im.naturalHeight : 0, y: (my - 0.5) * h };
}
function openMouth(g, w, open) { // とじた口の上に、あいた口を重ねる
  const a = w * (0.75 + open * 0.35), b = w * (0.12 + open * 0.95);
  g.save(); g.translate(0, b * 0.45);
  g.beginPath(); g.ellipse(0, 0, a + w * 0.12, b + w * 0.12, 0, 0, 7); g.fillStyle = '#e58f9d'; g.fill();
  g.beginPath(); g.ellipse(0, 0, a, b, 0, 0, 7); g.fillStyle = '#6b2436'; g.fill(); g.clip();
  g.fillStyle = '#ef8496'; g.beginPath(); g.ellipse(0, b * 0.8, a * 0.7, b * 0.55, 0, 0, 7); g.fill();
  g.fillStyle = '#fffaf0'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * a * 0.34, -b, a * 0.24, b * 0.42, 0, 0, 7); g.fill(); }
  g.restore();
}

/** 相棒のおばけ。level 1〜5 で大きさと飾りが変わる。open: 口のあき具合 0〜1、lean: 体のかたむき */
export function drawGhost(g, x, y, r, { color, level = 1, t = 0, open = 0, lean = 0, gulp = 0, mood }) {
  g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.6) * 0.06 + lean);
  g.scale(1 + gulp * 0.16 - open * 0.04, 1 - gulp * 0.12 + open * 0.05);
  if (sprite(g, `ghost${level}_${color.id}`, { h: r * 2.5 })) {
    if (open > 0.03) {
      const m = mouthOf(level, color, r), im = images[`ghost${level}_${color.id}`];
      g.translate(m.x, m.y); openMouth(g, r * 2.5 * im.naturalWidth / im.naturalHeight * MOUTH[level - 1][2], open);
    }
    g.restore(); return;
  }
  if (level >= 4) { // マント
    g.fillStyle = '#6a4fa3'; g.beginPath();
    g.moveTo(-r * 0.6, -r * 0.1); g.quadraticCurveTo(-r * 1.5, r * 0.8, -r * 0.9, r * 1.25);
    g.lineTo(r * 0.9, r * 1.25); g.quadraticCurveTo(r * 1.5, r * 0.8, r * 0.6, -r * 0.1); g.fill();
  }
  g.save(); shadow(g, r); g.fillStyle = clay(g, color, r);
  if (level >= 2) for (const s of [-1, 1]) { // 手
    g.beginPath(); g.ellipse(s * r * 0.92, r * 0.1 - open * r * 0.2, r * 0.2, r * 0.3, s * -0.6, 0, 7); g.fill();
  }
  g.beginPath(); g.arc(0, -r * 0.15, r * 0.85, Math.PI, 0);
  const n = 4, step = r * 1.7 / n, yb = r * 0.85;
  g.lineTo(r * 0.85, yb);
  for (let i = 0; i < n; i++) {
    const x0 = r * 0.85 - step * i, wob = Math.sin(t * 4 + i) * r * 0.05;
    g.quadraticCurveTo(x0 - step / 2, yb + r * 0.32 + wob, x0 - step, yb);
  }
  g.closePath(); g.fill(); g.restore(); noShadow(g);
  eyes(g, r, -r * 0.2, r * 0.3, mood);
  g.fillStyle = '#e8788a'; g.beginPath(); g.ellipse(0, r * 0.12, r * (0.1 + open * 0.14), r * (0.08 + open * 0.18), 0, 0, 7); g.fill();
  if (level === 3 || level === 4) { // ぼうし
    g.fillStyle = '#3e4a78'; g.beginPath(); g.moveTo(-r * 0.55, -r * 0.8); g.lineTo(r * 0.1, -r * 1.7); g.lineTo(r * 0.55, -r * 0.8); g.fill();
    g.beginPath(); g.ellipse(0, -r * 0.8, r * 0.8, r * 0.15, 0, 0, 7); g.fill();
  }
  if (level === 5) { // かんむり
    g.fillStyle = '#f0b429'; g.beginPath(); g.moveTo(-r * 0.5, -r * 0.8);
    for (const [px, py] of [[-0.6, -1.4], [-0.25, -1.08], [0, -1.5], [0.25, -1.08], [0.6, -1.4], [0.5, -0.8]]) g.lineTo(px * r, py * r);
    g.fill();
  }
  g.restore();
}

// フードの絵の中の、顔の穴の位置。絵全体の幅・高さに対する割合
const HOLE = { x: 0.498, top: 0.404, w: 0.688 };
/** 角と大きな目のフード。顔のまわりを包み、穴から顔が出る */
export function drawHood(g, f, color, t) {
  const im = images[`hood_${color.id}`], hole = f.w * 1.06;
  g.save(); g.translate(f.tx, f.ty); g.rotate(f.roll); g.translate(f.yaw * f.w * 0.2, f.w * 0.05);
  if (im?.complete && im.naturalWidth) {
    const w = hole / HOLE.w, h = w * im.naturalHeight / im.naturalWidth;
    g.drawImage(im, -w * HOLE.x, -h * HOLE.top, w, h);
  } else { // 仮の絵
    const r = hole / 2;
    g.lineCap = 'round'; g.lineWidth = r * 0.45; g.strokeStyle = color.base;
    g.beginPath(); g.moveTo(-r * 1.2, r * 2); g.lineTo(-r * 1.2, r * 0.9); g.arc(0, r * 0.9, r * 1.2, Math.PI, 0); g.lineTo(r * 1.2, r * 2); g.stroke();
    eyes(g, r * 1.6, -r * 0.3, r * 0.45, t % 4 < 0.15 ? 'happy' : undefined);
  }
  g.restore();
}

// お手本の歯ブラシの絵の中の、毛先のまんなかの位置。絵全体の幅・高さに対する割合
const TIP = { x: 0.110, y: 0.048 };
/** お手本の歯ブラシ。(x, y) に毛先を当てる。dir: 柄がのびる向き(1=右)、up: 上の歯なら真 */
export function drawGuide(g, x, y, len, { roll, dir, up, alpha }) {
  const im = images.brush;
  if (!im?.complete || !im.naturalWidth) return;
  const h = len * im.naturalHeight / im.naturalWidth;
  g.save(); g.globalAlpha = alpha; g.translate(x, y); g.rotate(roll); g.scale(dir, up ? 1 : -1);
  g.drawImage(im, -len * TIP.x, -h * TIP.y, len, h); g.restore();
}

let bitten; // かじられた絵を作る下書き
/** ばいきん。from は食べる相棒がいる向き。hp が減ると、そちら側からかじられていく */
export function drawGerm(g, x, y, r, { hp, t, i, hit = 0, from = 0 }) {
  g.save(); g.translate(x + Math.sin(t * 5 + i) * r * 0.08 + hit * r * 0.12 * Math.sin(t * 50), y);
  const im = images.germ, bites = Math.min(3, Math.floor((1 - hp) * 4));
  if (im?.complete && im.naturalWidth) {
    if (!bites) sprite(g, 'germ', { w: r * 2.2 });
    else {
      bitten ??= document.createElement('canvas'); bitten.width = bitten.height = 200;
      const b = bitten.getContext('2d'), k = im.naturalHeight / im.naturalWidth;
      b.drawImage(im, 0, 100 - 100 * k, 200, 200 * k); b.globalCompositeOperation = 'destination-out';
      for (const [da, d] of [[0, 78], [0.95, 72], [-0.8, 62]].slice(0, bites)) {
        const a = from + da; // 小さい丸を並べて、歯形のぎざぎざにする
        for (const s of [-0.42, 0, 0.42]) { b.beginPath(); b.arc(100 + Math.cos(a + s) * d, 100 + Math.sin(a + s) * d, 27, 0, 7); b.fill(); }
      }
      g.drawImage(bitten, -r * 1.1, -r * 1.1, r * 2.2, r * 2.2);
    }
    g.restore(); return;
  }
  const k = 0.65 + 0.35 * hp; g.scale(k, k);
  shadow(g, r); g.fillStyle = clay(g, { light: '#d9b7ee', base: '#9366b8', dark: '#5c3a80' }, r);
  g.beginPath();
  for (let a = 0; a <= 40; a++) {
    const th = a / 40 * Math.PI * 2, rr = r * (0.82 + 0.16 * Math.sin(th * 7 + t * 2));
    g.lineTo(Math.cos(th) * rr, Math.sin(th) * rr);
  }
  g.fill(); noShadow(g);
  g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * r * 0.28, -r * 0.1, r * 0.2, 0, 7); g.fill(); }
  g.fillStyle = '#2d2a3a'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * r * 0.25, -r * 0.07, r * 0.09, 0, 7); g.fill(); }
  g.strokeStyle = '#2d2a3a'; g.lineWidth = r * 0.08; g.beginPath(); g.arc(0, r * 0.45, r * 0.2, Math.PI * 1.15, -0.15 * Math.PI); g.stroke();
  g.restore();
}

/** 食べ終わったときに散る星 */
export function drawStar(g, x, y, r) {
  g.save(); g.translate(x, y);
  if (!sprite(g, 'ui/star', { w: r * 2.4 })) { g.fillStyle = '#f2b632'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
  g.restore();
}
