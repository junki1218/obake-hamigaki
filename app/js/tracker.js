// カメラ映像から顔と手の位置を読む。映像はこの端末の中だけで処理し、どこにも送らない。
// 公開するときは LIB と MODEL を同梱ファイルのパスに変える（今は試作なので配布元から読む）。
const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models';
const PATHS = {
  face: `${MODEL}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
  hand: `${MODEL}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
};

/** 顔の478点から、使う値だけを鏡像の映像座標で取り出す */
export function faceFrom(lm, W, H) {
  const p = i => ({ x: (1 - lm[i].x) * W, y: lm[i].y * H });
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mouth = mid(p(13), p(14));
  const top = p(10), chin = p(152), r = p(234), l = p(454), eyeR = p(33), eyeL = p(263);
  // 横を向くと幅が縮むので、顔の高さからの見積もりを下限にする
  const w = Math.max(dist(r, l), dist(top, chin) * 0.75);
  const c = mid(r, l);
  return {
    mx: mouth.x, my: mouth.y, w,
    roll: Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x),
    yaw: (p(1).x - c.x) / w,
    tx: top.x, ty: top.y,
  };
}

/** 手のひらの中心。指先は歯ブラシで隠れやすいので使わない */
export function palmFrom(lm, W, H) {
  const ids = [0, 5, 9, 13, 17];
  const s = ids.reduce((a, i) => ({ x: a.x + lm[i].x, y: a.y + lm[i].y }), { x: 0, y: 0 });
  return { x: (1 - s.x / ids.length) * W, y: (s.y / ids.length) * H };
}

export class Tracker {
  async load() {
    const { FilesetResolver, FaceLandmarker, HandLandmarker } = await import(`${LIB}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
    const make = async (Cls, path, extra) => {
      const opt = delegate => ({
        baseOptions: { modelAssetPath: path, delegate }, runningMode: 'VIDEO', ...extra,
      });
      try { return await Cls.createFromOptions(files, opt('GPU')); }
      catch { return Cls.createFromOptions(files, opt('CPU')); }
    };
    this.faceNet = await make(FaceLandmarker, PATHS.face, { numFaces: 1 });
    this.handNet = await make(HandLandmarker, PATHS.hand, {
      numHands: 2, minHandDetectionConfidence: 0.4, minTrackingConfidence: 0.4,
    });
    this.lastFace = null; this.lastFaceT = -Infinity; this.lastT = 0;
    // 最初の1回だけ極端に重いので、読み込み中に済ませておく
    const blank = document.createElement('canvas'); blank.width = 320; blank.height = 240;
    blank.getContext('2d').fillRect(0, 0, 320, 240);
    this.detect(blank, 320, 240, performance.now());
  }
  detect(src, W, H, now) {
    const t = this.lastT = Math.max(now, this.lastT + 1); // 時刻は必ず増やす必要がある
    const f = this.faceNet.detectForVideo(src, t).faceLandmarks?.[0];
    if (f) { this.lastFace = faceFrom(f, W, H); this.lastFaceT = t; }
    // 手が顔をおおって見失っても、しばらくは直前の位置を使う
    const face = t - this.lastFaceT < 700 ? this.lastFace : null;
    const hands = (this.handNet.detectForVideo(src, t).landmarks ?? []).map(h => palmFrom(h, W, H));
    let hand = null;
    if (face && hands.length) {
      const d = h => Math.hypot(h.x - face.mx, h.y - face.my);
      hand = hands.reduce((a, b) => (d(a) <= d(b) ? a : b));
    }
    return { face, hand };
  }
}

/** カメラなしで流れを確かめるための、にせの顔と手（?demo を付けて開く） */
export class DemoSource {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.W = this.canvas.width = 640; this.H = this.canvas.height = 480;
  }
  detect(now) {
    const s = now / 1000, { W, H } = this;
    const roll = 0.16 * Math.sin(s * 0.7);
    const cx = W / 2 + 26 * Math.sin(s * 0.5), cy = H * 0.54, w = 165;
    const at = (u, v) => ({
      x: cx + w * (u * Math.cos(roll) - v * Math.sin(roll)),
      y: cy + w * (u * Math.sin(roll) + v * Math.cos(roll)),
    });
    const mouth = at(0, 0.36), top = at(0, -0.68);
    const resting = s % 12 > 9.5; // ときどき手を止める
    const hand = at(0.42 + (resting ? 0 : 0.09 * Math.sin(s * 18)), 0.5);
    const g = this.canvas.getContext('2d');
    // 本体側で左右反転して描かれるので、ここでは反転して描いておく
    g.setTransform(-1, 0, 0, 1, W, 0);
    g.fillStyle = '#cfdcd6'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(cx, cy); g.rotate(roll);
    g.fillStyle = '#7d8f88'; g.fillRect(-w * 0.75, w * 0.85, w * 1.5, H);
    g.fillStyle = '#e9c3a2'; g.beginPath(); g.ellipse(0, 0, w * 0.5, w * 0.68, 0, 0, 7); g.fill();
    g.fillStyle = '#3b3430';
    for (const x of [-0.2, 0.2]) { g.beginPath(); g.arc(x * w, -0.08 * w, 8, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0.36 * w, 26, 12, 0, 0, 7); g.fill();
    g.restore();
    g.strokeStyle = '#3d7ea6'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(mouth.x, mouth.y); g.lineTo(hand.x, hand.y); g.stroke();
    g.fillStyle = '#ddb08c'; g.beginPath(); g.arc(hand.x, hand.y, 30, 0, 7); g.fill();
    return { face: { mx: mouth.x, my: mouth.y, w, roll, yaw: 0, tx: top.x, ty: top.y }, hand };
  }
}
