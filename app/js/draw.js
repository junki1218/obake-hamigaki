// 絵は assets/ の webp（tools/cut.py が作る）。読めないときは、下の仮の絵をその場で描く。
export const PALETTE = [
  { id: 'a', name: 'しろ', light: '#ffffff', base: '#e6ebf2', dark: '#aab6c8' },
  { id: 'b', name: 'もも', light: '#ffe3ea', base: '#f5b3c4', dark: '#c97a90' },
  { id: 'c', name: 'みどり', light: '#e2f7dc', base: '#a5d99a', dark: '#6aa361' },
  { id: 'd', name: 'きいろ', light: '#fff5cf', base: '#f5d574', dark: '#c49c35' },
];

const images = {};
const load = name => { const im = images[name] = new Image(); im.src = `assets/${name}.webp`; return im; };
const names = ['germ', 'ui/bubble', 'ui/star', ...PALETTE.flatMap(c => ['hood', 'ghost1', 'ghost2', 'ghost3', 'ghost4', 'ghost5'].map(n => `${n}_${c.id}`))];
/** 絵がそろうのを待つ。1枚読めなくても、仮の絵で続ける */
export const ready = Promise.all(names.map(n => load(n).decode().catch(() => {})));

/** 高さか幅を決めて描く。bottom を指定すると、絵の下端をそこに合わせる */
function sprite(g, key, { w, h, bottom }) {
  const im = images[key];
  if (!im?.complete || !im.naturalWidth) return false;
  const k = im.naturalWidth / im.naturalHeight;
  w ??= h * k; h = w / k;
  g.drawImage(im, -w / 2, bottom === undefined ? -h / 2 : bottom - h, w, h);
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

/** 相棒のおばけ。level 1〜5 で大きさと飾りが変わる */
export function drawGhost(g, x, y, r, { color, level = 1, t = 0, attack = 0, mood }) {
  g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.6) * 0.06 - attack * 0.25);
  g.scale(1 + attack * 0.12, 1 - attack * 0.08);
  if (sprite(g, `ghost${level}_${color.id}`, { h: r * 2.5 })) { g.restore(); return; }
  if (level >= 4) { // マント
    g.fillStyle = '#6a4fa3'; g.beginPath();
    g.moveTo(-r * 0.6, -r * 0.1); g.quadraticCurveTo(-r * 1.5, r * 0.8, -r * 0.9, r * 1.25);
    g.lineTo(r * 0.9, r * 1.25); g.quadraticCurveTo(r * 1.5, r * 0.8, r * 0.6, -r * 0.1); g.fill();
  }
  g.save(); shadow(g, r); g.fillStyle = clay(g, color, r);
  if (level >= 2) for (const s of [-1, 1]) { // 手
    g.beginPath(); g.ellipse(s * r * 0.92, r * 0.1 - attack * r * 0.4, r * 0.2, r * 0.3, s * -0.6, 0, 7); g.fill();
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
  g.fillStyle = '#e8788a'; g.beginPath(); g.ellipse(0, r * 0.12, r * (0.1 + attack * 0.14), r * (0.08 + attack * 0.18), 0, 0, 7); g.fill();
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

/** 頭にかぶるおばけ。口と目にかからないよう、おでこから上だけに描く */
export function drawHood(g, f, color, t) {
  const r = f.w * 0.57;
  g.save(); g.translate(f.tx, f.ty); g.rotate(f.roll);
  g.translate(f.yaw * f.w * 0.35, -r * 0.3);
  if (sprite(g, `hood_${color.id}`, { w: f.w * 1.25, bottom: r * 0.5 })) { g.restore(); return; }
  shadow(g, r); g.fillStyle = clay(g, color, r);
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * 0.98, r * 0.42, r * 0.17, r * 0.32, s * -0.35, 0, 7); g.fill(); }
  g.beginPath(); g.moveTo(-r, r * 0.35);
  g.bezierCurveTo(-r * 1.02, -r * 1.05, r * 1.02, -r * 1.05, r, r * 0.35);
  for (let i = 0; i < 5; i++) { const x0 = r - i * r * 0.4; g.quadraticCurveTo(x0 - r * 0.2, r * 0.56, x0 - r * 0.4, r * 0.35); }
  g.fill(); noShadow(g);
  eyes(g, r * 1.1, -r * 0.16, r * 0.34, t % 4 < 0.15 ? 'happy' : undefined);
  g.fillStyle = '#f3a0ae'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * 0.6, r * 0.05, r * 0.12, r * 0.08, 0, 0, 7); g.fill(); }
  g.restore();
}

export function drawGerm(g, x, y, r, { hp, t, i, hit = 0 }) {
  g.save(); g.translate(x + Math.sin(t * 5 + i) * r * 0.08 + hit * r * 0.3 * Math.sin(t * 60), y);
  const k = 0.65 + 0.35 * hp; g.scale(k, k);
  if (sprite(g, 'germ', { w: r * 2.2 })) { g.restore(); return; }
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

/** 相棒が飛ばすあわ。star を真にすると、倒したときに散る星になる */
export function drawShot(g, x, y, r, color, star = false) {
  g.save(); g.translate(x, y);
  if (sprite(g, star ? 'ui/star' : 'ui/bubble', { w: r * 2.4 })) { g.restore(); return; }
  shadow(g, r); g.fillStyle = clay(g, { light: '#fff', base: '#bfe8f7', dark: color.dark }, r);
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
}
