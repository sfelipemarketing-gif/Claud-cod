/**
 * Sound design: lê a timeline, decide quais momentos pedem som, escolhe cada efeito
 * e o alinha pelo PICO (não pelo início do arquivo) no quadro exato do evento.
 */
import { clipEnd, getMedia, projectDuration, type Clip, type MediaRef, type Project } from './model.ts'
import * as O from './ops.ts'
import type { AudioAnalysis } from './analysis.ts'
import type { Ctx } from './commands.ts'

export type CueKind = 'logo' | 'virada-alta' | 'virada-queda' | 'transicao' | 'texto' | 'digitacao' | 'corte'
export interface SoundCue { f: number; kind: CueKind; why: string; len?: number }
/** marca dos clipes criados aqui: refazer o sound design substitui só estes */
export const SD = 'SD: '
const PRIO: CueKind[] = ['logo', 'virada-queda', 'virada-alta', 'transicao', 'digitacao', 'texto', 'corte']
/** nível do pico do efeito em relação à voz/música naquele ponto, em dB */
const LEVEL: Record<CueKind, number> = { logo: 2, 'virada-alta': -2, 'virada-queda': 1, transicao: -5, texto: -7, digitacao: -11, corte: -10 }
/** opções da biblioteca própria (alternadas para não repetir) e busca em inglês para acervos abertos */
const PICK: Record<CueKind, { lib: string[]; q: string[]; make?: string[]; max: number }> = {
  logo: { lib: ['sd-assinatura'], q: ['cinematic hit', 'piano hit'], make: ['deep soft boom'], max: 7 },
  'virada-alta': { lib: ['sd-folego'], q: ['reverse cymbal', 'reverse piano'], max: 6 },
  'virada-queda': { lib: ['sd-vazio'], q: ['sub drop', 'low rumble'], max: 6 },
  transicao: { lib: ['sd-ar', 'sd-ar-grave', 'movimento-tecido'], q: ['cloth movement', 'fabric rustle'], make: ['cloth rustle', 'paper slide'], max: 2.5 },
  texto: { lib: ['sd-toque', 'sd-madeira', 'foley-papel'], q: ['wood tap', 'paper slide'], max: 1.5 },
  digitacao: { lib: ['ui-teclado'], q: ['keyboard typing'], max: 12 },
  corte: { lib: ['sd-toque-grave', 'movimento-tecido', 'mecanico-obturador'], q: ['muffled thud', 'camera shutter'], make: ['soft thump', 'camera shutter'], max: 1.5 },
}
const db = (v: number) => 20 * Math.log10(Math.max(1e-6, v))

/** energia (RMS linear) da voz e da música em cada décimo de segundo da timeline */
export async function energy(x: Ctx): Promise<Float32Array> {
  const { fps } = x.p.settings, out = new Float32Array(Math.ceil((projectDuration(x.p) / fps) * 10) + 1)
  for (const c of x.p.clips) {
    const m = getMedia(x.p, c.mediaId), t = x.p.tracks.find((q) => q.id === c.trackId)
    if (!c.enabled || !m?.hasAudio || c.audio.muted || t?.muted || c.tag === 'sfx') continue
    const a = (await x.svc.analyze(m.id)).audio, g = 10 ** (((c.audio.gain ?? 0) + (t?.gain ?? 0)) / 20); if (!a) continue
    for (let i = Math.ceil((c.start / fps) * 10); i < (clipEnd(c) / fps) * 10 && i < out.length; i++) {
      const k = Math.round((c.in + (i / 10 - c.start / fps) * c.speed) * 100); let s = 0, n = 0
      for (let j = k; j < k + 10; j++) if (a.rms[j] != null) { s += a.rms[j] ** 2; n++ }
      if (n) out[i] = Math.hypot(out[i], Math.sqrt(s / n) * g)
    }
  }
  return out
}

export async function findCues(x: Ctx, main: Clip[], dens: number): Promise<SoundCue[]> {
  const { p } = x, fps = p.settings.fps, cues: SoundCue[] = [], end = projectDuration(p), add = (f: number, kind: CueKind, why: string, len?: number) => { if (f >= 0 && f < end) cues.push({ f: Math.round(f), kind, why, len }) }
  for (const c of p.clips) {
    if (!c.enabled || c.type === 'audio' || c.tag === 'legenda') continue
    if (c.transIn) { add(c.start + c.transIn.dur / 2, 'transicao', `transição para ${c.name}`); continue }
    const land = c.start + (c.animIn && c.animIn.preset !== 'typewriter' ? Math.round(c.animIn.dur * 0.45) : 0)
    if (c.tag === 'logo' || c.tag === 'logo-fim') add(land, 'logo', 'entrada do logo')
    else if (c.type === 'text') c.animIn?.preset === 'typewriter' ? add(c.start, 'digitacao', `texto "${c.name}"`, c.animIn.dur) : add(land, 'texto', `texto "${c.name}"`)
  }
  // cortes secos entre clipes e cortes que já existem dentro de um vídeo pronto
  for (const [i, c] of main.entries()) {
    if (i && !c.transIn) add(c.start, 'corte', `corte para ${c.name}`)
    if (c.type === 'video') for (const t of (await x.svc.analyze(c.mediaId!)).video?.scenes ?? []) { const f = c.start + ((t - c.in) / c.speed) * fps; if (f > c.start + fps * 0.2 && f < clipEnd(c) - 2) add(f, 'corte', `corte dentro de ${c.name}`) }
  }
  // viradas: mudança grande e sustentada de energia (1,5 s antes contra 1,5 s depois)
  const e = await energy(x), W = 15, turns: { i: number; d: number }[] = [], avg = (a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += e[i] ** 2; return db(Math.sqrt(s / (b - a))) }
  for (let i = W; i < e.length - W; i++) { const a = Math.max(-60, avg(i - W, i)), b = Math.max(-60, avg(i, i + W)); if (Math.abs(b - a) > 9 && Math.max(a, b) > -45) turns.push({ i, d: b - a }) }
  const best: typeof turns = []
  for (const t of turns.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))) if (best.length < Math.max(1, Math.round(end / fps / 20)) && best.every((q) => Math.abs(q.i - t.i) > 50)) best.push(t)
  for (const t of best) add((t.i / 10) * fps, t.d > 0 ? 'virada-alta' : 'virada-queda', t.d > 0 ? 'a energia sobe' : 'a energia cai')
  // menos é mais: um som por momento, prioridade para o que carrega a história
  const out: SoundCue[] = [], gap: Record<CueKind, number> = { logo: 0.4, 'virada-alta': 0.5, 'virada-queda': 0.5, transicao: 0.45, digitacao: 0.4, texto: 0.5, corte: 1.6 / dens }
  for (const c of cues.sort((a, b) => PRIO.indexOf(a.kind) - PRIO.indexOf(b.kind) || a.f - b.f)) if (out.every((q) => Math.abs(q.f - c.f) >= Math.max(gap[c.kind], q.kind === c.kind ? gap[q.kind] : 0) * fps)) out.push(c)
  return out.sort((a, b) => a.f - b.f)
}

/** instante do pico (média de 30 ms) e seu nível */
export function peakOf(a: AudioAnalysis): { t: number; db: number } {
  let t = 0, m = 0
  for (let i = 0; i < a.rms.length; i++) { const v = Math.hypot(a.rms[i], a.rms[i + 1] ?? 0, a.rms[i + 2] ?? 0) / Math.sqrt(3); if (v > m) { m = v; t = i } }
  // o ataque é o que o olho associa ao evento: volta do pico até 70% da subida
  let i = t; while (i > 0 && a.rms[i - 1] >= m * 0.7) i--
  return { t: i / 100, db: db(m) }
}
export const clearDesign = (p: Project) => { const n = p.clips.length; p.clips = p.clips.filter((c) => !(c.tag === 'sfx' && c.name.startsWith(SD))); return n - p.clips.length }

export async function soundDesign(x: Ctx, main: Clip[], o: { source?: string; density?: string; track: (f: number, dur: number) => string }): Promise<{ placed: { cue: SoundCue; name: string; from: string; gain: number }[]; failed: string }> {
  clearDesign(x.p)
  const { p } = x, fps = p.settings.fps, cues = await findCues(x, main, o.density === 'marcante' ? 1.8 : o.density === 'discreto' ? 0.5 : 1), e = await energy(x), use: Partial<Record<CueKind, number>> = {}, placed: { cue: SoundCue; name: string; from: string; gain: number }[] = [], cache = new Map<string, MediaRef | undefined>()
  let failed = '', noOpen = false, noMake = false
  for (const c of cues) {
    const n = (use[c.kind] = (use[c.kind] ?? -1) + 1), k = PICK[c.kind]
    let m: MediaRef | undefined, from = 'estudio'
    if (o.source === 'openverse' && !noOpen) {
      const q = k.q[n % k.q.length]
      if (!cache.has(q)) try { cache.set(q, await x.svc.openSound?.(q, k.max)) } catch (er) { noOpen = true; failed = (er as Error).message }
      m = cache.get(q); if (m) from = 'openverse'
    }
    if (!m && (o.source === 'openverse' || o.source === 'earshot') && !noMake) {
      const l = k.make ?? k.q
      try { m = await x.svc.makeSound?.(l[n % l.length], k.max, Math.floor(n / l.length) % 4); if (m) from = 'earshot' } catch (er) { noMake = true; failed ||= (er as Error).message }
    }
    m ??= await x.svc.useSound(k.lib[n % k.lib.length])
    if (!p.media.some((q) => q.id === m!.id)) p.media.push(m)
    const a = (await x.svc.analyze(m.id)).audio; if (!a) continue
    const pk = peakOf(a), start = c.kind === 'digitacao' ? c.f : c.f - Math.round(pk.t * fps), cut = Math.max(0, -start) / fps
    let ref = 0; for (let i = Math.round((c.f / fps) * 10) - 5; i <= (c.f / fps) * 10 + 5; i++) ref = Math.max(ref, e[i] ?? 0)
    // sem voz nem música por perto, usa −20 dB como referência de conforto
    const gain = Math.round(Math.max(-36, Math.min(9, Math.max(-30, ref > 0.003 ? db(ref) : -20) + LEVEL[c.kind] - pk.db)) * 2) / 2
    const full = Math.floor((m.duration - cut) * fps), dur = Math.max(2, Math.min(full, projectDuration(p) - Math.max(0, start), c.len ?? full))
    const clip = O.placeMedia(p, m.id, Math.max(0, start), o.track(Math.max(0, start), dur / fps), { tag: 'sfx', name: SD + m.name.replace(/\.\w+$/, ''), in: cut, dur })
    if (!clip) continue
    clip.audio.gain = gain; if (dur < full) clip.audio.fadeOut = Math.min(Math.round(dur / 3), Math.round(fps * 0.4))
    placed.push({ cue: c, name: m.name.replace(/\.\w+$/, ''), from, gain })
  }
  return { placed, failed }
}
