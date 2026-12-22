/** Compositor: transforma (projeto, frame) em imagem. Sem estado de edição e sem dependência da interface. */
import { clamp, clipEnd, getMedia, isAudioTrack, sourceTime, type Clip, type Grade, type Project, type Transform } from '../core/model.ts'
import { transformAt, value, type AnimState } from '../core/anim.ts'
import { effectDef } from '../core/effects.ts'
import { curveFn } from '../core/curves.ts'
import { previous } from '../core/ops.ts'
import * as S from './shaders.ts'
import { GL, mul, persp, project as proj, rx, ry, rz, scale, skew, trans, type M4, type Target, type Tex } from './gl.ts'
import { drawShape, drawText, type Raster } from './vector.ts'
import { Assets, type Sources } from './sources.ts'

export interface RenderOpts { /** ignora cor e efeitos (comparação antes/depois) */ bypass?: boolean; split?: number; transparent?: boolean; showMask?: string }
interface Layer { tex: Tex; w: number; h: number }
const hex = (c = '#ffffff'): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number]
const DIRV: Record<string, [number, number]> = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] }

export class Compositor {
  g: GL
  assets: Assets
  canvas: HTMLCanvasElement
  private ras = new Map<string, { r: Raster; tex: Tex }>()
  private curves = new Map<string, WebGLTexture>()
  private p!: Project
  private k = 1; private W = 1; private H = 1
  constructor(canvas: HTMLCanvasElement, onReady: () => void) { this.canvas = canvas; this.g = new GL(canvas); this.assets = new Assets(this.g, onReady) }

  resize(w: number, h: number) { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h } }

  private layer(c: Clip, f: number, src: Sources, st: AnimState, t: Transform): Layer | null {
    const p = this.p, lf = f - c.start, m = getMedia(p, c.mediaId)
    if (c.type === 'text' || c.type === 'shape') {
      const old = this.ras.get(c.id), up = clamp(Math.ceil(t.scale * Math.max(Math.abs(t.scaleX), Math.abs(t.scaleY)) * 2) / 2, 1, 4) * this.k
      const r = c.type === 'text' ? drawText(c, lf, p.settings.width, p.settings.height, up, st.tracking, old?.r) : drawShape(c, lf, up, old?.r)
      if (!old || r !== old.r) { const tex = this.g.upload(r.canvas, r.w, r.h, old?.tex, true); this.ras.set(c.id, { r, tex }) }
      return { tex: this.ras.get(c.id)!.tex, w: r.w, h: r.h }
    }
    if (!m) return null
    const ts = sourceTime(c, f, p.settings.fps)
    const s = m.kind === 'image' ? this.assets.image(m) : m.kind === 'lottie' ? this.assets.animated(c, m, ts) : m.kind === 'model3d' ? this.assets.animated(c, m, lf / p.settings.fps, t.rotX, t.rotY) : m.kind === 'video' ? src.frame(c, m, ts, f) : null
    if (!s) return null
    const { width: W, height: H } = p.settings, q = c.fit === 'none' ? 1 : c.fit === 'cover' ? Math.max(W / m.width, H / m.height) : Math.min(W / m.width, H / m.height)
    return { tex: s.tex, w: m.width * q, h: m.height * q }
  }

  private camera(f: number): M4 | null {
    const p = this.p, ids = new Set(p.tracks.filter((t) => !t.hidden).map((t) => t.id))
    const c = p.clips.find((x) => x.type === 'camera' && x.enabled && ids.has(x.trackId) && x.start <= f && clipEnd(x) > f)
    if (!c) return null
    const { t } = transformAt(c, f - c.start, Math.min(p.settings.width, p.settings.height), p.settings.fps)
    return mul(mul(mul(scale(t.scale, t.scale), rz(-t.rot)), mul(rx(-t.rotX), ry(-t.rotY))), trans(-t.x, -t.y, -t.z))
  }
  matrix(c: Clip, t: Transform, cam: M4 | null): M4 {
    const { width: W, height: H } = this.p.settings, d3 = c.type === 'model3d'
    let m = mul(trans(t.x, t.y, t.z), mul(mul(rz(t.rot), d3 ? scale(1, 1) : mul(rx(t.rotX), ry(t.rotY))), mul(skew(t.skewX, t.skewY), scale(t.scale * t.scaleX, t.scale * t.scaleY))))
    if (cam && c.type !== 'camera') m = mul(cam, m)
    return mul(persp(W, H), m)
  }

  private drawLayer(c: Clip, L: Layer, t: Transform, st: AnimState, cam: M4 | null, to: Target, lf: number, op: number, blend: boolean) {
    const g = this.g, ms = c.masks.filter((m) => m.on).slice(0, 4), v = (id: string, k: string) => value(c, `mask.${id}.${k}`, lf), pts = new Float32Array(96)
    ms.forEach((m, i) => m.points?.slice(0, 12).forEach((q, j) => { pts[(i * 12 + j) * 2] = q[0] + v(m.id, 'x') - 0.5; pts[(i * 12 + j) * 2 + 1] = q[1] + v(m.id, 'y') - 0.5 }))
    g.use('layer', () => S.LAYER, S.VS_LAYER).tex('tex', L.tex).set({ mvp: this.matrix(c, t, cam), size: [L.w, L.h], anchor: [t.anchorX, t.anchorY], crop: [t.cropL, t.cropR, t.cropT, t.cropB], radius: t.radius, opacity: op, reveal: st.reveal, premul: L.tex.premul !== false, nMask: ms.length })
    if (ms.length) g.set({ mBox: ms.concat(Array(4 - ms.length).fill(ms[0])).flatMap((m) => [v(m.id, 'x'), v(m.id, 'y'), v(m.id, 'w'), v(m.id, 'h')]), mOpt: ms.concat(Array(4 - ms.length).fill(ms[0])).flatMap((m) => [v(m.id, 'feather'), v(m.id, 'opacity'), m.invert ? 1 : 0, 0]), mRot: [0, 1, 2, 3].map((i) => (ms[i] ? (v(ms[i].id, 'rot') * Math.PI) / 180 : 0)), mType: [0, 1, 2, 3].map((i) => (ms[i]?.type === 'ellipse' ? 1 : ms[i]?.type === 'polygon' ? 2 : 0)), mN: [0, 1, 2, 3].map((i) => Math.min(12, ms[i]?.points?.length ?? 0)), mPts: pts })
    g.draw(to, blend)
  }

  blur(src: Tex, r: number, w = this.W, h = this.H): Target {
    const g = this.g
    let s = r / 2, d = 1
    while (s > 12 && d < 16) { s /= 2; d *= 2 }
    const a = g.get(w / d, h / d), b = g.get(w / d, h / d)
    let from = src, tmp: Target | undefined
    // redução progressiva evita serrilhado
    for (let q = 2; q < d; q *= 2) { const n = g.get(w / q, h / q); g.use('copy', () => S.COPY).tex('tex', from).set({ op: 1 }).draw(n); g.free(tmp); from = tmp = n }
    g.use('blur', () => S.BLUR).tex('tex', from).set({ dir: [1 / a.w, 0], sigma: Math.max(0.3, s) }).draw(a); g.free(tmp)
    g.use('blur', () => S.BLUR).tex('tex', a).set({ dir: [0, 1 / a.h], sigma: Math.max(0.3, s) }).draw(b); g.free(a)
    return b
  }

  private curveTex(gr: Grade) {
    const key = JSON.stringify(gr.curves)
    let t = this.curves.get(key)
    if (!t) {
      const gl = this.g.gl, m = curveFn(gr.curves.m), ch = [gr.curves.r, gr.curves.g, gr.curves.b].map(curveFn), px = new Float32Array(1024)
      for (let i = 0; i < 256; i++) { ch.forEach((q, j) => (px[i * 4 + j] = clamp(m(q(i / 255)), 0, 1))); px[i * 4 + 3] = 1 }
      t = gl.createTexture()!
      gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 1, 0, gl.RGBA, gl.FLOAT, px)
      for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      if (this.curves.size > 40) { const [k0, v0] = this.curves.entries().next().value!; gl.deleteTexture(v0); this.curves.delete(k0) }
      this.curves.set(key, t)
    }
    return t
  }

  /** cor e efeitos não destrutivos; consome `a` e devolve o alvo resultante */
  private process(c: Clip, a: Target, f: number): Target {
    const g = this.g, lf = f - c.start, time = f / this.p.settings.fps
    const step = (fn: (to: Target) => void) => { const n = g.get(this.W, this.H); fn(n); g.free(a); a = n }
    const G = c.grade
    if (G?.on && G.mix > 0) {
      const v = (k: string) => value(c, 'grade.' + k, lf), lut = G.lutId ? this.assets.cube(G.lutId) : null
      // roda de cor: deslocamento cromático no círculo (x = vermelho↔ciano, y = verde↔magenta) + luminância
      const wheel = (w: { x: number; y: number; l: number }, k: number) => { const an = Math.atan2(w.y, w.x), r = Math.hypot(w.x, w.y); return [0, 2.0944, 4.18879].map((o) => Math.cos(an - o) * r * k + w.l * k) }
      step((to) => {
        g.use('grade', () => S.GRADE).tex('tex', a).tex('curves', this.curveTex(G))
        // o sampler 3D precisa de uma textura própria mesmo sem LUT
        g.tex('lut', lut?.t ?? this.noLut(), g.gl.TEXTURE_3D)
        g.set({ res: [this.W, this.H], mixv: v('mix'), ...Object.fromEntries(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temperature', 'tint', 'saturation', 'vibrance', 'hue', 'vignette', 'vignetteSoft', 'lutMix'].map((k) => [k, v(k)])), lutSize: lut?.size ?? 0, lift: wheel(G.lift, 0.35), gam: wheel(G.gamma, 0.6), gain: wheel(G.gain, 0.6), selOn: G.sel.on, sHue: G.sel.hue, sRange: G.sel.range, sSoft: G.sel.soft, sDH: G.sel.dHue, sDS: G.sel.dSat, sDL: G.sel.dLum }).draw(to)
      })
    }
    for (const e of c.fx) {
      const d = effectDef(e.type)
      if (!e.on || !d) continue
      const v = (k: string) => value(c, `fx.${e.id}.${k}`, lf), pk = d.params.map((q) => q.k), us = Object.fromEntries(pk.map((k) => ['u_' + k, v(k)])), mix = clamp(v('mix'), 0, 1)
      if (mix <= 0) continue
      const com = { res: [this.W, this.H], time, k: this.k, mixv: mix, color: hex(e.color ?? d.color), ...us }
      if (e.type === 'blur') { const r = v('radius') * this.k; if (r < 0.4) continue; const b = this.blur(a, r); step((to) => g.use('mixblur', () => S.HEAD_MIX).tex('tex', a).tex('b', b).set({ m: mix }).draw(to)); g.free(b) }
      else if (e.type in S.FX_MULTI) {
        let q: Tex = a, th: Target | undefined
        if (e.type === 'bloom') { th = g.get(this.W, this.H); g.use('bright', () => S.BRIGHT).tex('tex', a).set({ th: v('threshold') }).draw(th); q = th }
        const b = this.blur(q, Math.max(0.6, v('radius') * this.k)); g.free(th)
        step((to) => g.use('m_' + e.type, () => S.fxMulti(e.type, pk)).tex('tex', a).tex('blurred', b).set(com).draw(to)); g.free(b)
      } else step((to) => g.use('f_' + e.type, () => S.fxSource(e.type, pk)).tex('tex', a).set(com).draw(to))
    }
    return a
  }
  private _nl?: WebGLTexture
  private noLut() { if (!this._nl) { const gl = this.g.gl; this._nl = gl.createTexture()!; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_3D, this._nl); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR) } return this._nl }

  /** clipe isolado em um quadro transparente, já com cor/efeitos */
  private isolated(c: Clip, f: number, src: Sources, cam: M4 | null, o: RenderOpts): Target | null {
    const g = this.g, fps = this.p.settings.fps, size = Math.min(this.p.settings.width, this.p.settings.height), lf = f - c.start, { t, s } = transformAt(c, lf, size, fps), L = this.layer(c, f, src, s, t)
    if (!L) return null
    let a = g.clear(g.get(this.W, this.H))
    const N = c.motionBlur > 0 ? 14 : 1
    if (N > 1) for (let i = 0; i < N; i++) {
      const q = transformAt(c, lf + (i / (N - 1) - 0.5) * c.motionBlur, size, fps), one = g.clear(g.get(this.W, this.H))
      this.drawLayer(c, L, q.t, q.s, cam, one, lf, q.t.opacity, false)
      const gl = g.gl; g.use('copy', () => S.COPY).tex('tex', one).set({ op: 1 / N }); gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb); gl.viewport(0, 0, a.w, a.h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      g.free(one)
    } else this.drawLayer(c, L, t, s, cam, a, lf, t.opacity, false)
    if (t.blur > 0.2) { const b = this.blur(a, t.blur * this.k); const n = g.get(this.W, this.H); g.use('copy', () => S.COPY).tex('tex', b).set({ op: 1 }).draw(n); g.free(a, b); a = n }
    return o.bypass ? a : this.process(c, a, f)
  }

  /** clipes visuais ativos, de baixo para cima; `tail` marca o anterior estendido por uma transição */
  static active(p: Project, f: number): { c: Clip; prev?: Clip; tp?: number }[] {
    const out: { c: Clip; prev?: Clip; tp?: number }[] = []
    for (let i = p.tracks.length - 1; i >= 0; i--) {
      const tr = p.tracks[i]
      if (isAudioTrack(tr) || tr.hidden) continue
      for (const c of p.clips) {
        if (c.trackId !== tr.id || !c.enabled || c.start > f || clipEnd(c) <= f || c.type === 'camera') continue
        const x = c.transIn
        out.push(x && f < c.start + x.dur ? { c, prev: previous(p, c), tp: (f - c.start + 0.5) / x.dur } : { c })
      }
    }
    return out
  }

  /** Compõe o frame (pode ser fracionário). Retorna o alvo final; quem chama deve liberá-lo com g.free. */
  compose(p: Project, f: number, src: Sources, o: RenderOpts = {}): Target {
    this.p = p; this.W = this.canvas.width; this.H = this.canvas.height; this.k = this.W / p.settings.width
    const g = this.g, bg = hex(p.settings.background)
    let acc = g.clear(g.get(this.W, this.H), o.transparent ? [0, 0, 0, 0] : [...bg, 1])
    const cam = this.camera(f), size = Math.min(p.settings.width, p.settings.height)
    const mc = o.showMask ? p.clips.find((c) => c.id === o.showMask) : undefined
    if (mc) {
      // visão da máscara: branco = visível, preto = recortado
      const { t, s } = transformAt(mc, f - mc.start, size, p.settings.fps), L = mc.type === 'adjustment' ? { tex: this.white(), w: p.settings.width, h: p.settings.height } : this.layer(mc, f, src, s, t); g.free(acc); acc = g.clear(g.get(this.W, this.H), [0, 0, 0, 1])
      if (L) this.drawLayer(mc, { ...L, tex: this.white() }, { ...t, opacity: 1 }, s, mc.type === 'adjustment' ? null : cam, acc, f - mc.start, 1, true)
      return acc
    }
    for (const { c, prev, tp } of Compositor.active(p, f)) {
      if (c.type === 'adjustment') {
        if (o.bypass) continue
        const { t, s } = transformAt(c, f - c.start, size, p.settings.fps)
        const copy = g.get(this.W, this.H); g.use('copy', () => S.COPY).tex('tex', acc).set({ op: 1 }).draw(copy)
        const done = this.process(c, copy, f), m = g.clear(g.get(this.W, this.H))
        this.drawLayer(c, { tex: this.white(), w: p.settings.width, h: p.settings.height }, t, s, null, m, f - c.start, t.opacity * (tp ?? 1), false)
        const n = g.get(this.W, this.H); g.use('mixm', () => S.MIXM).tex('tex', done).tex('base', acc).tex('m', m).draw(n); g.free(acc, done, m); acc = n
        continue
      }
      const simple = !tp && c.blend === 'normal' && !c.motionBlur && (o.bypass || (!c.fx.some((e) => e.on) && !c.grade?.on))
      if (simple) {
        const { t, s } = transformAt(c, f - c.start, size, p.settings.fps)
        if (t.opacity <= 0) continue
        if (t.blur <= 0.2) { const L = this.layer(c, f, src, s, t); if (L) this.drawLayer(c, L, t, s, cam, acc, f - c.start, t.opacity, true); continue }
      }
      let a = this.isolated(c, f, src, cam, o)
      if (tp != null) {
        const A = (prev && this.isolated(prev, f, src, cam, o)) || g.clear(g.get(this.W, this.H)), B = a ?? g.clear(g.get(this.W, this.H)), n = g.get(this.W, this.H), x = c.transIn!
        g.use('t_' + x.type, () => S.trSource(x.type)).tex('tex', A).tex('texB', B).set({ t: clamp(tp, 0, 1), I: x.intensity, asp: this.W / this.H, D: DIRV[x.dir] ?? [1, 0], res: [this.W, this.H], time: f / p.settings.fps, k: this.k }).draw(n)
        g.free(A, B); a = n
      }
      if (!a) continue
      if (c.blend === 'normal') g.use('copy', () => S.COPY).tex('tex', a).set({ op: 1 }).draw(acc, true)
      else { const n = g.get(this.W, this.H); g.use('blend', () => S.BLEND).tex('tex', a).tex('base', acc).set({ mode: S.BLEND_IDS[c.blend] ?? 0 }).draw(n); g.free(acc); acc = n }
      g.free(a)
    }
    return acc
  }
  private _w?: Tex
  private white() { return (this._w ??= this.g.upload(new Uint8Array([255, 255, 255, 255]), 1, 1)) }

  /** desenha na tela, com divisão antes/depois opcional */
  present(p: Project, f: number, src: Sources, o: RenderOpts = {}) {
    const g = this.g, gl = g.gl, out = (t: Target) => g.use('out', () => S.OUT, S.VS_FLIP).tex('tex', t).set({ bg: hex(p.settings.background), keep: 0 }).draw(null)
    const a = this.compose(p, f, src, o); out(a); g.free(a)
    if (o.split != null) {
      const b = this.compose(p, f, src, { ...o, bypass: true })
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, Math.round(this.W * o.split), this.H); out(b); gl.disable(gl.SCISSOR_TEST); g.free(b)
    }
    this.gc(p)
  }
  /** lê RGBA (linha 0 = topo) para o codificador; leitura assíncrona via PBO */
  read(p: Project, f: number, src: Sources, transparent: boolean): () => Promise<Uint8Array> {
    const g = this.g, gl = g.gl, W = this.canvas.width, H = this.canvas.height, a = this.compose(p, f, src, { transparent }), n = W * H * 4
    if (!this._o || this._o.w !== W || this._o.h !== H) { const t = gl.createTexture()!, fb = gl.createFramebuffer()!; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); this._o = { t, fb, w: W, h: H } }
    g.use('outr', () => S.OUT).tex('tex', a).set({ bg: hex(p.settings.background), keep: transparent }).draw(this._o); g.free(a)
    const b = this._pbo.pop() ?? gl.createBuffer()!
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!; gl.flush(); this.gc(p)
    return async () => {
      for (;;) { const r = gl.clientWaitSync(s, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; if (r === gl.WAIT_FAILED || gl.isContextLost()) throw new Error('A GPU interrompeu a renderização.'); await new Promise((q) => setTimeout(q, 1)) }
      gl.deleteSync(s)
      const px = new Uint8Array(n); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this._pbo.push(b)
      return px
    }
  }
  private _o?: Target; private _pbo: WebGLBuffer[] = []
  private gc(p: Project) { if (this.ras.size > 60) { const ids = new Set(p.clips.map((c) => c.id)); for (const [k, v] of this.ras) if (!ids.has(k) || this.ras.size > 200) { this.g.del(v.tex); this.ras.delete(k) } } }

  /** cantos do clipe em px do quadro, para seleção e alças no monitor */
  quad(p: Project, c: Clip, f: number): { pts: [number, number][]; center: [number, number]; /** área de textura completa (espaço das máscaras) */ layer: [number, number][] } | null {
    this.p = p
    const { width: W, height: H, fps } = p.settings, { t } = transformAt({ ...c, animIn: undefined, animOut: undefined, animLoop: undefined }, f - c.start, Math.min(W, H), fps), m = getMedia(p, c.mediaId), r = this.ras.get(c.id)?.r
    let w = W, h = H
    if (r) { w = r.box.w; h = r.box.h } else if (m) { const q = c.fit === 'none' ? 1 : c.fit === 'cover' ? Math.max(W / m.width, H / m.height) : Math.min(W / m.width, H / m.height); w = m.width * q; h = m.height * q } else if (c.type !== 'adjustment') return null
    const M = this.matrix(c, t, this.camera(f)), a = (x: number, y: number) => proj(M, x - t.anchorX, y - t.anchorY, W, H), x0 = -w / 2 + t.cropL * w, x1 = w / 2 - t.cropR * w, y0 = -h / 2 + t.cropT * h, y1 = h / 2 - t.cropB * h
    const lw = (r?.w ?? w) / 2, lh = (r?.h ?? h) / 2
    return { pts: [a(x0, y0), a(x1, y0), a(x1, y1), a(x0, y1)], center: proj(M, 0, 0, W, H), layer: [a(-lw, -lh), a(lw, -lh), a(lw, lh), a(-lw, lh)] }
  }
}
