/** Grafo de áudio único para reprodução ao vivo (AudioContext) e mixagem final (OfflineAudioContext). */
import { canMakeSound, clamp, clipEnd, getMedia, isAudioTrack, type AudioFx, type Clip, type Project } from '../core/model.ts'
import { value } from '../core/anim.ts'

export const SR = 48000
export const db = (v: number) => (v <= -60 ? 0 : Math.pow(10, v / 20))
type Ctx = BaseAudioContext
const cache = new Map<string, Promise<Float32Array>>()
/** trecho PCM estéreo intercalado, com cache LRU em memória */
function pcm(id: string, from: number, dur: number, speed: number, dn: number): Promise<Float32Array> {
  const k = `${id}|${from.toFixed(4)}|${dur}|${speed}|${dn}`
  let p = cache.get(k)
  if (p) { cache.delete(k); cache.set(k, p); return p }
  p = fetch(`/api/media/${id}/pcm?from=${from}&dur=${dur}&speed=${speed}&denoise=${dn}`).then(async (r) => {
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'Áudio indisponível')
    const s = new Int16Array(await r.arrayBuffer()), f = new Float32Array(s.length)
    for (let i = 0; i < s.length; i++) f[i] = s[i] / 32768
    return f
  })
  p.catch(() => cache.delete(k)); cache.set(k, p)
  if (cache.size > 160) cache.delete(cache.keys().next().value!)
  return p
}
const irs = new Map<string, AudioBuffer>()
function impulse(ctx: Ctx, size: number) {
  const k = size.toFixed(2)
  let b = irs.get(k)
  if (!b) { const n = Math.round(SR * (0.4 + size * 4)); b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SR }); let s = 1; const r = () => { s = (s * 16807) % 2147483647; return s / 1073741823.5 - 1 }; for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += (r() - l) * (0.75 - t * 0.6); d[i] = i < 300 ? 0 : l * Math.pow(1 - t, 3.2) } } irs.set(k, b) }
  void ctx
  return b
}
export const fxActive = (x: AudioFx) => !!(x.hp || x.lp || x.low || x.lowMid || x.highMid || x.high || x.comp || x.limiter || x.reverb || x.delay || x.channels !== 'stereo')

/** cadeia de efeitos; devolve [entrada, saída] */
function chain(ctx: Ctx, x: AudioFx): [AudioNode, AudioNode] {
  const inp = ctx.createGain()
  let n: AudioNode = inp
  const to = (m: AudioNode) => { n.connect(m); n = m }
  if (x.channels !== 'stereo') {
    const s = ctx.createChannelSplitter(2), m = ctx.createChannelMerger(2)
    inp.channelCount = 2; inp.channelCountMode = 'explicit'; n.connect(s)
    if (x.channels === 'swap') { s.connect(m, 0, 1); s.connect(m, 1, 0) }
    else for (const src of x.channels === 'left' ? [0] : x.channels === 'right' ? [1] : [0, 1]) for (const o of [0, 1]) { const g = ctx.createGain(); g.gain.value = x.channels === 'mono' ? 0.5 : 1; s.connect(g, src); g.connect(m, 0, o) }
    n = m
  }
  const bq = (type: BiquadFilterType, f: number, g = 0, q = 0.9) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; b.Q.value = q; to(b) }
  if (x.hp) bq('highpass', x.hp, 0, 0.707); if (x.lp) bq('lowpass', x.lp, 0, 0.707)
  if (x.low) bq('lowshelf', 120, x.low); if (x.lowMid) bq('peaking', 450, x.lowMid); if (x.highMid) bq('peaking', 2800, x.highMid); if (x.high) bq('highshelf', 9000, x.high)
  if (x.comp > 0) {
    const c = ctx.createDynamicsCompressor(), g = ctx.createGain(); c.threshold.value = x.compThr; c.ratio.value = 1 + x.comp * 11; c.knee.value = 8; c.attack.value = 0.008; c.release.value = 0.18
    // Chrome já aplica ganho de compensação; este ajuste evita excesso
    g.gain.value = db(-x.comp * 2); to(c); to(g)
  }
  if (x.delay > 0) { const d = ctx.createDelay(2), fb = ctx.createGain(), w = ctx.createGain(), o = ctx.createGain(); d.delayTime.value = x.delayTime; fb.gain.value = Math.min(0.9, x.delayFb); w.gain.value = x.delay; n.connect(o); n.connect(d); d.connect(fb); fb.connect(d); d.connect(w); w.connect(o); n = o }
  if (x.reverb > 0) { const c = ctx.createConvolver(), w = ctx.createGain(), dry = ctx.createGain(), o = ctx.createGain(); c.buffer = impulse(ctx, x.reverbSize); w.gain.value = x.reverb * 1.4; dry.gain.value = 1 - x.reverb * 0.4; n.connect(dry); dry.connect(o); n.connect(c); c.connect(w); w.connect(o); n = o }
  if (x.limiter) to(limiter(ctx))
  return [inp, n]
}
function limiter(ctx: Ctx) { const c = ctx.createDynamicsCompressor(); c.threshold.value = -3; c.ratio.value = 20; c.knee.value = 0; c.attack.value = 0.001; c.release.value = 0.08; return c }

/** nível do clipe (ganho animado × fades) em um frame local */
export function level(c: Clip, lf: number) {
  const { fadeIn: a, fadeOut: z } = c.audio
  let g = db(value(c, 'audio.gain', lf))
  if (a > 0 && lf < a) g *= Math.sin((clamp(lf / a, 0, 1) * Math.PI) / 2)
  if (z > 0 && lf > c.dur - z) g *= Math.sin((clamp((c.dur - lf) / z, 0, 1) * Math.PI) / 2)
  return g
}
export function audible(p: Project): Clip[] {
  const solo = p.tracks.some((t) => t.solo), ok = new Set(p.tracks.filter((t) => !t.muted && (!solo || t.solo)).map((t) => t.id))
  return p.clips.filter((c) => c.enabled && ok.has(c.trackId) && !c.audio.muted && canMakeSound(c, getMedia(p, c.mediaId)))
}

const CHUNK = 2 // segundos de timeline
export class Mixer {
  ctx: Ctx; p: Project; master: GainNode; meters = new Map<string, AnalyserNode>(); masterMeter?: AnalyserNode[]
  private tracks = new Map<string, AudioNode>(); private clips = new Map<string, { inp: AudioNode; gain: GainNode }>(); private srcs = new Set<AudioBufferSourceNode>()
  dead = false
  constructor(ctx: Ctx, p: Project, meters = false) {
    this.ctx = ctx; this.p = p; this.master = ctx.createGain(); this.master.gain.value = db(p.master.gain)
    let end: AudioNode = this.master
    if (p.master.limiter) { const l = limiter(ctx); end.connect(l); const mk = ctx.createGain(); mk.gain.value = db(-1.7); l.connect(mk); end = mk }
    end.connect(ctx.destination)
    if (meters) { const s = ctx.createChannelSplitter(2); end.connect(s); this.masterMeter = [0, 1].map((i) => { const a = ctx.createAnalyser(); a.fftSize = 1024; s.connect(a, i); return a }) }
    for (const t of p.tracks) {
      const [i, o] = chain(ctx, t.fx), g = ctx.createGain(), pn = ctx.createStereoPanner()
      g.gain.value = db(t.gain); pn.pan.value = t.pan; o.connect(g); g.connect(pn); pn.connect(this.master)
      if (meters) { const a = ctx.createAnalyser(); a.fftSize = 512; pn.connect(a); this.meters.set(t.id, a) }
      this.tracks.set(t.id, i)
    }
  }
  private node(c: Clip) {
    let n = this.clips.get(c.id)
    if (!n) { const [i, o] = chain(this.ctx, c.audio.fx), gain = this.ctx.createGain(), pn = this.ctx.createStereoPanner(); pn.pan.value = c.audio.pan; o.connect(gain); gain.connect(pn); pn.connect(this.tracks.get(c.trackId)!); this.clips.set(c.id, (n = { inp: i, gain })) }
    return n
  }
  /** agenda o trecho [from,to) s da timeline; `at(t)` converte tempo da timeline em tempo do contexto. */
  async schedule(from: number, to: number, at: (t: number) => number, rate = 1) {
    const fps = this.p.settings.fps, jobs: Promise<void>[] = []
    for (const c of audible(this.p)) {
      const s = c.start / fps, e = clipEnd(c) / fps, a = Math.max(from, s), z = Math.min(to, e)
      if (z <= a) continue
      jobs.push((async () => {
        const own = c.speed !== 1 && c.audio.keepPitch, sp = own ? c.speed : 1, pr = own ? 1 : c.speed
        // posição no arquivo (variante já acelerada quando preserva o tom)
        const pos = (own ? c.in / c.speed : c.in) + (a - s) * pr, need = (z - a) * pr
        const d = await pcm(c.mediaId!, pos, need + 0.01, sp, c.audio.denoise)
        if (this.dead || d.length < 4) return
        const len = d.length >> 1, b = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: SR }), L = b.getChannelData(0), R = b.getChannelData(1)
        for (let i = 0; i < len; i++) { L[i] = d[i * 2]; R[i] = d[i * 2 + 1] }
        const n = this.node(c), src = this.ctx.createBufferSource()
        src.buffer = b; src.playbackRate.value = pr * rate; src.connect(n.inp)
        let when = at(a), off = 0
        const late = this.ctx.currentTime - when
        if (late > 0) { off = late * pr * rate; when = this.ctx.currentTime; if (off >= need) return }
        this.automate(c, n.gain.gain, a, z, at)
        src.start(when, off, Math.max(0, need - off)); this.srcs.add(src); src.onended = () => { this.srcs.delete(src); src.disconnect() }
      })())
    }
    const r = await Promise.allSettled(jobs), bad = r.find((x) => x.status === 'rejected')
    if (bad) throw (bad as PromiseRejectedResult).reason
  }
  private automate(c: Clip, g: AudioParam, a: number, z: number, at: (t: number) => number) {
    const fps = this.p.settings.fps, l0 = a * fps - c.start, l1 = z * fps - c.start, now = this.ctx.currentTime, set = (t: number, v: number, ramp: boolean) => { const w = Math.max(now, at(t)); ramp ? g.linearRampToValueAtTime(v, w) : g.setValueAtTime(v, w) }
    const moving = !!c.anim['audio.gain'] || l0 < c.audio.fadeIn || l1 > c.dur - c.audio.fadeOut
    set(a, level(c, l0), false)
    if (moving) { const n = Math.ceil((l1 - l0) * 2); for (let i = 1; i <= n; i++) { const l = l0 + ((l1 - l0) * i) / n; set((l + c.start) / fps, level(c, l), true) } }
  }
  stop() { this.dead = true; for (const s of this.srcs) try { s.stop() } catch { /* ainda não iniciado */ } this.master.disconnect() }
}
export const LOOKAHEAD = CHUNK

/** mixagem offline em blocos com pré-rolagem, para memória constante em projetos longos */
export async function renderAudio(p: Project, from: number, to: number, sink: (d: Float32Array, first: boolean) => Promise<void>, onProgress?: (q: number) => void) {
  const BLOCK = 60, PRE = 4
  for (let a = from; a < to - 1e-9; a += BLOCK) {
    const z = Math.min(to, a + BLOCK), pre = Math.min(PRE, a), t0 = a - pre, n = Math.round((z - t0) * SR), ctx = new OfflineAudioContext(2, n, SR), m = new Mixer(ctx, p)
    for (let t = t0; t < z; t += 10) await m.schedule(t, Math.min(z, t + 10), (q) => q - t0)
    const b = await ctx.startRendering(), sk = Math.round(pre * SR), L = b.getChannelData(0), R = b.getChannelData(1), o = new Float32Array((n - sk) * 2)
    for (let i = sk, j = 0; i < n; i++) { o[j++] = L[i]; o[j++] = R[i] }
    await sink(o, a === from); onProgress?.((z - from) / (to - from))
  }
}
