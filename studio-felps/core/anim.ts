/** Avaliação de keyframes, easing e animações predefinidas. Puro e determinístico: monitor e render usam o mesmo código. */
import { clamp, lerp, type AnimPreset, type Clip, type Keyframe, type Transform } from './model.ts'

export const EASES: Record<string, { name: string; b?: [number, number, number, number] }> = {
  linear: { name: 'Linear', b: [0, 0, 1, 1] },
  segurar: { name: 'Segurar (hold)' },
  entrada: { name: 'Aceleração (ease in)', b: [0.55, 0, 1, 0.45] },
  saida: { name: 'Desaceleração (ease out)', b: [0.16, 1, 0.3, 1] },
  suave: { name: 'Suave (ease in-out)', b: [0.65, 0, 0.35, 1] },
  expo: { name: 'Expo in-out', b: [0.87, 0, 0.13, 1] },
  recuo: { name: 'Overshoot', b: [0.34, 1.56, 0.64, 1] },
  quique: { name: 'Quique (bounce)' },
  elastico: { name: 'Elástico' },
}

function bezier(x1: number, y1: number, x2: number, y2: number, x: number) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  let lo = 0, hi = 1, t = x
  for (let i = 0; i < 24; i++) {
    const u = 1 - t, bx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t
    if (Math.abs(bx - x) < 1e-5) break
    if (bx < x) lo = t; else hi = t
    t = (lo + hi) / 2
  }
  const u = 1 - t
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t
}

export function ease(e: Keyframe['e'], x: number): number {
  if (Array.isArray(e)) return bezier(...e, x)
  if (x <= 0) return 0
  if (x >= 1) return 1
  switch (e) {
    case 'linear': return x
    case 'segurar': return 0
    case 'quique': {
      const n = 7.5625, d = 2.75
      if (x < 1 / d) return n * x * x
      if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75
      if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375
      return n * (x -= 2.625 / d) * x + 0.984375
    }
    case 'elastico': return Math.pow(2, -10 * x) * Math.sin(((x * 10 - 0.75) * 2 * Math.PI) / 3) + 1
    default: return bezier(...(EASES[e]?.b ?? EASES.suave.b!), x)
  }
}

export function sample(kfs: Keyframe[], f: number): number {
  if (f <= kfs[0].f) return kfs[0].v
  const last = kfs[kfs.length - 1]
  if (f >= last.f) return last.v
  let i = 0
  while (kfs[i + 1].f <= f) i++
  const a = kfs[i], b = kfs[i + 1]
  return lerp(a.v, b.v, ease(a.e, (f - a.f) / (b.f - a.f)))
}

/** Acesso por caminho: "t.x", "grade.exposure", "fx.<id>.amount", "fx.<id>.mix", "mask.<id>.x", "audio.gain", "text.size", "shape.w" */
function locate(c: Clip, path: string): [any, string] | undefined {
  const s = path.split('.')
  if (s[0] === 'fx') {
    const e = c.fx.find((x) => x.id === s[1])
    return e && (s[2] === 'mix' ? [e, 'mix'] : [e.params, s[2]])
  }
  if (s[0] === 'mask') {
    const m = c.masks.find((x) => x.id === s[1])
    return m && [m, s[2]]
  }
  let o: any = c
  for (let i = 0; i < s.length - 1; i++) { o = o[s[i]]; if (o == null) return undefined }
  return [o, s[s.length - 1]]
}
export function getStatic(c: Clip, path: string): number {
  const l = locate(c, path)
  return l ? (l[0][l[1]] as number) : 0
}
export function setStatic(c: Clip, path: string, v: unknown) {
  const l = locate(c, path)
  if (l) l[0][l[1]] = v
}
/** valor no frame local (relativo ao início do clipe) */
export function value(c: Clip, path: string, lf: number): number {
  const k = c.anim[path]
  return k?.length ? sample(k, lf) : getStatic(c, path)
}

const TKEYS = ['x', 'y', 'z', 'scale', 'scaleX', 'scaleY', 'rot', 'rotX', 'rotY', 'anchorX', 'anchorY', 'opacity', 'blur', 'skewX', 'skewY', 'cropL', 'cropR', 'cropT', 'cropB', 'radius'] as const

export interface AnimState { x: number; y: number; scale: number; scaleX: number; rot: number; rotX: number; rotY: number; opacity: number; blur: number; reveal: number; tracking: number }
const NEUTRAL: AnimState = { x: 0, y: 0, scale: 1, scaleX: 1, rot: 0, rotX: 0, rotY: 0, opacity: 1, blur: 0, reveal: 1, tracking: 0 }

export interface AnimPresetDef { id: string; name: string; textOnly?: boolean; ease?: string; unit?: AnimPreset['unit']; dur?: number; fn: (p: number, raw: number, k: number, d: [number, number], size: number) => Partial<AnimState> }
const o = (raw: number, n = 2) => clamp(raw * n, 0, 1)
/** p = progresso com easing (0 = escondido, 1 = em repouso); d = vetor de direção de onde o elemento vem */
export const ANIM_PRESETS: AnimPresetDef[] = [
  { id: 'fade', name: 'Fade', ease: 'linear', fn: (p) => ({ opacity: p }) },
  { id: 'slide', name: 'Slide', fn: (p, r, k, d, s) => ({ x: d[0] * (1 - p) * s * 0.35 * k, y: d[1] * (1 - p) * s * 0.35 * k, opacity: o(r, 3) }) },
  { id: 'zoom', name: 'Zoom', fn: (p, r, k) => ({ scale: 1 - (1 - p) * 0.6 * k, opacity: o(r, 3) }) },
  { id: 'bounce', name: 'Bounce', ease: 'quique', dur: 24, fn: (p, r, k, d, s) => ({ x: d[0] * (1 - p) * s * 0.4 * k, y: -Math.abs(d[1]) * (1 - p) * s * 0.4 * k, opacity: o(r, 6) }) },
  { id: 'elastic', name: 'Elastic', ease: 'elastico', dur: 30, fn: (p, r, k) => ({ scale: Math.max(0, 1 - (1 - p) * k), opacity: o(r, 8) }) },
  { id: 'smooth', name: 'Smooth reveal', dur: 24, fn: (p, r, k, d, s) => ({ x: d[0] * (1 - p) * s * 0.06 * k, y: d[1] * (1 - p) * s * 0.06 * k, blur: (1 - p) * 18 * k, opacity: o(r, 1.6) }) },
  { id: 'typewriter', name: 'Typewriter', textOnly: true, ease: 'linear', unit: 'char', dur: 40, fn: (_p, r) => ({ opacity: r > 0 ? 1 : 0 }) },
  { id: 'kinetic', name: 'Kinetic typography', textOnly: true, ease: 'recuo', unit: 'word', dur: 30, fn: (p, r, k, d, s) => ({ y: d[1] * (1 - p) * s * 0.12 * k, x: d[0] * (1 - p) * s * 0.12 * k, rot: (1 - p) * -14 * k, scale: 1 - (1 - p) * 0.5 * k, opacity: o(r, 4) }) },
  { id: 'tracking', name: 'Tracking animation', textOnly: true, dur: 36, fn: (p, r, k) => ({ tracking: (1 - p) * 0.6 * k, opacity: o(r, 1.5), blur: (1 - p) * 5 * k }) },
  { id: 'scale', name: 'Scale transition', ease: 'expo', fn: (p, r, k) => ({ scale: 1 + (1 - p) * 1.6 * k, opacity: o(r, 2), blur: (1 - p) * 8 * k }) },
  { id: 'rotation', name: 'Rotation reveal', dur: 22, fn: (p, r, k, d) => ({ rot: (1 - p) * 90 * k * (d[0] || 1), scale: 0.4 + 0.6 * p, opacity: o(r, 2.5) }) },
  { id: 'flip', name: 'Flip 3D', dur: 24, fn: (p, r, k, d) => ({ rotY: d[0] * (1 - p) * 100 * k, rotX: d[1] * (1 - p) * -100 * k, opacity: o(r, 3) }) },
  { id: 'cinematic', name: 'Cinematic title', dur: 48, ease: 'saida', fn: (p, r, k) => ({ scale: 1 + (1 - p) * 0.14 * k, tracking: (1 - p) * 0.22 * k, blur: (1 - p) * 14 * k, opacity: o(r, 1.3) }) },
  { id: 'logo', name: 'Logo reveal', dur: 36, ease: 'saida', fn: (p, r, k) => ({ reveal: ease('suave', clamp(r * 1.4, 0, 1)), scale: 1 + (1 - p) * 0.25 * k, blur: (1 - p) * 10 * k, opacity: o(r, 4) }) },
  { id: 'wipe', name: 'Revelação por máscara', ease: 'expo', dur: 20, fn: (p) => ({ reveal: p }) },
]
export const animPreset = (id: string) => ANIM_PRESETS.find((a) => a.id === id) ?? ANIM_PRESETS[0]

export const LOOPS: { id: string; name: string; fn: (t: number, k: number) => Partial<AnimState> }[] = [
  { id: 'pulse', name: 'Pulsar', fn: (t, k) => ({ scale: 1 + Math.sin(t * Math.PI * 2) * 0.05 * k }) },
  { id: 'float', name: 'Flutuar', fn: (t, k) => ({ y: Math.sin(t * Math.PI) * 18 * k, rot: Math.sin(t * Math.PI * 0.7) * 1.2 * k }) },
  { id: 'wiggle', name: 'Wiggle', fn: (t, k) => ({ x: (Math.sin(t * 7.3) + Math.sin(t * 13.1)) * 7 * k, y: (Math.sin(t * 9.7 + 2) + Math.sin(t * 11.9)) * 7 * k, rot: Math.sin(t * 8.3) * 1.4 * k }) },
  { id: 'spin', name: 'Girar', fn: (t, k) => ({ rot: t * 90 * k }) },
  { id: 'drift', name: 'Zoom lento (Ken Burns)', fn: (t, k) => ({ scale: 1 + t * 0.025 * k }) },
  { id: 'blink', name: 'Piscar', fn: (t) => ({ opacity: t % 1 < 0.5 ? 1 : 0 }) },
]

const DIR: Record<string, [number, number]> = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }
function merge(a: AnimState, b: Partial<AnimState>): AnimState {
  return { x: a.x + (b.x ?? 0), y: a.y + (b.y ?? 0), scale: a.scale * (b.scale ?? 1), scaleX: a.scaleX * (b.scaleX ?? 1), rot: a.rot + (b.rot ?? 0), rotX: a.rotX + (b.rotX ?? 0), rotY: a.rotY + (b.rotY ?? 0), opacity: a.opacity * (b.opacity ?? 1), blur: a.blur + (b.blur ?? 0), reveal: Math.min(a.reveal, b.reveal ?? 1), tracking: a.tracking + (b.tracking ?? 0) }
}
function apply(a: AnimPreset, raw: number, size: number) {
  const d = animPreset(a.preset)
  return d.fn(ease(a.ease || d.ease || 'saida', raw), raw, a.intensity, DIR[a.dir] ?? DIR.up, size)
}
/** progresso de um elemento i de n, com escalonamento */
const stag = (raw: number, i: number, n: number, s: number) => {
  if (n <= 1) return clamp(raw, 0, 1)
  const span = 1 - s * 0.85, off = ((1 - span) * i) / (n - 1)
  return clamp((raw - off) / span, 0, 1)
}

export const isPerUnit = (c: Clip, a?: AnimPreset) => !!a && c.type === 'text' && a.unit !== 'all'

/** Estado das animações predefinidas para o clipe inteiro (as por letra/palavra são resolvidas em unitState). */
export function clipState(c: Clip, lf: number, size: number, fps: number): AnimState {
  let s = NEUTRAL
  if (c.animIn && !isPerUnit(c, c.animIn) && lf < c.animIn.dur) s = merge(s, apply(c.animIn, clamp(lf / c.animIn.dur, 0, 1), size))
  if (c.animOut && !isPerUnit(c, c.animOut) && lf > c.dur - c.animOut.dur) s = merge(s, apply(c.animOut, clamp((c.dur - lf) / c.animOut.dur, 0, 1), size))
  if (c.animLoop) { const l = LOOPS.find((x) => x.id === c.animLoop!.preset); if (l) s = merge(s, l.fn((lf / fps) * c.animLoop.speed, c.animLoop.intensity)) }
  return s
}
export function unitState(c: Clip, lf: number, i: number, n: number, size: number, unit: 'char' | 'word' | 'line'): AnimState {
  let s = NEUTRAL
  if (c.animIn?.unit === unit && lf < c.animIn.dur) s = merge(s, apply(c.animIn, stag(lf / c.animIn.dur, i, n, animPreset(c.animIn.preset).id === 'typewriter' ? 1.17 : c.animIn.stagger), size))
  if (c.animOut?.unit === unit && lf > c.dur - c.animOut.dur) s = merge(s, apply(c.animOut, stag((c.dur - lf) / c.animOut.dur, i, n, c.animOut.stagger), size))
  return s
}

/** Transform final (keyframes + animações predefinidas) */
export function transformAt(c: Clip, lf: number, size: number, fps: number): { t: Transform; s: AnimState } {
  const t = {} as Transform
  for (const k of TKEYS) t[k] = value(c, 't.' + k, lf)
  const s = clipState(c, lf, size, fps)
  t.x += s.x; t.y += s.y; t.scale *= s.scale; t.scaleX *= s.scaleX; t.rot += s.rot; t.rotX += s.rotX; t.rotY += s.rotY
  t.opacity = clamp(t.opacity * s.opacity, 0, 1); t.blur += s.blur
  return { t, s }
}

export const SHORT: Record<string, string> = { x: 'Posição X', y: 'Posição Y', z: 'Profundidade (Z)', scale: 'Escala', scaleX: 'Escala X', scaleY: 'Escala Y', rot: 'Rotação', rotX: 'Rotação X (3D)', rotY: 'Rotação Y (3D)', anchorX: 'Âncora X', anchorY: 'Âncora Y', opacity: 'Opacidade', blur: 'Desfoque', skewX: 'Inclinação X', skewY: 'Inclinação Y', cropL: 'Recorte esq.', cropR: 'Recorte dir.', cropT: 'Recorte topo', cropB: 'Recorte base', radius: 'Cantos' }
