import { VS } from './shaders.ts'
export interface Tex { t: WebGLTexture; w: number; h: number; premul?: boolean; mip?: boolean }
export interface Target extends Tex { fb: WebGLFramebuffer }
type U = number | boolean | number[] | Float32Array | Int32Array

/** Camada mínima sobre WebGL2: programas com uniforms em cache e pool de alvos em ponto flutuante de 16 bits. */
export class GL {
  gl: WebGL2RenderingContext
  float: boolean
  private progs = new Map<string, { p: WebGLProgram; u: Map<string, { l: WebGLUniformLocation; t: number; n: number }> }>()
  private pool: Target[] = []
  private unit = 0
  cur!: { p: WebGLProgram; u: Map<string, { l: WebGLUniformLocation; t: number; n: number }> }
  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('WebGL2 não está disponível. Ative a aceleração de hardware no navegador.')
    this.gl = gl
    this.float = !!gl.getExtension('EXT_color_buffer_float')
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  }
  use(key: string, fs: () => string, vs = VS) {
    let p = this.progs.get(key)
    if (!p) {
      const gl = this.gl, P = gl.createProgram()!
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs()]] as const) {
        const h = gl.createShader(t)!
        gl.shaderSource(h, s); gl.compileShader(h)
        if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader ${key}: ${gl.getShaderInfoLog(h)}`)
        gl.attachShader(P, h)
      }
      gl.bindAttribLocation(P, 0, 'a'); gl.linkProgram(P)
      if (!gl.getProgramParameter(P, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Programa ${key}: ${gl.getProgramInfoLog(P)}`)
      const u = new Map()
      for (let i = 0; i < (gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS) ?? 0); i++) { const a = gl.getActiveUniform(P, i)!; u.set(a.name.replace('[0]', ''), { l: gl.getUniformLocation(P, a.name)!, t: a.type, n: a.size }) }
      this.progs.set(key, (p = { p: P, u }))
    }
    this.gl.useProgram(p.p); this.cur = p; this.unit = 0
    return this
  }
  set(v: Record<string, U>) {
    const gl = this.gl
    for (const k in v) {
      const u = this.cur.u.get(k), x = v[k] as any
      if (!u) continue
      const arr = typeof x === 'object'
      switch (u.t) {
        case gl.FLOAT: arr ? gl.uniform1fv(u.l, x) : gl.uniform1f(u.l, +x); break
        case gl.FLOAT_VEC2: gl.uniform2fv(u.l, x); break
        case gl.FLOAT_VEC3: gl.uniform3fv(u.l, x); break
        case gl.FLOAT_VEC4: gl.uniform4fv(u.l, x); break
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.l, false, x); break
        default: arr ? gl.uniform1iv(u.l, x) : gl.uniform1i(u.l, +x)
      }
    }
    return this
  }
  tex(name: string, t: Tex | WebGLTexture, target: number = this.gl.TEXTURE_2D) {
    const gl = this.gl, u = this.cur.u.get(name)
    if (!u) return this
    gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(target, 't' in (t as Tex) ? (t as Tex).t : (t as WebGLTexture)); gl.uniform1i(u.l, this.unit++)
    return this
  }
  draw(to: Target | null, blend = false, w?: number, h?: number) {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null)
    gl.viewport(0, 0, w ?? to?.w ?? gl.drawingBufferWidth, h ?? to?.h ?? gl.drawingBufferHeight)
    if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA) } else gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  get(w: number, h: number): Target {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h))
    const i = this.pool.findIndex((t) => t.w === w && t.h === h)
    if (i >= 0) return this.pool.splice(i, 1)[0]
    if (this.pool.length > 14) for (const t of this.pool.splice(0, 7)) { this.gl.deleteTexture(t.t); this.gl.deleteFramebuffer(t.fb) }
    const gl = this.gl, t = gl.createTexture()!, fb = gl.createFramebuffer()!
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t) // unidade 15 reservada: criar textura nunca troca as já ligadas para o desenho
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.float ? gl.RGBA16F : gl.RGBA8, w, h)
    this.params(false)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    return { t, fb, w, h, premul: true }
  }
  clear(t: Target, c: [number, number, number, number] = [0, 0, 0, 0]) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT); return t }
  free(...t: (Tex | undefined)[]) { for (const x of t) if (x && 'fb' in x) this.pool.push(x as Target) }
  private params(mip: boolean) {
    const gl = this.gl, T = gl.TEXTURE_2D
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  /** envia imagem/vídeo/canvas/bytes para uma textura (criada se necessário) */
  upload(src: TexImageSource | Uint8Array, w: number, h: number, old?: Tex, mip = false, premul = true): Tex {
    const gl = this.gl, t = old?.t ?? gl.createTexture()!
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t) // unidade 15 reservada: criar textura nunca troca as já ligadas para o desenho
    const raw = src instanceof Uint8Array
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul && !raw)
    if (raw) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src as Uint8Array<ArrayBuffer>)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource)
    this.params(mip); if (mip) gl.generateMipmap(gl.TEXTURE_2D)
    return { t, w, h, premul: premul && !raw, mip }
  }
  del(t?: Tex) { if (t) this.gl.deleteTexture(t.t) }
}

export type M4 = Float32Array
export const mul = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o }
const M = (...v: number[]) => new Float32Array(v)
export const trans = (x: number, y: number, z = 0) => M(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1)
export const scale = (x: number, y: number) => M(x, 0, 0, 0, 0, y, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
const R = Math.PI / 180
export const rz = (a: number) => { const c = Math.cos(a * R), s = Math.sin(a * R); return M(c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1) }
export const rx = (a: number) => { const c = Math.cos(a * R), s = Math.sin(a * R); return M(1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1) }
export const ry = (a: number) => { const c = Math.cos(a * R), s = Math.sin(a * R); return M(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1) }
export const skew = (x: number, y: number) => M(1, Math.tan(y * R), 0, 0, Math.tan(x * R), 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
/** px centrados (y para baixo) → clip space; o plano z=0 mantém escala 1:1. z positivo se afasta. */
export const persp = (w: number, h: number) => { const f = 1 / (Math.max(w, h) * 1.2); return M(2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, 0, f, 0, 0, 0, 1) }
/** projeta um ponto local para px do quadro (0..w, 0..h) */
export const project = (m: M4, x: number, y: number, w: number, h: number): [number, number] => { const q = m[3] * x + m[7] * y + m[15]; return [(((m[0] * x + m[4] * y + m[12]) / q + 1) / 2) * w, (((m[1] * x + m[5] * y + m[13]) / q + 1) / 2) * h] }
