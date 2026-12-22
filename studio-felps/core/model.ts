/** Modelo do projeto .felps — documentado em docs/FORMATO-PROJETO.md. Tempo da timeline em frames inteiros. */
export const FORMAT = 'felps-project'
export const FORMAT_VERSION = 1

export type TrackKind = 'video' | 'graphic' | 'text' | 'effect' | 'audio'
export type ClipType = 'video' | 'image' | 'audio' | 'text' | 'shape' | 'lottie' | 'model3d' | 'adjustment' | 'camera'
export type MediaKind = 'video' | 'image' | 'audio' | 'font' | 'lottie' | 'model3d' | 'lut'
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'add' | 'softlight' | 'darken' | 'lighten' | 'difference' | 'colordodge'

export interface MediaRef {
  id: string
  name: string
  kind: MediaKind
  duration: number // segundos (0 para imagens)
  width: number
  height: number
  fps: number
  hasAudio: boolean
  hasAlpha?: boolean
  codec?: string
  size?: number
  folder?: string
  tags?: string[]
  /** metadados de licença do asset */
  license?: { source: string; license: string; attribution?: string; url?: string }
}

export interface Keyframe { f: number; v: number; e: string | [number, number, number, number] }

export interface Transform {
  x: number; y: number; z: number
  scale: number; scaleX: number; scaleY: number
  rot: number; rotX: number; rotY: number
  anchorX: number; anchorY: number
  opacity: number; blur: number; skewX: number; skewY: number
  cropL: number; cropR: number; cropT: number; cropB: number
  radius: number
}

export interface EffectInst { id: string; type: string; on: boolean; mix: number; params: Record<string, number>; color?: string }

export interface Mask {
  id: string; type: 'rect' | 'ellipse' | 'polygon'; on: boolean; invert: boolean
  x: number; y: number; w: number; h: number; rot: number; feather: number; opacity: number
  points?: [number, number][]
}

export type CurvePoint = [number, number]
export interface Wheel { x: number; y: number; l: number }
export interface Grade {
  on: boolean; mix: number
  exposure: number; contrast: number; highlights: number; shadows: number; whites: number; blacks: number
  temperature: number; tint: number; saturation: number; vibrance: number; hue: number
  vignette: number; vignetteSoft: number
  curves: { m: CurvePoint[]; r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[] }
  lift: Wheel; gamma: Wheel; gain: Wheel
  lutId?: string; lutMix: number
  /** correção seletiva (HSL) */
  sel: { on: boolean; hue: number; range: number; soft: number; dHue: number; dSat: number; dLum: number }
}

export interface AudioFx {
  hp: number; lp: number // Hz; 0 = desligado
  low: number; lowMid: number; highMid: number; high: number // dB
  comp: number; compThr: number // 0..1 intensidade; dB
  limiter: boolean
  reverb: number; reverbSize: number
  delay: number; delayTime: number; delayFb: number
  channels: 'stereo' | 'mono' | 'left' | 'right' | 'swap'
}

export interface ClipAudio {
  gain: number; pan: number // dB, -1..1
  fadeIn: number; fadeOut: number // frames
  muted: boolean; keepPitch: boolean
  denoise: number // 0..1 — derivado não destrutivo gerado no servidor
  fx: AudioFx
}

export interface TextStyle {
  content: string; font: string; size: number; weight: number; italic: boolean; upper: boolean
  color: string; color2?: string // gradiente
  align: 'left' | 'center' | 'right'
  tracking: number; leading: number; width: number // largura máx. (fração do quadro)
  strokeW: number; strokeColor: string
  shadow: number; shadowColor: string
  boxOn: boolean; boxColor: string; boxPad: number; boxRadius: number; boxOpacity: number
  highlight?: string // cor da palavra ativa (legendas)
  words?: { t: string; s: number; e: number }[] // tempos em frames relativos ao clipe
  counterFrom?: number; counterTo?: number // {n} no texto
}

export type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'polygon' | 'star' | 'line' | 'arrow' | 'path' | 'bar' | 'linechart' | 'pie'
export interface ShapeStyle {
  kind: ShapeKind; w: number; h: number
  fill: string; fill2?: string; noFill: boolean
  strokeW: number; strokeColor: string
  radius: number; sides: number; inner: number
  trimStart: number; trimEnd: number
  path?: string; viewBox?: number
  data?: { label: string; value: number }[]
  progress: number
}

export interface AnimPreset { preset: string; dur: number; intensity: number; dir: 'up' | 'down' | 'left' | 'right'; unit: 'all' | 'char' | 'word' | 'line'; stagger: number; ease: string }
export interface Transition { type: string; dur: number; intensity: number; dir: 'up' | 'down' | 'left' | 'right' }

export interface Clip {
  id: string; trackId: string; type: ClipType; name: string
  start: number; dur: number
  mediaId?: string; in: number; speed: number // in = segundos na mídia
  enabled: boolean
  fit: 'contain' | 'cover' | 'none'
  t: Transform; anim: Record<string, Keyframe[]>
  motionBlur: number
  blend: BlendMode
  fx: EffectInst[]; masks: Mask[]
  grade?: Grade
  audio: ClipAudio
  text?: TextStyle; shape?: ShapeStyle
  animIn?: AnimPreset; animOut?: AnimPreset; animLoop?: { preset: string; intensity: number; speed: number }
  transIn?: Transition
  groupId?: string
  tag?: string // origem semântica: 'legenda', 'trilha', 'sfx', 'logo', 'titulo'
}

export interface Track { id: string; kind: TrackKind; name: string; locked: boolean; hidden: boolean; muted: boolean; solo: boolean; gain: number; pan: number; fx: AudioFx; height: number }
export interface Marker { id: string; f: number; label: string; color: string }
export interface Settings { width: number; height: number; fps: number; background: string }
export interface Preset { id: string; name: string; fx: EffectInst[]; grade?: Grade }

export interface Project {
  format: typeof FORMAT; version: number
  id: string; name: string; createdAt: string; updatedAt: string
  settings: Settings
  media: MediaRef[]; folders: string[]
  tracks: Track[] // índice 0 = topo da composição
  clips: Clip[]
  markers: Marker[]
  master: { gain: number; limiter: boolean; target?: number } // target: LUFS sugerido na exportação
  presets: Preset[]
}

let seq = 0
export const uid = (p = 'c') => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export const defTransform = (): Transform => ({ x: 0, y: 0, z: 0, scale: 1, scaleX: 1, scaleY: 1, rot: 0, rotX: 0, rotY: 0, anchorX: 0, anchorY: 0, opacity: 1, blur: 0, skewX: 0, skewY: 0, cropL: 0, cropR: 0, cropT: 0, cropB: 0, radius: 0 })
export const defAudioFx = (): AudioFx => ({ hp: 0, lp: 0, low: 0, lowMid: 0, highMid: 0, high: 0, comp: 0, compThr: -24, limiter: false, reverb: 0, reverbSize: 0.4, delay: 0, delayTime: 0.3, delayFb: 0.35, channels: 'stereo' })
export const defClipAudio = (): ClipAudio => ({ gain: 0, pan: 0, fadeIn: 0, fadeOut: 0, muted: false, keepPitch: true, denoise: 0, fx: defAudioFx() })
export const defGrade = (): Grade => ({
  on: true, mix: 1, exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temperature: 0, tint: 0, saturation: 0, vibrance: 0, hue: 0, vignette: 0, vignetteSoft: 0.5,
  curves: { m: [[0, 0], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] },
  lift: { x: 0, y: 0, l: 0 }, gamma: { x: 0, y: 0, l: 0 }, gain: { x: 0, y: 0, l: 0 }, lutMix: 1,
  sel: { on: false, hue: 120, range: 30, soft: 20, dHue: 0, dSat: 0, dLum: 0 },
})
export const defText = (content = 'Texto'): TextStyle => ({ content, font: 'Montserrat Variable', size: 96, weight: 800, italic: false, upper: false, color: '#ffffff', align: 'center', tracking: 0, leading: 1.1, width: 0.86, strokeW: 0, strokeColor: '#000000', shadow: 0, shadowColor: '#000000', boxOn: false, boxColor: '#000000', boxPad: 24, boxRadius: 12, boxOpacity: 0.7 })
export const defShape = (kind: ShapeKind = 'rect'): ShapeStyle => ({ kind, w: 400, h: kind === 'line' || kind === 'arrow' ? 40 : 400, fill: '#ff7a45', noFill: kind === 'line' || kind === 'linechart', strokeW: kind === 'line' || kind === 'arrow' || kind === 'linechart' ? 10 : 0, strokeColor: '#ffffff', radius: 0, sides: kind === 'star' ? 5 : 6, inner: 0.45, trimStart: 0, trimEnd: 1, progress: 1 })
export const defMask = (type: Mask['type'] = 'ellipse'): Mask => ({ id: uid('m'), type, on: true, invert: false, x: 0.5, y: 0.5, w: 0.6, h: 0.6, rot: 0, feather: 0.05, opacity: 1, ...(type === 'polygon' ? { points: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]] as [number, number][] } : {}) })
export const defAnim = (preset = 'fade'): AnimPreset => ({ preset, dur: 15, intensity: 1, dir: 'up', unit: 'all', stagger: 0.5, ease: 'saida' })

export const newTrack = (kind: TrackKind, name: string): Track => ({ id: uid('t'), kind, name, locked: false, hidden: false, muted: false, solo: false, gain: 0, pan: 0, fx: defAudioFx(), height: kind === 'video' ? 64 : kind === 'audio' ? 52 : 40 })

export function newClip(type: ClipType, over: Partial<Clip> = {}): Clip {
  return {
    id: uid('c'), trackId: '', type, name: type, start: 0, dur: 90, in: 0, speed: 1, enabled: true,
    fit: 'contain', t: defTransform(), anim: {}, motionBlur: 0, blend: 'normal', fx: [], masks: [], audio: defClipAudio(),
    ...(type === 'text' ? { text: defText() } : {}), ...(type === 'shape' ? { shape: defShape() } : {}), ...over,
  }
}

export function newProject(name = 'Projeto sem título', s: Partial<Settings> = {}): Project {
  const now = new Date().toISOString()
  return {
    format: FORMAT, version: FORMAT_VERSION, id: uid('p'), name, createdAt: now, updatedAt: now,
    settings: { width: 1920, height: 1080, fps: 30, background: '#000000', ...s },
    media: [], folders: [],
    tracks: [newTrack('text', 'Texto 1'), newTrack('graphic', 'Gráficos 1'), newTrack('video', 'Vídeo 2'), newTrack('video', 'Vídeo 1'), newTrack('audio', 'Áudio 1'), newTrack('audio', 'Trilha')],
    clips: [], markers: [], master: { gain: 0, limiter: true }, presets: [],
  }
}

export const isAudioTrack = (t: Track) => t.kind === 'audio'
export const clipEnd = (c: Clip) => c.start + c.dur
export const projectDuration = (p: Project) => p.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0)
export const getMedia = (p: Project, id?: string) => (id ? p.media.find((m) => m.id === id) : undefined)
export const hasTimedMedia = (c: Clip) => c.type === 'video' || c.type === 'audio'
export const canMakeSound = (c: Clip, m?: MediaRef) => c.type === 'audio' || (c.type === 'video' && !!m?.hasAudio)
/** instante (s) na mídia para um frame absoluto da timeline */
export const sourceTime = (c: Clip, f: number, fps: number) => c.in + ((f - c.start) / fps) * c.speed

export const ASPECTS: Record<string, [number, number]> = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '21:9': [21, 9] }
export const RES = [720, 1080, 1440, 2160]
export const FPS = [24, 25, 30, 50, 60]
/** dimensões pares; `res` é o lado menor (em 21:9, a altura) */
export function dims(aspect: string, res: number): [number, number] {
  const [a, b] = ASPECTS[aspect] ?? ASPECTS['16:9']
  const even = (n: number) => Math.round(n / 2) * 2
  return a >= b ? [even((res * a) / b), even(res)] : [even(res), even((res * b) / a)]
}
export const aspectOf = (s: Settings) => Object.keys(ASPECTS).find((k) => Math.abs(ASPECTS[k][0] / ASPECTS[k][1] - s.width / s.height) < 0.01) ?? 'livre'

export function timecode(f: number, fps: number) {
  const r = Math.round(fps), n = Math.max(0, Math.round(f)), s = Math.floor(n / r), z = (v: number) => String(v).padStart(2, '0')
  return `${z(Math.floor(s / 3600))}:${z(Math.floor(s / 60) % 60)}:${z(s % 60)}:${z(n % r)}`
}

/** Valida e migra um projeto vindo do disco. Lança erro descritivo quando o arquivo é inválido. */
export function loadProject(raw: unknown): Project {
  const p = raw as Project
  if (!p || typeof p !== 'object' || p.format !== FORMAT) throw new Error('Arquivo não é um projeto do Estúdio Felps (.felps).')
  if (p.version > FORMAT_VERSION) throw new Error(`Projeto criado em versão mais nova do formato (v${p.version}).`)
  for (const k of ['tracks', 'clips', 'media'] as const) if (!Array.isArray(p[k])) throw new Error(`Projeto corrompido: campo "${k}" ausente.`)
  const base = newProject(p.name, p.settings)
  const ids = new Set(p.tracks.map((t) => t.id))
  return {
    ...base, ...p, settings: { ...base.settings, ...p.settings },
    tracks: p.tracks.map((t) => ({ ...newTrack(t.kind, t.name), ...t, fx: { ...defAudioFx(), ...t.fx } })),
    clips: p.clips.filter((c) => ids.has(c.trackId)).map((c) => ({
      ...newClip(c.type), ...c, start: Math.max(0, Math.round(c.start)), dur: Math.max(1, Math.round(c.dur)), t: { ...defTransform(), ...c.t },
      audio: { ...defClipAudio(), ...c.audio, fx: { ...defAudioFx(), ...c.audio?.fx } },
      ...(c.grade ? { grade: { ...defGrade(), ...c.grade, curves: { ...defGrade().curves, ...c.grade.curves }, sel: { ...defGrade().sel, ...c.grade.sel } } } : {}),
    })),
  }
}
