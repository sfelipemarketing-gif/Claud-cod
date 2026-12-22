/** Fontes de imagem do compositor. Monitor usa proxies em <video>; render usa quadros exatos dos originais. */
import { type Clip, type MediaRef } from '../core/model.ts'
import { parseCube } from '../core/lut.ts'
import type { GL, Tex } from './gl.ts'

export interface FrameSrc { tex: Tex; w: number; h: number }
export interface Sources { frame(c: Clip, m: MediaRef, t: number, f: number): FrameSrc | null }
export const mediaUrl = (id: string, k = 'view') => `/api/media/${id}/${k}`

interface Anim { draw: (t: number, c: Clip, rx: number, ry: number) => HTMLCanvasElement; tex?: Tex; key?: string; w: number; h: number }
/** imagens, Lottie, 3D e LUTs — comuns ao monitor e ao render */
export class Assets {
  gl: GL
  private img = new Map<string, FrameSrc | Promise<unknown>>()
  private anim = new Map<string, Anim | Promise<unknown>>()
  private lut = new Map<string, { t: WebGLTexture; size: number } | Promise<unknown>>()
  onReady: () => void
  constructor(gl: GL, onReady: () => void) { this.gl = gl; this.onReady = onReady }
  private lazy<T>(m: Map<string, T | Promise<unknown>>, id: string, load: () => Promise<T>): T | null {
    const x = m.get(id)
    if (x instanceof Promise) return null
    if (x) return x
    this.loading++; m.set(id, load().finally(() => this.loading--).then((v) => { m.set(id, v); this.onReady() }).catch((e) => { console.warn('Falha ao carregar', id, e); /* mantém a promessa resolvida: evita novas tentativas em laço */ }))
    return null
  }
  /** há carregamentos em andamento? */
  get busy() { return this.loading > 0 }
  private loading = 0
  async wait() { for (const m of [this.img, this.anim, this.lut]) await Promise.all([...m.values()].filter((v) => v instanceof Promise)) }
  image(m: MediaRef) {
    return this.lazy(this.img, m.id, async () => {
      const i = new Image()
      i.src = mediaUrl(m.id); await i.decode()
      const max = Math.min(8192, this.gl.gl.getParameter(this.gl.gl.MAX_TEXTURE_SIZE)), w = i.naturalWidth || m.width, h = i.naturalHeight || m.height
      const svg = m.codec === 'svg', q = svg ? Math.min(2048 / Math.max(w, h), 4) : Math.min(1, max / Math.max(w, h))
      let src: TexImageSource = i
      if (q !== 1) { const c = document.createElement('canvas'); c.width = Math.round(w * q); c.height = Math.round(h * q); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height); src = c }
      return { tex: this.gl.upload(src, w, h, undefined, true), w: m.width || w, h: m.height || h } as FrameSrc
    })
  }
  animated(c: Clip, m: MediaRef, t: number, rx = 0, ry = 0): FrameSrc | null {
    const a = this.lazy(this.anim, m.id, () => (m.kind === 'lottie' ? loadLottie(m) : loadModel(m)))
    if (!a) return null
    const key = `${t.toFixed(4)}|${rx}|${ry}`
    if (a.key !== key) { a.tex = this.gl.upload(a.draw(t, c, rx, ry), a.w, a.h, a.tex); a.key = key }
    return { tex: a.tex!, w: a.w, h: a.h }
  }
  cube(id: string) {
    return this.lazy(this.lut, id, async () => {
      const r = await fetch(mediaUrl(id, 'file'))
      if (!r.ok) throw new Error('LUT indisponível')
      const l = parseCube(await r.text()), gl = this.gl.gl, t = gl.createTexture()!, n = l.size ** 3, px = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) px[i * 4 + q] = Math.min(1, Math.max(0, l.data[i * 3 + q])); px[i * 4 + 3] = 1 }
      gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, l.size, l.size, l.size, 0, gl.RGBA, gl.FLOAT, px)
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR)
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE)
      return { t, size: l.size }
    })
  }
}

async function loadLottie(m: MediaRef): Promise<Anim> {
  // versão "light": sem avaliador de expressões, portanto sem execução de código embutido no arquivo
  const lottie = (await import('lottie-web/build/player/lottie_light_canvas')).default
  const data = await (await fetch(mediaUrl(m.id, 'file'))).json(), cv = document.createElement('canvas'), q = Math.min(2, 2048 / Math.max(m.width, m.height))
  cv.width = Math.round(m.width * q); cv.height = Math.round(m.height * q)
  const a = lottie.loadAnimation({ renderer: 'canvas', loop: false, autoplay: false, animationData: data, rendererSettings: { context: cv.getContext('2d')!, clearCanvas: true, preserveAspectRatio: 'xMidYMid meet' } } as never)
  await new Promise<void>((r) => { if ((a as any).isLoaded) r(); else { a.addEventListener('DOMLoaded', () => r()); setTimeout(r, 4000) } })
  const n = a.totalFrames
  return { w: m.width, h: m.height, draw: (t: number) => { a.goToAndStop(Math.min(n - 0.01, Math.max(0, t * m.fps) % Math.max(1, n)), true); return cv } }
}
async function loadModel(m: MediaRef): Promise<Anim> {
  const [T, { GLTFLoader }] = await Promise.all([import('three'), import('three/addons/loaders/GLTFLoader.js')])
  const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  r.setSize(1024, 1024, false); r.toneMapping = T.ACESFilmicToneMapping
  const g = await new GLTFLoader().loadAsync(mediaUrl(m.id, 'file')), s = new T.Scene(), pivot = new T.Group(), cam = new T.PerspectiveCamera(30, 1, 0.01, 100)
  const b = new T.Box3().setFromObject(g.scene), ctr = b.getCenter(new T.Vector3()), rad = b.getSize(new T.Vector3()).length() / 2 || 1
  g.scene.position.sub(ctr); pivot.add(g.scene); pivot.scale.setScalar(1 / rad); s.add(pivot, new T.HemisphereLight(0xffffff, 0x556677, 1.6))
  const key = new T.DirectionalLight(0xffffff, 2.6); key.position.set(2, 3, 4); s.add(key)
  const rim = new T.DirectionalLight(0xffd9b8, 1.4); rim.position.set(-3, 2, -3); s.add(rim)
  cam.position.z = 4.1
  const mix = g.animations.length ? new T.AnimationMixer(g.scene) : null
  if (mix) for (const c of g.animations) mix.clipAction(c).play()
  return { w: 1000, h: 1000, draw: (t: number, _c: Clip, rx: number, ry: number) => { mix?.setTime(t); pivot.rotation.set((rx * Math.PI) / 180, (ry * Math.PI) / 180, 0); r.render(s, cam); return r.domElement } }
}

const fonts = new Map<string, Promise<unknown>>()
/** registra fontes importadas; o nome da família é o nome do arquivo */
export function loadFonts(media: MediaRef[]) {
  return Promise.all(media.filter((m) => m.kind === 'font').map((m) => { let p = fonts.get(m.id); if (!p) { const f = new FontFace(fontFamily(m), `url(${mediaUrl(m.id, 'file')})`); p = f.load().then(() => document.fonts.add(f)).catch(() => {}); fonts.set(m.id, p) } return p }))
}
export const fontFamily = (m: MediaRef) => m.name.replace(/\.\w+$/, '')
