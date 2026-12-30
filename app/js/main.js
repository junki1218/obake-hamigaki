import { BrushDetector, SENSITIVITY } from './brush.js';
import { Session, ZONES, levelOf, addResult } from './game.js';
import { Tracker, DemoSource } from './tracker.js';
import { PALETTE, ready, drawGhost, drawHood, drawGerm, drawStar, drawGuide, mouthOf } from './draw.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');
const canvas = $('stage'), g = canvas.getContext('2d'), video = $('cam');

// ---- 保存（この端末のブラウザの中だけ） ----
const KEY = 'obake-hamigaki-v1';
const store = Object.assign(
  { players: {}, set: { minutes: '2', handed: 'R', sens: 'mid', sound: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches } },
  JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(store));
const playerOf = id => store.players[id] ?? { points: 0, day: '', today: 0, count: 0 };

// ---- 音 ----
let ac;
function beep(freqs, len = 0.12, type = 'triangle', vol = 0.12) {
  if (!store.set.sound || !ac) return;
  freqs.forEach((f, i) => {
    const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + i * len * 0.8;
    o.type = type; o.frequency.value = f;
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(v).connect(ac.destination); o.start(t); o.stop(t + len);
  });
}

// ---- 画面 ----
let screen = 'home', color = PALETTE[0], tracker, demo, stream, wake, session, detector;
let face = null, pose = null, input = { brushing: false, pos: null, near: false };
let fx = [], buddy = null, fps = 0;
// 相棒の食べる動き。bite: ひと口の進み(0〜1、1で口がとじている) / gulp: のみこんだ直後のふくらみ / busy: 最後にみがいてからの秒数
let bite = 1, gulp = 0, busy = 9;
let guide = null; // お手本の歯ブラシ。u, v は口から見た位置（顔の幅 = 1）、a はこさ
function show(name) {
  screen = name; document.body.dataset.screen = name;
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== name;
}

function renderHome() {
  $('players').replaceChildren(...PALETTE.map(c => {
    const p = playerOf(c.id), lv = levelOf(p.points);
    const b = document.createElement('button'); b.className = 'player';
    const cv = document.createElement('canvas'); cv.width = cv.height = 220;
    drawGhost(cv.getContext('2d'), 110, 124, 48 + lv.level * 4, { color: c, level: lv.level });
    const s = document.createElement('span'); s.textContent = c.name;
    const m = document.createElement('small'); m.textContent = `レベル ${lv.level}`;
    b.append(cv, s, m); b.onclick = () => start(c); return b;
  }));
}

for (const el of document.querySelectorAll('[data-set]')) {
  const k = el.dataset.set;
  if (el.type === 'checkbox') el.checked = store.set[k]; else el.value = store.set[k];
  el.onchange = () => { store.set[k] = el.type === 'checkbox' ? el.checked : el.value; save(); };
}
$('openSet').onclick = () => $('settings').showModal();
$('closeSet').onclick = () => $('settings').close();
$('quit').onclick = () => home();
$('again').onclick = () => home();
$('shot').onclick = () => {
  // 押したときだけ保存する。ボタンや文字は写らない
  canvas.toBlob(b => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = 'hamigaki.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/png');
};

const ERR = {
  NotAllowedError: 'カメラが ゆるされて いません。ブラウザの せっていで カメラを ゆるして ください。',
  NotFoundError: 'カメラが みつかりません。',
  NotReadableError: 'ほかの アプリが カメラを つかって います。',
};
let run = 0;
async function openCam(id) {
  if (!navigator.mediaDevices) throw new Error('この ページでは カメラを つかえません。https の ページで ひらいて ください。');
  const big = Math.min(innerWidth, innerHeight) >= 600; // iPadなどの大きな画面では、ぼやけないように画質を上げる
  const st = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: 'user', width: { ideal: big ? 1280 : 640 }, height: { ideal: big ? 960 : 480 } },
  });
  if (id !== run) { st.getTracks().forEach(t => t.stop()); return false; }
  stream = st; video.srcObject = st; await video.play();
  return true;
}
const lockScreen = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* 使えない端末ではあきらめる */ } };
async function start(c) {
  const id = ++run; color = c;
  ac ??= new AudioContext(); ac.resume();
  show('loading'); $('loadMsg').textContent = 'おばけを よんで います…';
  try {
    if (DEMO) demo ??= new DemoSource();
    else {
      if (!await openCam(id)) return;
      if (!tracker) { const t = new Tracker(); await t.load(); tracker = t; }
    }
  } catch (e) {
    console.error(e); if (id !== run) return;
    stopCam(); $('loadMsg').textContent = ERR[e.name] ?? (e.message || 'よみこめませんでした。'); return;
  }
  if (id !== run) return;
  detector = new BrushDetector({ amp: SENSITIVITY[store.set.sens] });
  session = new Session({ minutes: Number(params.get('min')) || Number(store.set.minutes), handed: store.set.handed });
  fx = []; bite = 1; gulp = 0; busy = 9; guide = null; buddy = null; pose = null; faceSeen = -1e9;
  setZone(); show('play');
  lockScreen();
}
function stopCam() { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
function home() { run++; paused = false; stopCam(); wake?.release(); wake = null; session = null; renderHome(); show('home'); }
$('cancel').onclick = home;

function setZone() {
  const z = ZONES[session.zone]; $('zone').textContent = z.label;
  for (const el of document.querySelectorAll('[data-zone]')) el.classList.toggle('on', el.dataset.zone === z.id);
}
function finish() {
  const before = playerOf(color.id), d = new Date();
  const after = addResult(before, session.score, `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
  const { gained, ...keep } = after; store.players[color.id] = keep; save();
  const a = levelOf(before.points), b = levelOf(after.points);
  $('praise').textContent = b.level > a.level ? 'おばけが そだった！' : 'ぴかぴか！';
  $('gain').textContent = gained || session.score === 0 ? `${gained} ポイント` : 'きょうの ポイントは もう いっぱい';
  $('next').textContent = b.next ? `つぎの レベルまで あと ${b.next - after.points}` : 'いちばん おおきく なったよ';
  $('growBar').style.width = `${b.next ? (after.points - b.base) / (b.next - b.base) * 100 : 100}%`;
  show('result'); beep([523, 659, 784, 1047], 0.2);
  wake?.release(); wake = null;
}

// ---- 毎コマの処理 ----
const lerp = (a, b, k) => a + (b - a) * k;
function smooth(f, dt) { // 絵のふるえを抑える
  if (!pose) { pose = { ...f }; return; }
  const k = 1 - Math.exp(-dt * 18);
  for (const n in f) pose[n] = lerp(pose[n], f[n], k);
}
const at = (f, u, v) => ({
  x: f.mx + f.w * (u * Math.cos(f.roll) - v * Math.sin(f.roll)),
  y: f.my + f.w * (u * Math.sin(f.roll) + v * Math.cos(f.roll)),
});
const germPos = (f, z, i) => clampIn(germRaw(f, z, i), Math.min(f.w, innerWidth * 0.5) * 0.17, innerWidth, innerHeight);
function germRaw(f, z, i) {
  const s = z.side === 'R' ? 1 : z.side === 'L' ? -1 : 0, up = z.id.endsWith('up') ? -1 : 1;
  if (s) return at(f, s * (0.74 + (i % 2) * 0.22), up * 0.1 + (i - 2) * 0.17);
  // 前の上は、目にかぶらないように顔の両わきへ分ける
  if (up < 0) return at(f, [-0.98, -0.76, 0.76, 0.98, 0.98][i], [-0.3, -0.05, -0.05, -0.3, -0.55][i]);
  return at(f, (i - 2) * 0.27, 0.55 + (i % 2) * 0.12);
}
const clampIn = (p, m, W, H) => ({ x: Math.min(W - m, Math.max(m, p.x)), y: Math.min(H - m, Math.max(m, p.y)) });

const frames = [];
let paused = false;
let prev = performance.now(), faceSeen = -1e9, lastVideoT = -1;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.5, (now - prev) / 1000); prev = now;
  if (paused || (screen !== 'play' && screen !== 'result')) return;
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const src = DEMO ? demo.canvas : video;
  const vw = DEMO ? demo.W : video.videoWidth, vh = DEMO ? demo.H : video.videoHeight;
  if (!vw) return;
  const s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;

  // 認識は新しいコマが来たときだけ
  if (DEMO || video.currentTime !== lastVideoT) {
    lastVideoT = video.currentTime;
    const r = DEMO ? demo.detect(now) : tracker.detect(video, vw, vh, now);
    const P = (x, y) => ({ x: ox + x * s, y: oy + y * s });
    face = r.face && (() => {
      const f = r.face, m = P(f.mx, f.my), t = P(f.tx, f.ty);
      return { mx: m.x, my: m.y, w: f.w * s, roll: f.roll, yaw: f.yaw, tx: t.x, ty: t.y };
    })();
    if (face) faceSeen = now;
    input = detector.update(now, face, r.hand && P(r.hand.x, r.hand.y));
    if (input.stroke && input.brushing) chomp();
    frames.push(now); while (now - frames[0] > 2000) frames.shift(); fps = frames.length / 2;
  }
  const faceOk = now - faceSeen < 1500;
  if (face) smooth(face, dt);

  if (screen === 'play') {
    for (const e of session.tick(dt, { faceOk, ...input })) {
      if (e.type === 'defeat') { swallow(germPos(pose, ZONES[session.zone], e.index)); beep([880, 1320], 0.1); }
      if (e.type === 'zone') { setZone(); beep([659, 880], 0.15); }
      if (e.type === 'done') finish();
    }
    busy = input.brushing ? 0 : busy + dt;
    $('hint').textContent = !faceOk ? 'かおを うつしてね' : input.brushing ? 'いいね！' : 'シャカシャカ しよう';
    $('hint').dataset.state = !faceOk ? 'lost' : input.brushing ? 'good' : 'wait';
    $('timeBar').style.width = `${(1 - session.elapsed / session.total) * 100}%`;
    $('defeated').textContent = session.defeated;
  }
  render(now / 1000, dt, { dpr, W, H, src, vw, vh, s, ox, oy, faceOk });
  if (params.has('debug')) {
    const p = input.pos;
    $('debug').textContent = `fps ${fps.toFixed(0)}  turns ${detector.turns.length}\nu ${p ? p.u.toFixed(2) : '-'}  v ${p ? p.v.toFixed(2) : '-'}\nactive ${session.active.toFixed(1)}  match ${session.matched.toFixed(1)}\nscore ${session.score}`;
  }
}

/** 手が1回折り返すたびに、ひと口。かんでいる途中の折り返しは数えない */
function chomp() {
  if (bite < 1 || !buddy?.there || screen !== 'play') return;
  bite = 0; beep([250 + Math.random() * 60, 170], 0.06, 'square', 0.04);
  if (store.set.calm) return;
  for (let n = 0; n < 3; n++) fx.push({ type: 'crumb', x: buddy.mx, y: buddy.my, vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 80, t: 0 });
}
function swallow(p) { gulp = 1; fx.push({ type: 'gulp', x: p.x, y: p.y, t: 0 }); burst(p); }
function burst(p) {
  const n = store.set.calm ? 4 : 12;
  for (let i = 0; i < n; i++) { const a = i / n * 6.28; fx.push({ type: 'bit', x: p.x, y: p.y, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, t: 0 }); }
}

function render(t, dt, { dpr, W, H, src, vw, vh, s, ox, oy, faceOk }) {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.save(); g.translate(W, 0); g.scale(-1, 1); g.drawImage(src, ox, oy, vw * s, vh * s); g.restore(); // 鏡うつし
  if (!pose || !faceOk) return;
  const calm = store.set.calm, u = Math.min(pose.w, W * 0.5, H * 0.5), lv = levelOf(playerOf(color.id).points).level;
  drawHood(g, pose, color, t);

  if (screen === 'play') { // お手本：いまみがく場所で、半透明の歯ブラシが小さく動く
    const z = ZONES[session.zone], up = z.id.endsWith('up'), dir = store.set.handed === 'R' ? 1 : -1;
    const to = { u: z.side === 'R' ? 0.15 : z.side === 'L' ? -0.15 : 0, v: up ? -0.03 : 0.03, a: busy < 0.8 ? 0.42 : 0.68 }; // みがけている間はうすくする
    guide ??= { ...to };
    const q = 1 - Math.exp(-dt * 5); for (const n in to) guide[n] = lerp(guide[n], to[n], q);
    const p = at(pose, guide.u + Math.sin(t * (calm ? 6 : 13)) * (calm ? 0.025 : 0.045), guide.v);
    drawGuide(g, p.x, p.y, pose.w * 0.8, { roll: pose.roll, dir, up, alpha: guide.a });
  }

  // 食べている1匹だけは、相棒の手前に描く（かじった跡が見えるように）
  const germs = front => {
    const z = ZONES[session.zone];
    session.germHp.forEach((hp, i) => {
      if (hp <= 0) return;
      const p = germPos(pose, z, i), mine = i === session.target;
      if ((mine && !!buddy?.there) !== front) return;
      drawGerm(g, p.x, p.y, u * 0.13, { hp, t: calm ? 0 : t, i, hit: mine && bite < 1 && !calm ? 1 : 0, from: mine && buddy ? Math.atan2(buddy.my - p.y, buddy.mx - p.x) : 0 });
    });
  };
  if (screen === 'play') germs(false);
  // ふだんは利き手と反対側のななめ上に浮かぶ。みがいている間は、ばいきんのところへ食べに行く
  const side = store.set.handed === 'R' ? -1 : 1, base = u * (0.2 + lv * 0.02);
  const eating = screen === 'play' && busy < 0.8 && session.target >= 0;
  let goal, lean = 0;
  const r = buddy ? buddy.r : base;
  if (eating) {
    // 顔をかくさないように、ばいきんの外がわから近づく。ひと口ごとに前へ出る
    const p = germPos(pose, ZONES[session.zone], session.target), m = mouthOf(lv, color, r);
    const a = Math.atan2(p.y - pose.my, p.x - pose.mx), d = u * 0.13 + r * (0.3 - 0.35 * Math.sin(bite * Math.PI));
    goal = clampIn({ x: p.x + Math.cos(a) * d - m.x, y: p.y + Math.sin(a) * d - m.y }, r * 1.1, W, H);
    lean = -Math.cos(a) * 0.16;
  } else {
    // 画面が狭いと顔に重なるので、そのときは下のすみに立たせる
    const narrow = screen === 'play' && W < pose.w * 2.4; // 結果画面では下にカードが出る
    goal = narrow
      ? { x: side < 0 ? r * 1.5 : W - r * 1.5, y: H - r * 1.4 - 130 }
      : clampIn(at(pose, side * 1.15, -0.75), r * 1.6, W, H);
    if (!calm) goal.y += Math.sin(t * 2) * r * 0.15;
  }
  buddy ??= { ...goal, r: base, lean: 0 };
  const k = 1 - Math.exp(-dt * (eating ? 11 : 6));
  buddy.x = lerp(buddy.x, goal.x, k); buddy.y = lerp(buddy.y, goal.y, k);
  buddy.r = lerp(buddy.r, eating ? base * 0.85 : base, k); buddy.lean = lerp(buddy.lean, lean, k);
  const there = eating && Math.hypot(goal.x - buddy.x, goal.y - buddy.y) < buddy.r;
  const m = mouthOf(lv, color, buddy.r); buddy.mx = buddy.x + m.x; buddy.my = buddy.y + m.y;
  bite = Math.min(1, bite + dt / 0.24); gulp = Math.max(0, gulp - dt * 3.5);
  // 飛んでいく間は口をあけて待ち、着いたらパクパクする
  const open = bite < 1 ? Math.sin(bite * Math.PI) : eating && !there ? 0.8 : 0;
  drawGhost(g, buddy.x, buddy.y, buddy.r, { color, level: lv, t: calm ? 0 : t, open, lean: buddy.lean, gulp: calm ? 0 : gulp, mood: screen === 'result' ? 'happy' : undefined });
  if (screen === 'play' && buddy.there) germs(true);
  buddy.there = there; // 前後の描き分けが1コマの中で変わらないように、最後に更新する

  fx = fx.filter(f => {
    f.t += dt;
    if (f.type === 'gulp') { // のこりが口に吸いこまれる
      const q = f.t / 0.18; if (q >= 1) return false;
      g.save(); g.globalAlpha = 1 - q * 0.5;
      drawGerm(g, lerp(f.x, buddy.mx, q), lerp(f.y, buddy.my, q), u * 0.13 * (1 - q * 0.8), { hp: 0.2, t: 0, i: 0 });
      g.restore(); return true;
    }
    if (f.type === 'crumb') {
      if (f.t > 0.45) return false;
      f.vy += 500 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      g.fillStyle = '#9366b8'; g.beginPath(); g.arc(f.x, f.y, u * 0.014, 0, 7); g.fill(); return true;
    }
    if (f.t > 0.5) return false;
    f.x += f.vx * dt; f.y += f.vy * dt;
    g.globalAlpha = 1 - f.t / 0.5; drawStar(g, f.x, f.y, u * 0.035); g.globalAlpha = 1;
    return true;
  });
}

// 隠れている間はカメラを止めて一時停止し、戻ったら続きから始める
document.addEventListener('visibilitychange', async () => {
  if (screen !== 'play') { if (document.hidden && screen === 'result') home(); return; }
  if (document.hidden) { paused = true; run++; stopCam(); return; }
  if (!paused) return;
  const id = run;
  try { if (!DEMO && !await openCam(id)) return; }
  catch (e) {
    console.error(e); if (id !== run) return;
    home(); show('loading'); $('loadMsg').textContent = ERR[e.name] ?? 'カメラを ひらけませんでした。'; return;
  }
  detector.reset(); prev = performance.now(); faceSeen = -1e9; paused = false; lockScreen();
});
if (params.has('debug')) $('debug').hidden = false;
if (DEMO) $('demoTag').hidden = false;
renderHome(); show('home'); requestAnimationFrame(frame);
ready.then(() => { if (screen === 'home') renderHome(); });
