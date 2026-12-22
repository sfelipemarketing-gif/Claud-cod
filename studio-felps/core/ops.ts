/** Operações de edição. Todas mutam um rascunho (immer) — usadas igualmente pela UI manual, pelo Diretor IA e pela CLI. */
import { clamp, clipEnd, getMedia, isAudioTrack, newClip, newTrack, uid, type Clip, type ClipType, type Keyframe, type MediaRef, type Project, type Settings, type Track, type TrackKind, type Transition } from './model.ts'
import { getStatic, sample } from './anim.ts'

const find = (p: Project, id: string) => p.clips.find((c) => c.id === id)
export const track = (p: Project, id: string) => p.tracks.find((t) => t.id === id)
export const onTrack = (p: Project, id: string) => p.clips.filter((c) => c.trackId === id).sort((a, b) => a.start - b.start)
const locked = (p: Project, c: Clip) => !!track(p, c.trackId)?.locked
export const compatible = (c: Pick<Clip, 'type'>, t: Track) => (c.type === 'audio') === isAudioTrack(t)

export function addTrack(p: Project, kind: TrackKind, name?: string): Track {
  const label: Record<TrackKind, string> = { video: 'Vídeo', graphic: 'Gráficos', text: 'Texto', effect: 'Efeitos', audio: 'Áudio' }
  const n = p.tracks.filter((t) => t.kind === kind).length + 1
  const t = newTrack(kind, name ?? `${label[kind]} ${n}`)
  if (kind === 'audio') p.tracks.push(t)
  else {
    // mantém a ordem lógica: efeitos > texto > gráficos > vídeo > áudio
    const order: TrackKind[] = ['effect', 'text', 'graphic', 'video', 'audio']
    const i = p.tracks.findIndex((x) => order.indexOf(x.kind) >= order.indexOf(kind))
    p.tracks.splice(i < 0 ? p.tracks.length : i, 0, t)
  }
  return p.tracks.find((x) => x.id === t.id)!
}
export function removeTrack(p: Project, id: string) {
  p.tracks = p.tracks.filter((t) => t.id !== id)
  p.clips = p.clips.filter((c) => c.trackId !== id)
}
export function moveTrack(p: Project, id: string, dir: -1 | 1) {
  const i = p.tracks.findIndex((t) => t.id === id), j = i + dir
  if (i < 0 || j < 0 || j >= p.tracks.length || isAudioTrack(p.tracks[i]) !== isAudioTrack(p.tracks[j])) return
  ;[p.tracks[i], p.tracks[j]] = [p.tracks[j], p.tracks[i]]
}

const free = (p: Project, tid: string, s: number, e: number) => !p.clips.some((c) => c.trackId === tid && c.start < e && clipEnd(c) > s)
/** Primeira trilha destravada do tipo com espaço livre; cria uma nova se não houver. */
export function freeTrack(p: Project, kind: TrackKind, start: number, dur: number): Track {
  const c = p.tracks.filter((t) => t.kind === kind && !t.locked)
  if (kind !== 'audio') c.reverse()
  return c.find((t) => free(p, t.id, start, start + dur)) ?? addTrack(p, kind)
}

/** Edição por sobreposição (overwrite): recorta o que estiver embaixo dos clipes em `ids`. */
export function overwrite(p: Project, ids: string[]) {
  const set = new Set(ids)
  for (const m of ids.map((i) => find(p, i)).filter(Boolean) as Clip[]) {
    for (const c of [...p.clips]) {
      if (set.has(c.id) || c.trackId !== m.trackId || c.start >= clipEnd(m) || clipEnd(c) <= m.start) continue
      if (c.start >= m.start && clipEnd(c) <= clipEnd(m)) p.clips = p.clips.filter((x) => x.id !== c.id)
      else if (c.start < m.start && clipEnd(c) > clipEnd(m)) {
        const r = splitAt(p, c.id, m.start)
        if (r) trim(p, r.id, 'l', clipEnd(m) - r.start)
      } else if (c.start < m.start) trim(p, c.id, 'r', m.start - clipEnd(c))
      else trim(p, c.id, 'l', clipEnd(m) - c.start)
    }
  }
}

export function insertClip(p: Project, c: Clip, mode: 'overwrite' | 'insert' = 'overwrite') {
  if (mode === 'insert') {
    const hit = p.clips.find((x) => x.trackId === c.trackId && x.start < c.start && clipEnd(x) > c.start)
    if (hit) splitAt(p, hit.id, c.start)
    for (const x of p.clips) if (x.trackId === c.trackId && x.start >= c.start) x.start += c.dur
  }
  p.clips.push(c)
  if (mode === 'overwrite') overwrite(p, [c.id])
  return find(p, c.id)!
}

export const kindFor = (t: ClipType): TrackKind => (t === 'audio' ? 'audio' : t === 'text' ? 'text' : t === 'adjustment' || t === 'camera' ? 'effect' : t === 'video' || t === 'image' ? 'video' : 'graphic')

export function clipFromMedia(p: Project, m: MediaRef, start: number, over: Partial<Clip> = {}): Clip {
  const timed = m.kind === 'video' || m.kind === 'audio' || m.kind === 'lottie'
  const type: ClipType = m.kind === 'lottie' ? 'lottie' : m.kind === 'model3d' ? 'model3d' : (m.kind as ClipType)
  const dur = timed && m.duration ? Math.max(1, Math.floor(m.duration * p.settings.fps + 1e-6)) : Math.round(p.settings.fps * 5)
  return newClip(type, { name: m.name, mediaId: m.id, start: Math.max(0, Math.round(start)), dur, ...over })
}
export function placeMedia(p: Project, mediaId: string, start: number, trackId?: string, over: Partial<Clip> = {}): Clip | undefined {
  const m = getMedia(p, mediaId)
  if (!m || m.kind === 'font' || m.kind === 'lut') return
  const c = clipFromMedia(p, m, start, over)
  const t = trackId ? track(p, trackId) : undefined
  c.trackId = t && compatible(c, t) && !t.locked ? t.id : freeTrack(p, kindFor(c.type), c.start, c.dur).id
  return insertClip(p, c)
}
/** posiciona um clipe gerado (texto, forma, ajuste…) na trilha livre adequada */
export function placeClip(p: Project, c: Clip, trackId?: string): Clip {
  const t = trackId ? track(p, trackId) : undefined
  c.trackId = t && compatible(c, t) && !t.locked ? t.id : freeTrack(p, kindFor(c.type), c.start, c.dur).id
  return insertClip(p, c)
}

export const related = (p: Project, ids: string[]) => {
  const g = new Set(p.clips.filter((c) => ids.includes(c.id) && c.groupId).map((c) => c.groupId))
  return p.clips.filter((c) => ids.includes(c.id) || (c.groupId && g.has(c.groupId))).map((c) => c.id)
}

export function removeClips(p: Project, ids: string[], ripple = false) {
  const gone = p.clips.filter((c) => ids.includes(c.id) && !locked(p, c))
  const set = new Set(gone.map((c) => c.id))
  p.clips = p.clips.filter((c) => !set.has(c.id))
  if (ripple) for (const g of gone.sort((a, b) => b.start - a.start)) for (const c of p.clips) if (c.trackId === g.trackId && c.start >= clipEnd(g)) c.start -= g.dur
}
export function closeGaps(p: Project, trackId: string) {
  let at = 0
  for (const c of onTrack(p, trackId)) { c.start = at; at += c.dur }
}

const shiftKf = (c: Clip, d: number) => { for (const k in c.anim) for (const x of c.anim[k]) x.f += d }

export function splitAt(p: Project, id: string, f: number): Clip | undefined {
  const c = find(p, id)
  f = Math.round(f)
  if (!c || locked(p, c) || f <= c.start || f >= clipEnd(c)) return
  const cut = f - c.start
  const r: Clip = structuredClone(JSON.parse(JSON.stringify(c)))
  r.id = uid('c'); r.start = f; r.dur = c.dur - cut; r.in = c.in + (cut / p.settings.fps) * c.speed
  r.transIn = undefined; r.animIn = undefined; r.audio.fadeIn = 0
  // efeitos/máscaras recebem ids novos preservando as curvas associadas
  const map: Record<string, string> = {}
  for (const e of [...r.fx, ...r.masks]) { const n = uid('e'); map[e.id] = n; e.id = n }
  r.anim = Object.fromEntries(Object.entries(r.anim).map(([k, v]) => { const s = k.split('.'); if (map[s[1]]) s[1] = map[s[1]]; return [s.join('.'), v] }))
  shiftKf(r, -cut)
  if (r.text?.words) r.text.words = r.text.words.filter((w) => w.e > cut).map((w) => ({ ...w, s: Math.max(0, w.s - cut), e: w.e - cut }))
  if (c.text?.words) c.text.words = c.text.words.filter((w) => w.s < cut)
  c.dur = cut; c.animOut = undefined; c.audio.fadeOut = 0
  if (c.text && r.text && c.text.words?.length && r.text.words?.length) { c.text.content = c.text.words.map((w) => w.t).join(' '); r.text.content = r.text.words.map((w) => w.t).join(' ') }
  p.clips.push(r)
  return find(p, r.id)
}
export function splitAll(p: Project, f: number, ids?: string[]) {
  return p.clips.filter((c) => (!ids?.length || ids.includes(c.id)) && c.start < f && clipEnd(c) > f).map((c) => splitAt(p, c.id, f)?.id).filter(Boolean) as string[]
}

/** limites de trim impostos pela mídia, em frames (à esquerda: quanto pode crescer; à direita: duração máxima) */
export function handles(p: Project, c: Clip) {
  const m = getMedia(p, c.mediaId)
  if (!m || (c.type !== 'video' && c.type !== 'audio')) return { left: Infinity, maxDur: Infinity }
  const fps = p.settings.fps
  return { left: Math.floor((c.in / c.speed) * fps + 1e-6), maxDur: Math.max(1, Math.floor(((m.duration - c.in) / c.speed) * fps + 1e-6)) }
}
export function trim(p: Project, id: string, edge: 'l' | 'r', d: number, ripple = false) {
  const c = find(p, id)
  if (!c || locked(p, c)) return
  d = Math.round(d)
  const h = handles(p, c)
  if (edge === 'l') {
    d = clamp(d, -Math.min(h.left, ripple ? Infinity : c.start), c.dur - 1)
    c.in = Math.max(0, c.in + (d / p.settings.fps) * (h.left === Infinity ? 0 : c.speed)); c.dur -= d
    shiftKf(c, -d)
    if (c.text?.words) for (const w of c.text.words) { w.s -= d; w.e -= d }
    if (ripple) { for (const x of p.clips) if (x.trackId === c.trackId && x.id !== c.id && x.start > c.start) x.start -= d } else c.start += d
  } else {
    d = clamp(d, 1 - c.dur, h.maxDur - c.dur)
    const e = clipEnd(c)
    c.dur += d
    if (ripple) for (const x of p.clips) if (x.trackId === c.trackId && x.id !== c.id && x.start >= e) x.start += d
  }
}
export function slip(p: Project, id: string, d: number) {
  const c = find(p, id), m = c && getMedia(p, c.mediaId)
  if (!c || !m || locked(p, c)) return
  const need = (c.dur / p.settings.fps) * c.speed
  c.in = clamp(c.in + (d / p.settings.fps) * c.speed, 0, Math.max(0, m.duration - need))
}
export function moveClips(p: Project, ids: string[], df: number, dt = 0) {
  const cs = p.clips.filter((c) => ids.includes(c.id) && !locked(p, c))
  if (!cs.length) return
  df = Math.max(Math.round(df), -Math.min(...cs.map((c) => c.start)))
  if (dt) {
    const dest = cs.map((c) => p.tracks[p.tracks.findIndex((t) => t.id === c.trackId) + dt])
    if (dest.every((t, i) => t && !t.locked && compatible(cs[i], t))) cs.forEach((c, i) => (c.trackId = dest[i].id))
  }
  for (const c of cs) c.start += df
  overwrite(p, cs.map((c) => c.id))
}
export function duplicate(p: Project, ids: string[]): string[] {
  const cs = p.clips.filter((c) => ids.includes(c.id))
  if (!cs.length) return []
  const s = Math.min(...cs.map((c) => c.start)), e = Math.max(...cs.map(clipEnd)), g: Record<string, string> = {}
  return cs.map((c) => {
    const n: Clip = JSON.parse(JSON.stringify(c))
    n.id = uid('c'); n.start += e - s
    if (n.groupId) n.groupId = g[n.groupId] ??= uid('g')
    const tr = track(p, n.trackId)!
    if (!free(p, n.trackId, n.start, clipEnd(n)) || tr.locked) n.trackId = freeTrack(p, tr.kind, n.start, n.dur).id
    p.clips.push(n)
    return n.id
  })
}
export const pasteClips = (p: Project, clips: Clip[], at: number): string[] => {
  const s = Math.min(...clips.map((c) => c.start))
  return clips.map((c) => {
    const n: Clip = JSON.parse(JSON.stringify(c)); n.id = uid('c'); n.start = at + c.start - s; n.groupId = undefined
    return placeClip(p, n, track(p, n.trackId) && free(p, n.trackId, n.start, clipEnd(n)) ? n.trackId : undefined).id
  })
}
export function group(p: Project, ids: string[]) { const g = uid('g'); for (const c of p.clips) if (ids.includes(c.id)) c.groupId = g }
export function ungroup(p: Project, ids: string[]) { const r = related(p, ids); for (const c of p.clips) if (r.includes(c.id)) c.groupId = undefined }

export function setSpeed(p: Project, id: string, speed: number, ripple = true) {
  const c = find(p, id)
  if (!c || locked(p, c) || !(c.type === 'video' || c.type === 'audio')) return
  speed = clamp(speed, 0.1, 16)
  const old = c.dur, e = clipEnd(c), k = c.speed / speed
  c.speed = speed; c.dur = Math.max(1, Math.min(Math.round(old * k), handles(p, c).maxDur))
  for (const a in c.anim) for (const x of c.anim[a]) x.f = Math.round(x.f * k)
  if (ripple) { for (const x of p.clips) if (x.trackId === c.trackId && x.id !== c.id && x.start >= e) x.start += c.dur - old } else overwrite(p, [c.id])
}
/** separa o áudio de um vídeo em um clipe próprio, agrupado ao original */
export function detachAudio(p: Project, id: string): Clip | undefined {
  const c = find(p, id), m = c && getMedia(p, c.mediaId)
  if (!c || c.type !== 'video' || !m?.hasAudio || c.audio.muted) return
  const a = newClip('audio', { name: c.name + ' (áudio)', mediaId: c.mediaId, start: c.start, dur: c.dur, in: c.in, speed: c.speed, audio: JSON.parse(JSON.stringify(c.audio)) })
  for (const k in c.anim) if (k.startsWith('audio.')) a.anim[k] = JSON.parse(JSON.stringify(c.anim[k]))
  c.audio.muted = true
  a.trackId = freeTrack(p, 'audio', a.start, a.dur).id
  const g = c.groupId ?? uid('g'); c.groupId = g; a.groupId = g
  p.clips.push(a)
  return find(p, a.id)
}

/** clipe imediatamente anterior e adjacente na mesma trilha */
export const previous = (p: Project, c: Clip) => p.clips.find((x) => x.trackId === c.trackId && x.id !== c.id && x.enabled && clipEnd(x) === c.start)
export function setTransition(p: Project, id: string, t?: Transition) {
  const c = find(p, id)
  if (!c || c.type === 'audio') return
  const prev = previous(p, c)
  c.transIn = t && { ...t, dur: clamp(Math.round(t.dur), 2, Math.max(2, Math.min(c.dur, prev ? prev.dur : c.dur))) }
}

export function setKeyframe(c: Clip, path: string, lf: number, v?: number, e: Keyframe['e'] = 'suave') {
  const k = (c.anim[path] ??= [])
  lf = Math.round(lf)
  const val = v ?? (k.length ? sample(k, lf) : getStatic(c, path))
  const x = k.find((q) => q.f === lf)
  if (x) x.v = val
  else { k.push({ f: lf, v: val, e }); k.sort((a, b) => a.f - b.f) }
}
export function removeKeyframe(c: Clip, path: string, lf: number) {
  const k = c.anim[path]?.filter((x) => x.f !== lf)
  if (k?.length) c.anim[path] = k; else delete c.anim[path]
}

/** Muda quadro/fps preservando a composição: posições em px e tempos são convertidos. */
export function setSettings(p: Project, s: Partial<Settings>) {
  const o = p.settings, n = { ...o, ...s }
  n.width = clamp(Math.round(n.width / 2) * 2, 16, 7680); n.height = clamp(Math.round(n.height / 2) * 2, 16, 7680); n.fps = clamp(n.fps, 1, 120)
  const k = Math.min(n.width, n.height) / Math.min(o.width, o.height), kx = n.width / o.width, ky = n.height / o.height, r = n.fps / o.fps
  if (k !== 1 || kx !== 1 || ky !== 1) for (const c of p.clips) {
    const px: [string, number][] = [['t.x', kx], ['t.y', ky], ['t.anchorX', k], ['t.anchorY', k], ['t.z', k], ['shape.w', k], ['shape.h', k], ['text.size', k], ['t.radius', k], ['t.blur', k]]
    c.t.x *= kx; c.t.y *= ky; c.t.anchorX *= k; c.t.anchorY *= k; c.t.z *= k; c.t.radius *= k; c.t.blur *= k
    if (c.shape) { c.shape.w *= k; c.shape.h *= k; c.shape.strokeW *= k; c.shape.radius *= k }
    if (c.text) { c.text.size *= k; c.text.strokeW *= k; c.text.shadow *= k; c.text.boxPad *= k; c.text.boxRadius *= k }
    for (const [q, f] of px) for (const x of c.anim[q] ?? []) x.v *= f
  }
  if (r !== 1) {
    const R = (v: number) => Math.round(v * r)
    for (const c of p.clips) {
      const e = R(clipEnd(c)); c.start = R(c.start); c.dur = Math.max(1, e - c.start)
      for (const a in c.anim) for (const x of c.anim[a]) x.f = R(x.f)
      for (const a of [c.animIn, c.animOut, c.transIn]) if (a) a.dur = Math.max(1, R(a.dur))
      c.audio.fadeIn = R(c.audio.fadeIn); c.audio.fadeOut = R(c.audio.fadeOut)
      for (const w of c.text?.words ?? []) { w.s = R(w.s); w.e = R(w.e) }
    }
    for (const m of p.markers) m.f = R(m.f)
  }
  p.settings = n
}

/** pontos de encaixe magnético */
export function snapPoints(p: Project, skip: Set<string>, playhead: number): number[] {
  const s = new Set([0, playhead])
  for (const c of p.clips) if (!skip.has(c.id)) { s.add(c.start); s.add(clipEnd(c)) }
  for (const m of p.markers) s.add(m.f)
  return [...s]
}
