import test from 'node:test';
import assert from 'node:assert/strict';
import { BrushDetector, toFaceSpace } from '../app/js/brush.js';
import { Session, sideMatches, levelOf, addResult, ZONES } from '../app/js/game.js';

const face = { mx: 500, my: 400, w: 200, roll: 0 };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

/** fps コマで sec 秒ぶん流し、みがいていると判定された割合を返す */
function run({ fps = 25, sec = 6, hand, faceAt = () => face, det = new BrushDetector() }) {
  let on = 0, n = 0;
  for (let i = 0; i < fps * sec; i++) {
    const t = i * 1000 / fps;
    const r = det.update(t, faceAt(t / 1000), hand(t / 1000, i));
    if (t > 1500) { n++; if (r.brushing) on++; }
  }
  return on / n;
}
const brush = (hz, ampPx) => s => ({ x: 600 + ampPx * Math.sin(2 * Math.PI * hz * s), y: 430 });

test('ふつうの歯みがき（2〜4往復/秒）を拾う', () => {
  for (const hz of [2, 3, 4]) assert.ok(run({ hand: brush(hz, 12) }) > 0.95, `${hz}Hz`);
});
test('15コマ/秒の遅い端末でも拾う', () => {
  assert.ok(run({ fps: 15, hand: brush(3, 14) }) > 0.9);
});
test('手を止めている・手ぶれだけなら反応しない', () => {
  assert.equal(run({ hand: () => ({ x: 600, y: 430 }) }), 0);
  assert.equal(run({ hand: (s, i) => ({ x: 600 + (i * 7919 % 7) - 3, y: 430 }) }), 0);
});
test('口から遠い手は数えない', () => {
  assert.equal(run({ hand: s => ({ x: 900 + 30 * Math.sin(18 * s), y: 700 }) }), 0);
});
test('手を口へ持っていくだけでは反応しない', () => {
  assert.equal(run({ hand: s => ({ x: 750 - 40 * Math.min(s, 3), y: 430 }) }), 0);
});
test('頭と手が一緒に動いても、みがいたことにならない', () => {
  const sway = s => 40 * Math.sin(2 * Math.PI * 2 * s);
  assert.equal(run({
    faceAt: s => ({ ...face, mx: face.mx + sway(s) }),
    hand: s => ({ x: 600 + sway(s), y: 430 }),
  }), 0);
});
test('手を一瞬見失っても続き、長く見失えば止まる', () => {
  const b = brush(3, 14);
  assert.ok(run({ hand: (s, i) => (i % 25 < 4 ? null : b(s)) }) > 0.85);
  assert.equal(run({ hand: s => (s < 1 ? b(s) : null) }), 0);
});
test('頭の傾きを打ち消す', () => {
  const p = toFaceSpace({ ...face, roll: Math.PI / 2 }, { x: 500, y: 600 });
  near(p.u, 1); near(p.v, 0);
});
test('場所の推定は利き手で左右が入れかわる', () => {
  assert.equal(sideMatches('R', 0.6, 'R'), true);
  assert.equal(sideMatches('L', 0.8, 'R'), false);
  assert.equal(sideMatches('L', -0.6, 'L'), true);
  assert.equal(sideMatches('R', -0.8, 'L'), false);
});

function play(minutes, input) {
  const s = new Session({ minutes }); const ev = [];
  for (let i = 0; i < 100000 && !s.done; i++) ev.push(...s.tick(0.05, input(s, i)));
  return { s, ev };
}
test('ずっとみがけば満点で、相手が途切れない', () => {
  const { s, ev } = play(2, () => ({ faceOk: true, brushing: true, pos: { u: 0.4 } }));
  assert.equal(s.score, 100);
  assert.ok(s.defeated >= ZONES.length * 5);
  assert.ok(s.target >= 0, '最後まで相手が残っている');
  assert.equal(ev.filter(e => e.type === 'zone').length, 5);
  near(s.elapsed, 120, 0.1);
});
test('みがかなくても最後まで進み、0点', () => {
  const { s } = play(1, () => ({ faceOk: true, brushing: false, pos: null }));
  assert.ok(s.done); assert.equal(s.score, 0);
});
test('長さが違っても満点は同じ', () => {
  for (const m of [1, 3]) assert.equal(play(m, () => ({ faceOk: true, brushing: true, pos: { u: 0.4 } })).s.score, 100);
});
test('顔が見えない間は時間が止まる', () => {
  const s = new Session({ minutes: 1 });
  s.tick(5, { faceOk: false, brushing: true, pos: null });
  assert.equal(s.elapsed, 0);
});
test('成長と1日3回まで', () => {
  assert.equal(levelOf(0).level, 1); assert.equal(levelOf(150).level, 2);
  assert.equal(levelOf(99999).level, 5); assert.equal(levelOf(99999).next, null);
  let p = { points: 0, day: '', today: 0, count: 0 };
  for (let i = 0; i < 4; i++) p = addResult(p, 100, 'a');
  assert.equal(p.points, 300); assert.equal(p.gained, 0); assert.equal(p.count, 4);
  assert.equal(addResult(p, 100, 'b').points, 400);
});
