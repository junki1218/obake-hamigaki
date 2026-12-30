// 進行・ポイント・成長。画面にもカメラにも依存しない。

export const ZONES = [
  { id: 'R-up', side: 'R', label: 'みぎの うえ' },
  { id: 'F-up', side: 'F', label: 'まえの うえ' },
  { id: 'L-up', side: 'L', label: 'ひだりの うえ' },
  { id: 'L-dn', side: 'L', label: 'ひだりの した' },
  { id: 'F-dn', side: 'F', label: 'まえの した' },
  { id: 'R-dn', side: 'R', label: 'みぎの した' },
];

export const GERMS_PER_ZONE = 5;
const GOAL_RATIO = 0.6; // 全体の6割みがけていれば満点（休みや持ちかえを許す）

/**
 * みがく場所と手の位置が合っていそうか。
 * 手から推定した仮の基準。実機で測って合わせる前提で、ゆるめにしてある。
 * k = 利き手側を正とした、口から手までの横の距離（顔の幅 = 1）
 */
export function sideMatches(side, u, handed = 'R') {
  const k = handed === 'R' ? u : -u;
  if (side === 'F') return k > 0.3;      // 前歯：柄が横に出る
  if (side === handed) return k > 0;     // 利き手側の奥
  return k < 0.5;                        // 反対側の奥：手が顔の前へ来る
}

export class Session {
  constructor({ minutes = 2, handed = 'R' } = {}) {
    this.total = minutes * 60;
    this.handed = handed;
    this.zoneLen = this.total / ZONES.length;
    this.elapsed = 0; this.active = 0; this.matched = 0;
    this.zone = 0; this.defeated = 0; this.done = false;
    this._spawn();
  }
  _spawn() {
    this.germHp = Array(GERMS_PER_ZONE).fill(1);
    this.hpSec = (this.zoneLen * GOAL_RATIO) / GERMS_PER_ZONE; // 1匹あたりの秒数
  }
  get zoneLeft() { return Math.max(0, (this.zone + 1) * this.zoneLen - this.elapsed); }
  get target() { return this.germHp.findIndex(h => h > 0); }

  /** dt: 秒。顔が見えていない間は時間を止める */
  tick(dt, { faceOk, brushing, pos }) {
    const ev = [];
    if (this.done || !faceOk) return ev;
    this.elapsed += dt;
    if (brushing) {
      this.active += dt;
      const match = !!pos && sideMatches(ZONES[this.zone].side, pos.u, this.handed);
      if (match) this.matched += dt;
      const i = this.target;
      if (i >= 0) {
        this.germHp[i] -= (dt / this.hpSec) * (match ? 1.3 : 1);
        if (this.germHp[i] <= 0) { 
          this.defeated++; ev.push({ type: 'defeat', index: i });
          if (this.target < 0) this._spawn(); // 全滅したら次の群れ。最後まで相手がいるようにする
        }
      }
    }
    if (this.elapsed >= this.total) {
      this.done = true; ev.push({ type: 'done' });
    } else if (this.elapsed >= (this.zone + 1) * this.zoneLen) {
      this.zone++; this._spawn(); ev.push({ type: 'zone', zone: this.zone });
    }
    return ev;
  }
  /** 0〜100点。往復の速さは点に入れない */
  get score() {
    const goal = this.total * GOAL_RATIO;
    return Math.round(70 * Math.min(1, this.active / goal) + 30 * Math.min(1, this.matched / goal));
  }
}

export const LEVELS = [0, 150, 400, 900, 1800];
export function levelOf(points) {
  let lv = 0;
  LEVELS.forEach((need, i) => { if (points >= need) lv = i; });
  return { level: lv + 1, next: LEVELS[lv + 1] ?? null, base: LEVELS[lv] };
}

export const DAILY_LIMIT = 3;
/** 記録に1回分を足す。元のデータは変えずに新しいものを返す */
export function addResult(p, score, day) {
  const today = p.day === day ? p.today : 0;
  const gained = today < DAILY_LIMIT ? score : 0;
  return { points: p.points + gained, day, today: today + 1, count: p.count + 1, gained };
}
