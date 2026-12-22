/** Algoritmos de análise (puros): cenas, movimento, assunto, batidas, silêncio, rastreamento e similaridade. */
export const AW = 64, AH = 36, AF = AW * AH * 3

export interface VideoAnalysis { fps: number; scenes: number[]; motion: number[]; subject: { t: number; x: number; y: number; conf: number }[] }
/** Recebe quadros RGB 64×36 em sequência. */
export class VideoAnalyzer {
  prev?: Uint8Array; n = 0; diffs: number[] = []; hist?: Float32Array; hd: number[] = []
  sal: { t: number; x: number; y: number; conf: number }[] = []
  acc = new Float32Array(AW * AH); accN = 0
  fps: number
  constructor(fps: number) { this.fps = fps }
  push(f: Uint8Array) {
    const h = new Float32Array(48), Y = new Float32Array(AW * AH)
    let d = 0
    for (let i = 0, k = 0; i < AF; i += 3, k++) {
      const r = f[i], g = f[i + 1], b = f[i + 2]
      Y[k] = 0.299 * r + 0.587 * g + 0.114 * b
      h[r >> 4]++; h[16 + (g >> 4)]++; h[32 + (b >> 4)]++
      if (this.prev) d += Math.abs(r - this.prev[i]) + Math.abs(g - this.prev[i + 1]) + Math.abs(b - this.prev[i + 2])
    }
    let q = 0
    if (this.hist) for (let i = 0; i < 48; i++) q += Math.abs(h[i] - this.hist[i])
    this.hd.push(q / (AW * AH * 6)); this.diffs.push(d / (AF * 255)); this.hist = h
    // saliência: movimento local (descontado o global) + contraste de cor + tom de pele + leve preferência central
    let mr = 0, mg = 0, mb = 0, mm = 0
    const mv = new Float32Array(AW * AH)
    for (let i = 0, k = 0; i < AF; i += 3, k++) {
      mr += f[i]; mg += f[i + 1]; mb += f[i + 2]
      if (this.prev) mm += mv[k] = Math.abs(f[i] - this.prev[i]) + Math.abs(f[i + 1] - this.prev[i + 1]) + Math.abs(f[i + 2] - this.prev[i + 2])
    }
    const N = AW * AH; mr /= N; mg /= N; mb /= N; mm /= N
    for (let y = 1; y < AH - 1; y++) for (let x = 1; x < AW - 1; x++) {
      const k = y * AW + x, i = k * 3, r = f[i], g = f[i + 1], b = f[i + 2]
      const edge = Math.abs(Y[k + 1] - Y[k - 1]) + Math.abs(Y[k + AW] - Y[k - AW])
      const col = Math.hypot(r - mr, g - mg, b - mb)
      const skin = r > 80 && r > g && g > b * 0.85 && r - g > 12 && r - g < 90 && r - b > 20 ? 90 : 0
      const cx = (x / AW - 0.5) * 2, cy = (y / AH - 0.5) * 2
      this.acc[k] += (Math.max(0, mv[k] - mm * 1.5) * 1.4 + col * 0.7 + edge * 0.25 + skin) * (1 - 0.35 * Math.min(1, cx * cx + cy * cy))
    }
    this.accN++; this.n++
    if (this.accN >= Math.max(1, Math.round(this.fps / 4))) this.flush()
    this.prev = f.slice()
  }
  flush() {
    if (!this.accN) return
    const s = Float32Array.from(this.acc).sort(), thr = s[Math.floor(s.length * 0.85)]
    let w = 0, x = 0, y = 0, tot = 0
    for (let k = 0; k < this.acc.length; k++) { tot += this.acc[k]; if (this.acc[k] > thr) { const v = this.acc[k] - thr; w += v; x += v * (k % AW); y += v * Math.floor(k / AW) } }
    this.sal.push({ t: (this.n - this.accN / 2) / this.fps, x: w ? (x / w + 0.5) / AW : 0.5, y: w ? (y / w + 0.5) / AH : 0.5, conf: tot ? w / tot : 0 })
    this.acc.fill(0); this.accN = 0
  }
  finish(): VideoAnalysis {
    this.flush()
    const scenes: number[] = [], gap = this.fps * 0.4
    for (let i = 1; i < this.n; i++) {
      // corte: pico isolado em histograma e diferença de pixels frente à vizinhança
      const around = [this.diffs[i - 2], this.diffs[i - 1], this.diffs[i + 1], this.diffs[i + 2]].filter((v) => v != null)
      const base = around.reduce((a, b) => a + b, 0) / Math.max(1, around.length)
      if (this.diffs[i] > 0.05 && this.diffs[i] > base * 3 && this.hd[i] > 0.12 && (!scenes.length || i - scenes[scenes.length - 1] * this.fps > gap)) scenes.push(i / this.fps)
    }
    const step = Math.max(1, Math.round(this.fps / 2)), motion: number[] = []
    for (let i = 0; i < this.n; i += step) { const s = this.diffs.slice(i, i + step); motion.push(s.reduce((a, b) => a + b, 0) / s.length) }
    return { fps: this.fps, scenes, motion, subject: this.sal }
  }
}

export interface AudioAnalysis { rms: number[]; hop: number; bpm: number; beats: number[]; onsets: number[]; silences: [number, number][]; peakDb: number; speechLike: number }
/** pcm mono a `sr` Hz */
export function analyzeAudio(x: Float32Array, sr: number): AudioAnalysis {
  const hop = Math.round(sr / 100), n = Math.floor(x.length / hop), rms: number[] = [], flux = new Float32Array(n)
  // energia em 4 bandas via filtros de 1 polo — suficiente para ataque percussivo
  const fc = [150, 800, 3000].map((f) => 1 - Math.exp((-2 * Math.PI * f) / sr)), s = [0, 0, 0]
  let peak = 0, prev = [0, 0, 0, 0]
  for (let i = 0; i < n; i++) {
    const e = [0, 0, 0, 0]
    let q = 0
    for (let j = i * hop; j < (i + 1) * hop; j++) {
      const v = x[j]; q += v * v; peak = Math.max(peak, Math.abs(v))
      for (let b = 0; b < 3; b++) s[b] += fc[b] * (v - s[b])
      e[0] += s[0] ** 2; e[1] += (s[1] - s[0]) ** 2; e[2] += (s[2] - s[1]) ** 2; e[3] += (v - s[2]) ** 2
    }
    rms.push(Math.sqrt(q / hop))
    const l = e.map((v) => Math.log1p((v / hop) * 1e4))
    flux[i] = Math.max(0, l[0] - prev[0]) * 1.6 + Math.max(0, l[1] - prev[1]) + Math.max(0, l[2] - prev[2]) + Math.max(0, l[3] - prev[3]) * 0.8
    prev = l
  }
  // limiar local
  const on = new Float32Array(n), W = 40
  let sum = 0
  for (let i = 0; i < Math.min(W, n); i++) sum += flux[i]
  for (let i = 0; i < n; i++) { on[i] = Math.max(0, flux[i] - (1.2 * sum) / (2 * W)); if (i + W < n) sum += flux[i + W]; if (i - W >= 0) sum -= flux[i - W] }
  const onsets: number[] = []
  let mx = 0
  for (const v of on) mx = Math.max(mx, v)
  for (let i = 1; i < n - 1; i++) if (on[i] > mx * 0.18 && on[i] >= on[i - 1] && on[i] > on[i + 1] && (!onsets.length || i / 100 - onsets[onsets.length - 1] > 0.09)) onsets.push(i / 100)
  // tempo por autocorrelação (60–180 bpm) com preferência em torno de 120
  let best = 0, lag = 0
  const lim = Math.min(n, 100 * 120)
  const ac = (L: number) => { let a = 0; for (let i = L; i < lim; i++) a += on[i] * on[i - L]; return a / Math.max(1, lim - L) }
  const e0 = ac(0)
  for (let L = 33; L <= 100 && L < lim; L++) {
    const score = (ac(L) + 0.5 * ac(2 * L) + 0.25 * Math.max(ac(L - 1), ac(L + 1))) * Math.exp(-0.5 * (Math.log2(6000 / L / 120) / 0.8) ** 2)
    if (score > best) { best = score; lag = L }
  }
  const beats: number[] = []
  let bpm = 0
  if (lag && best > e0 * 0.12) {
    // programação dinâmica (Ellis 2007)
    const D = new Float32Array(n), B = new Int32Array(n).fill(-1)
    for (let i = 0; i < n; i++) {
      let bm = 0, bi = -1
      for (let j = Math.max(0, i - 2 * lag); j <= i - Math.floor(lag / 2); j++) { const v = D[j] - mx * 6 * Math.log((i - j) / lag) ** 2; if (v > bm) { bm = v; bi = j } }
      D[i] = on[i] + bm; B[i] = bi
    }
    let i = Math.max(0, n - lag)
    for (let j = i; j < n; j++) if (D[j] > D[i]) i = j
    for (; i >= 0; i = B[i]) { beats.push(i / 100); if (B[i] < 0) break }
    beats.reverse()
    if (beats.length > 2) bpm = Math.round((60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]) * 10) / 10
  }
  // silêncios: relativo ao nível típico do arquivo
  const sorted = [...rms].sort((a, b) => a - b), hi = sorted[Math.floor(sorted.length * 0.9)] ?? 0, thr = Math.max(0.0018, hi * 0.07), silences: [number, number][] = []
  let st = -1, dips = 0
  for (let i = 0; i <= n; i++) {
    const q = i < n && rms[i] < thr
    if (q && st < 0) st = i
    if (!q && st >= 0) { if (i - st >= 35) silences.push([st / 100, i / 100]); if (i - st >= 6) dips++; st = -1 }
  }
  // fala alterna sílabas e pausas; música sustenta o nível
  const speechLike = hi > 0.004 ? Math.min(1, dips / Math.max(1, n / 100) / 0.6) : 0
  return { rms, hop: 0.01, bpm, beats, onsets, silences, peakDb: 20 * Math.log10(peak || 1e-6), speechLike }
}

/** Rastreamento por correlação normalizada sobre quadros em tons de cinza. */
export class Tracker {
  t: Float32Array; hw: number; hh: number; x: number; y: number; W: number; H: number; R: number
  constructor(f: Uint8Array, W: number, H: number, x: number, y: number, w: number, h: number) {
    this.W = W; this.H = H; this.hw = Math.max(4, Math.round(w / 2)); this.hh = Math.max(4, Math.round(h / 2)); this.x = Math.round(x); this.y = Math.round(y)
    this.R = Math.max(10, Math.round(W * 0.06)); this.t = this.patch(f, this.x, this.y)
  }
  patch(f: Uint8Array, cx: number, cy: number, st = 1) {
    const o: number[] = []
    for (let y = -this.hh; y <= this.hh; y += st) for (let x = -this.hw; x <= this.hw; x += st) o.push(f[Math.min(this.H - 1, Math.max(0, cy + y)) * this.W + Math.min(this.W - 1, Math.max(0, cx + x))])
    return Float32Array.from(o)
  }
  ncc(a: Float32Array, b: Float32Array) {
    let ma = 0, mb = 0
    for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i] }
    ma /= a.length; mb /= b.length
    let n = 0, da = 0, db = 0
    for (let i = 0; i < a.length; i++) { const p = a[i] - ma, q = b[i] - mb; n += p * q; da += p * p; db += q * q }
    return n / Math.sqrt(da * db + 1e-6)
  }
  step(f: Uint8Array) {
    const st = Math.max(1, Math.floor(Math.min(this.hw, this.hh) / 6)), W2 = 2 * this.hw + 1, sub: number[] = []
    for (let y = 0; y <= 2 * this.hh; y += st) for (let x = 0; x <= 2 * this.hw; x += st) sub.push(this.t[y * W2 + x])
    const T = Float32Array.from(sub)
    let b = -2, bx = this.x, by = this.y
    const test = (x: number, y: number, s: number, t: Float32Array) => { const v = this.ncc(t, this.patch(f, x, y, s)); if (v > b) { b = v; bx = x; by = y } }
    for (let y = -this.R; y <= this.R; y += 3) for (let x = -this.R; x <= this.R; x += 3) test(this.x + x, this.y + y, st, T)
    const cx = bx, cy = by; b = -2
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) test(cx + x, cy + y, 1, this.t)
    if (b > 0.45) { this.x = bx; this.y = by; if (b > 0.75) { const p = this.patch(f, bx, by); for (let i = 0; i < p.length; i++) this.t[i] = this.t[i] * 0.95 + p[i] * 0.05 } }
    return { x: this.x, y: this.y, score: b }
  }
}
/** similaridade visual (0..1) entre quadros RGB 64×36: estrutura de luminância + cor média por região */
export function similarity(a: Uint8Array, b: Uint8Array) {
  const N = AW * AH, Y = (f: Uint8Array) => { const o = new Float32Array(N); let m = 0; for (let k = 0; k < N; k++) m += o[k] = 0.299 * f[k * 3] + 0.587 * f[k * 3 + 1] + 0.114 * f[k * 3 + 2]; m /= N; let s = 0; for (let k = 0; k < N; k++) { o[k] -= m; s += o[k] ** 2 } s = Math.sqrt(s) || 1; for (let k = 0; k < N; k++) o[k] /= s; return o }
  const ya = Y(a), yb = Y(b)
  let c = 0, d = 0
  for (let k = 0; k < N; k++) c += ya[k] * yb[k]
  for (let i = 0; i < AF; i++) d += Math.abs(a[i] - b[i])
  return Math.max(0, c) * 0.65 + (1 - Math.min(1, (d / AF / 255) * 3)) * 0.35
}
/** Suaviza a trajetória do assunto e a converte em poucos keyframes (movimento de câmera estável). */
export function subjectPath(s: VideoAnalysis['subject'], from: number, to: number, cuts: number[]): { t: number; x: number }[] {
  const q = s.filter((k) => k.t >= from - 0.3 && k.t <= to + 0.3)
  if (!q.length) return [{ t: from, x: 0.5 }]
  const med = q.map((_, i) => { const w = q.slice(Math.max(0, i - 4), i + 5).map((k) => k.x).sort((a, b) => a - b); return w[w.length >> 1] })
  const out: { t: number; x: number }[] = []
  let cur = med.slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, med.length)
  out.push({ t: from, x: cur })
  for (let i = 1; i < q.length; i++) {
    const cut = cuts.find((c) => c > q[i - 1].t && c <= q[i].t && c > from && c < to)
    if (cut != null) { const nx = med[Math.min(med.length - 1, i + 2)]; out.push({ t: cut - 0.001, x: cur }, { t: cut, x: nx }); cur = nx; continue }
    // zona morta: só reenquadra quando o assunto se afasta de verdade
    if (Math.abs(med[i] - cur) > 0.07 && q[i].t - out[out.length - 1].t > 0.6) { out.push({ t: Math.max(out[out.length - 1].t + 0.01, q[i].t - 0.7), x: cur }, { t: q[i].t, x: med[i] }); cur = med[i] }
  }
  return out.filter((k) => k.t <= to)
}
