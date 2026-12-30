// 手の動きから「みがいているか」を判定する。画面にもカメラにも依存しない。
// 座標はすべて鏡像の画面座標（本人の右手側 = x が大きいほう）で受け取る。

/** 手の位置を、口を原点・顔の幅を1とした座標に直す（頭の傾きも打ち消す） */
export function toFaceSpace(face, hand) {
  const dx = (hand.x - face.mx) / face.w;
  const dy = (hand.y - face.my) / face.w;
  const c = Math.cos(-face.roll), s = Math.sin(-face.roll);
  return { u: dx * c - dy * s, v: dx * s + dy * c };
}

/** 1つの軸の折り返しを数える。amp 未満の揺れは手ぶれとして無視する */
class ZigZag {
  constructor(amp) { this.amp = amp; this.reset(); }
  reset() { this.dir = 0; this.lo = Infinity; this.hi = -Infinity; }
  push(x) {
    this.lo = Math.min(this.lo, x);
    this.hi = Math.max(this.hi, x);
    if (this.dir >= 0 && this.hi - x > this.amp) {
      const turned = this.dir === 1;
      this.dir = -1; this.lo = x;
      return turned;
    }
    if (this.dir <= 0 && x - this.lo > this.amp) {
      const turned = this.dir === -1;
      this.dir = 1; this.hi = x;
      return turned;
    }
    return false;
  }
}

export const SENSITIVITY = { low: 0.05, mid: 0.035, high: 0.022 };

export class BrushDetector {
  constructor({ amp = SENSITIVITY.mid, near = 1.4, needTurns = 3, handHold = 300 } = {}) {
    Object.assign(this, { near, needTurns, handHold });
    this.ax = new ZigZag(amp);
    this.ay = new ZigZag(amp);
    this.reset();
  }
  reset() {
    this.ax.reset(); this.ay.reset();
    this.turns = []; this.lastTurn = -Infinity; this.lastHand = -Infinity;
    this.pos = null;
  }
  /** t: ミリ秒。face / hand は見えていなければ null */
  update(t, face, hand) {
    let stroke = false;
    if (face && hand) {
      const p = toFaceSpace(face, hand);
      if (Math.hypot(p.u, p.v) < this.near) {
        this.pos = p; this.lastHand = t;
        const a = this.ax.push(p.u), b = this.ay.push(p.v);
        // ななめの往復は両軸で折り返すので、近い時刻のものは1回と数える
        if ((a || b) && t - this.lastTurn > 70) {
          this.lastTurn = t; this.turns.push(t); stroke = true;
        }
      }
    }
    // 手が顔に隠れて一瞬見失うのはよくあるので、少しだけ待ってから切る
    if (t - this.lastHand > this.handHold) {
      this.ax.reset(); this.ay.reset(); this.turns = []; this.pos = null;
    }
    this.turns = this.turns.filter(x => t - x < 1000);
    return {
      near: this.pos !== null,
      pos: this.pos,
      stroke,
      brushing: this.turns.length >= this.needTurns,
    };
  }
}
