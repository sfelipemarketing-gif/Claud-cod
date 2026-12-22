/** Página de render (sem interface): lê o trabalho, mixa o áudio, compõe quadro a quadro e envia ao FFmpeg. */
import { clipEnd, getMedia, type Clip, type MediaRef, type Project } from '../core/model.ts'
import { isAudioOnly, type RenderSettings } from '../core/render.ts'
import { FONTS } from '../core/effects.ts'
import { Compositor } from './compositor.ts'
import { renderAudio } from './audio.ts'
import { loadFonts, type FrameSrc, type Sources } from './sources.ts'
import type { GL, Tex } from './gl.ts'
import './fonts.ts'

/** fluxo sequencial de quadros exatos do arquivo original */
class Stream {
  r: ReadableStreamDefaultReader<Uint8Array>; buf: Uint8Array; fill = 0; idx = -1; cur?: Uint8Array; rest?: Uint8Array; done = false; ac = new AbortController(); size: number
  static async open(url: string, size: number) { const ac = new AbortController(), q = await fetch(url, { signal: ac.signal }); if (!q.ok) throw new Error('Falha ao decodificar mídia'); const s = new Stream(q.body!.getReader(), size); s.ac = ac; return s }
  constructor(r: ReadableStreamDefaultReader<Uint8Array>, size: number) { this.r = r; this.size = size; this.buf = new Uint8Array(size) }
  private async next(): Promise<boolean> {
    if (this.done) return false
    const b = this.cur ? new Uint8Array(this.size) : this.buf
    let n = 0
    while (n < this.size) {
      let c = this.rest; this.rest = undefined
      if (!c) { const x = await this.r.read(); if (x.done) { this.done = true; return false } c = x.value }
      const k = Math.min(c.length, this.size - n); b.set(k === c.length ? c : c.subarray(0, k), n); n += k
      if (k < c.length) this.rest = c.subarray(k)
    }
    this.cur = b; this.idx++
    return true
  }
  /** avança até o quadro i; no fim da mídia mantém o último */
  async to(i: number) { while (this.idx < i) if (!(await this.next())) break; return this.cur }
  close() { this.ac.abort() }
}
class RenderSources implements Sources {
  map = new Map<string, { s: Stream; w: number; h: number; tex?: Tex; up: number; from: number; n: number }>(); gl: GL; p: Project; fps: number; k: number
  constructor(gl: GL, p: Project, s: RenderSettings) { this.gl = gl; this.p = p; this.fps = s.fps; this.k = s.width / p.settings.width }
  /** prepara os quadros necessários antes de compor o instante f */
  async prepare(f: number, last: number) {
    const need = new Set<string>(), P = this.p, ratio = P.settings.fps / this.fps
    for (const { c, prev } of Compositor.active(P, f)) for (const x of [c, prev]) {
      const m = x && getMedia(P, x.mediaId)
      if (!x || m?.kind !== 'video') continue
      need.add(x.id)
      let e = this.map.get(x.id)
      if (!e) {
        const [w, h] = this.size(x, m), tail = Math.max(0, ...P.clips.filter((q) => q.trackId === x.trackId && q.start === clipEnd(x) && q.transIn).map((q) => q.transIn!.dur))
        const n = Math.max(1, Math.ceil((Math.min(clipEnd(x) + tail, last) - f) / ratio) + 1), at = x.in + ((f - x.start) / P.settings.fps) * x.speed
        const s = await Stream.open(`/api/media/${m.id}/frames?in=${at}&speed=${x.speed}&fps=${this.fps}&n=${n}&w=${w}&h=${h}`, w * h * 4)
        this.map.set(x.id, (e = { s, w, h, up: -1, from: f, n }))
      }
      const i = Math.round((f - e.from) / ratio), b = await e.s.to(i)
      if (!b) throw new Error(`Não foi possível ler quadros de "${m.name}".`)
      if (e.up !== e.s.idx) { e.tex = this.gl.upload(b, e.w, e.h, e.tex, false); e.tex.premul = false; e.up = e.s.idx }
    }
    for (const [k, e] of this.map) if (!need.has(k)) { e.s.close(); this.gl.del(e.tex); this.map.delete(k) }
  }
  /** decodifica no tamanho em que será exibido: economiza banda sem perder nitidez */
  private size(c: Clip, m: MediaRef): [number, number] {
    const { width: W, height: H } = this.p.settings, fit = c.fit === 'none' ? 1 : c.fit === 'cover' ? Math.max(W / m.width, H / m.height) : Math.min(W / m.width, H / m.height)
    const mx = (k: 'scale' | 'scaleX' | 'scaleY') => Math.max(Math.abs(c.t[k]), ...(c.anim['t.' + k] ?? []).map((q) => Math.abs(q.v))), extra = c.animIn || c.animOut || c.animLoop || c.transIn || this.p.clips.some((q) => q.type === 'camera') ? 1.3 : 1
    const q = Math.min(1, fit * this.k * mx('scale') * Math.max(mx('scaleX'), mx('scaleY')) * extra), ev = (v: number) => Math.max(2, Math.round((v * q) / 2) * 2)
    return [ev(m.width), ev(m.height)]
  }
  frame(c: Clip, m: MediaRef): FrameSrc | null { const e = this.map.get(c.id); return e?.tex ? { tex: e.tex, w: m.width, h: m.height } : null }
}

async function main() {
  const id = new URLSearchParams(location.search).get('job')!, api = `/api/render/${id}`, post = async (p: string, body: BodyInit) => { const r = await fetch(api + p, { method: 'POST', body }); if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'Falha de comunicação com o servidor') }
  try {
    const r = await fetch(api + '/spec')
    if (!r.ok) throw new Error('Trabalho de render não encontrado')
    const { project: p, settings: s, total } = (await r.json()) as { project: Project; settings: RenderSettings; total: number }, fps = p.settings.fps
    if ((s.audio || isAudioOnly(s.format)) && s.format !== 'png' && s.format !== 'gif') await renderAudio(p, s.from / fps, s.to / fps, (d, first) => post('/audio?first=' + (first ? 1 : 0), d as Float32Array<ArrayBuffer>))
    if (total) {
      await loadFonts(p.media); await Promise.all(FONTS.flatMap((f) => [400, 500, 600, 700, 800, 900].flatMap((w) => [`${w} 20px "${f.f}"`, `italic ${w} 20px "${f.f}"`])).map((f) => document.fonts.load(f, 'Aãé').catch(() => {})))
      const cv = document.createElement('canvas'), C = new Compositor(cv, () => {}), src = new RenderSources(C.g, p, s), alpha = s.alpha || s.vcodec === 'prores4444'
      C.resize(s.width, s.height)
      const q: { px: () => Promise<Uint8Array> }[] = []
      let sending: Promise<void> = Promise.resolve(), inflight = 0, fail: Error | undefined
      const flush = (x: { px: () => Promise<Uint8Array> }) => { inflight++; const d = x.px(); sending = sending.then(async () => { await post('/frame', (await d) as Uint8Array<ArrayBuffer>); inflight-- }).catch((e) => { fail ??= e }) }
      for (let i = 0; i < total; i++) {
        const f = Math.min(s.to - 1e-6, s.from + (i * fps) / s.fps)
        await src.prepare(f, s.to)
        // recursos carregados sob demanda (imagens, LUTs, 3D): repete até tudo estar disponível
        let px = C.read(p, f, src, alpha)
        for (let n = 0; n < 4; n++) { const before = C.assets.busy; if (!before) break; await px(); await C.assets.wait(); px = C.read(p, f, src, alpha) }
        q.push({ px }); flush(q.shift()!)
        while (inflight > 3 && !fail) await new Promise((r) => setTimeout(r, 1))
        if (fail) throw fail
      }
      await sending; if (fail) throw fail
    }
    await post('/end', '{}')
  } catch (e) { await post('/end', JSON.stringify({ error: (e as Error).message })).catch(() => {}) }
}
void main()
