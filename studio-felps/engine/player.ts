/** Player do monitor: relógio = AudioContext; vídeo via proxies com correção de deriva. */
import { getMedia, projectDuration, sourceTime, type Clip, type MediaRef, type Project } from '../core/model.ts'
import { Compositor, type RenderOpts } from './compositor.ts'
import { LOOKAHEAD, Mixer, SR } from './audio.ts'
import { loadFonts, mediaUrl, type FrameSrc, type Sources } from './sources.ts'
import type { GL, Tex } from './gl.ts'

interface V { el: HTMLVideoElement; tex?: Tex; last: number; ok: boolean; want: number; used: number; src: string }
class VideoPool implements Sources {
  map = new Map<string, V>(); gl: GL; redraw: () => void; playing = false; rate = 1
  constructor(gl: GL, redraw: () => void) { this.gl = gl; this.redraw = redraw }
  ensure(c: Clip, m: MediaRef): V | null {
    const ready = (m as MediaRef & { ready?: { proxy?: string } }).ready
    if (ready && !ready.proxy) return null // proxy ainda em geração
    let v = this.map.get(c.id)
    const src = mediaUrl(m.id)
    if (v && v.src !== src) { this.drop(c.id); v = undefined }
    if (!v) {
      const el = document.createElement('video')
      el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = src
      const n: V = { el, last: -1, ok: false, want: -1, used: performance.now(), src }
      el.addEventListener('seeked', () => { n.ok = true; n.last = -1; this.redraw() }); el.addEventListener('loadeddata', () => { n.ok = true; this.redraw() })
      el.addEventListener('error', () => { n.ok = false })
      this.map.set(c.id, (v = n))
    }
    v.used = performance.now()
    return v
  }
  /** leva o vídeo ao instante t (s na mídia) */
  sync(c: Clip, m: MediaRef, t: number) {
    const v = this.ensure(c, m)
    if (!v) return
    const el = v.el, T = Math.min(Math.max(0, t), Math.max(0, m.duration - 0.5 / (m.fps || 30))), hold = t > m.duration || t < 0, r = c.speed * this.rate
    if (this.playing && !hold && r >= 0.0625 && r <= 16) {
      el.playbackRate = r
      if (el.paused) { el.currentTime = T; el.play().catch(() => {}) }
      else if (Math.abs(el.currentTime - T) > 0.12 * Math.max(1, r) && !el.seeking) el.currentTime = T + 0.03 * r
    } else {
      if (!el.paused) el.pause()
      if (Math.abs(v.want - T) > 1e-4) { v.want = T; if (el.readyState > 0) el.currentTime = T + 0.001; else el.addEventListener('loadedmetadata', () => { el.currentTime = v.want + 0.001 }, { once: true }) }
    }
  }
  frame(c: Clip, m: MediaRef): FrameSrc | null {
    const v = this.map.get(c.id)
    if (!v) return null
    const el = v.el
    if (el.readyState >= 2 && el.videoWidth && !(el.seeking && v.tex) && el.currentTime !== v.last) { v.tex = this.gl.upload(el, el.videoWidth, el.videoHeight, v.tex); v.last = el.currentTime }
    return v.tex ? { tex: v.tex, w: m.width, h: m.height } : null
  }
  pauseAll(keep?: Set<string>) { for (const [k, v] of this.map) if (!keep?.has(k) && !v.el.paused) { v.el.pause(); v.want = -1 } }
  get pending() { for (const v of this.map.values()) if (v.el.seeking || (v.el.readyState < 2 && !v.el.error && performance.now() - v.used < 3000)) return true; return false }
  drop(k: string) { const v = this.map.get(k); if (!v) return; v.el.pause(); v.el.removeAttribute('src'); v.el.load(); this.gl.del(v.tex); this.map.delete(k) }
  trim(keep: Set<string>) { const l = [...this.map].filter(([k]) => !keep.has(k)).sort((a, b) => a[1].used - b[1].used); while (this.map.size > 10 && l.length) this.drop(l.shift()![0]) }
}

export class Player {
  comp: Compositor; pool: VideoPool; ctx?: AudioContext; mixer?: Mixer
  project!: Project; frame = 0; playing = false; rate = 1; loop = false; opts: RenderOpts = {}
  onFrame: (f: number) => void = () => {}; onState: (playing: boolean) => void = () => {}; onError: (m: string) => void = () => {}
  drawMs = 0; dropped = 0
  private raf = 0; private dirty = false; private t0 = 0; private f0 = 0; private until = 0; private timer = 0; private seq = 0; private wall = 0
  constructor(canvas: HTMLCanvasElement) { this.comp = new Compositor(canvas, () => this.redraw()); this.pool = new VideoPool(this.comp.g, () => this.redraw()); document.fonts.addEventListener('loadingdone', this.redraw) }
  setProject(p: Project) {
    const old = this.project
    this.project = p
    if (!old || old.media !== p.media) loadFonts(p.media).then(() => this.redraw())
    if (this.playing && old && (old.clips !== p.clips || old.tracks !== p.tracks || old.master !== p.master || old.settings !== p.settings)) this.startAudio()
    this.redraw()
  }
  setSize(w: number, h: number) { this.comp.resize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))); this.redraw() }
  redraw = () => { if (!this.dirty && !this.playing) { this.dirty = true; requestAnimationFrame(() => { this.dirty = false; if (!this.playing) this.draw() }) } }
  seek(f: number) { this.frame = Math.max(0, Math.round(f)); if (this.playing) this.startAudio(); this.onFrame(this.frame); this.redraw() }

  /** frame na pausa é inteiro; na reprodução deriva do relógio */
  private draw() {
    const p = this.project
    if (!p) return
    const f = Math.floor(this.frame), fps = p.settings.fps, vids = new Set<string>(), t = performance.now()
    this.pool.playing = this.playing; this.pool.rate = this.rate
    const exact = this.playing ? this.frame : f
    for (const { c, prev } of Compositor.active(p, f)) for (const x of [c, prev]) { const m = x && getMedia(p, x.mediaId); if (x && m?.kind === 'video') { vids.add(x.id); this.pool.sync(x, m, sourceTime(x, exact, fps)) } }
    this.pool.pauseAll(vids)
    // pré-carrega os próximos clipes para cortes sem engasgo
    if (this.playing) for (const c of p.clips) if (c.type === 'video' && c.start > f && c.start - f < fps * 1.2 * this.rate) { const m = getMedia(p, c.mediaId); if (m) { vids.add(c.id); const v = this.pool.ensure(c, m); if (v && v.want !== c.in) { v.want = c.in; if (v.el.readyState > 0) v.el.currentTime = c.in + 0.001 } } }
    this.pool.trim(vids)
    try { this.comp.present(p, f, this.pool, this.opts) } catch (e) { this.onError((e as Error).message) }
    this.drawMs = this.drawMs * 0.9 + (performance.now() - t) * 0.1
  }
  /** espera o quadro atual estabilizar (miniaturas, testes) */
  async settle(ms = 6000) { const t = performance.now(); await this.comp.assets.wait(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); while (this.pool.pending && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 30)); await this.comp.assets.wait(); this.draw() }

  async play(rate = 1) {
    const end = projectDuration(this.project)
    if (!end) return
    if (this.frame >= end - 1) this.frame = 0
    this.rate = rate
    this.ctx ??= new AudioContext({ sampleRate: SR, latencyHint: 'interactive' })
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 300))])
    this.playing = true; this.onState(true); this.startAudio()
    cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.tick)
  }
  pause() { if (!this.playing) return; this.playing = false; this.seq++; clearInterval(this.timer); this.mixer?.stop(); this.mixer = undefined; this.pool.pauseAll(); this.frame = Math.floor(this.frame); this.onFrame(this.frame); this.onState(false); this.redraw() }
  dispose() { document.fonts.removeEventListener('loadingdone', this.redraw); for (const k of [...this.pool.map.keys()]) this.pool.drop(k); void this.ctx?.close(); this.comp.g.gl.getExtension('WEBGL_lose_context')?.loseContext() }
  toggle() { this.playing ? this.pause() : void this.play() }

  private get clock() { return this.ctx!.state === 'running' ? this.ctx!.currentTime : (performance.now() - this.wall) / 1000 }
  private startAudio() {
    const c = this.ctx!, fps = this.project.settings.fps, s = ++this.seq
    this.mixer?.stop(); clearInterval(this.timer); this.wall = performance.now()
    const m = (this.mixer = new Mixer(c, this.project, true)), lead = 0.06
    this.f0 = this.frame; this.t0 = this.clock + lead; this.until = this.f0 / fps
    const at = (t: number) => this.t0 + (t - this.f0 / fps) / this.rate
    const pump = () => {
      if (s !== this.seq) return
      const now = this.frame / fps
      while (this.until < now + LOOKAHEAD * 1.5 * this.rate) { const a = this.until; this.until += LOOKAHEAD * 0.5; m.schedule(a, this.until, at, this.rate).catch((e) => { if (s === this.seq) this.onError(e.message) }) }
    }
    pump(); this.timer = window.setInterval(pump, 200)
  }
  private tick = () => {
    if (!this.playing) return
    const p = this.project, end = projectDuration(p), lat = this.ctx!.state === 'running' ? (this.ctx!.outputLatency || 0) : 0
    this.frame = Math.max(this.f0, this.f0 + (this.clock - this.t0 - lat) * p.settings.fps * this.rate)
    if (this.frame >= end) { if (this.loop) { this.frame = 0; this.startAudio() } else { this.frame = Math.max(0, end - 1); this.pause(); return } }
    this.draw(); this.onFrame(this.frame)
    this.raf = requestAnimationFrame(this.tick)
  }
}
