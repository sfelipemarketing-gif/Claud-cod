/**
 * Comandos do Diretor. Cada comando altera uma CÓPIA do projeto usando as mesmas operações da edição manual,
 * portanto todo resultado continua editável. São usados pelo interpretador offline, pela Claude e por scripts.
 */
import { ANIM_PRESETS, EASES, LOOPS, animPreset, getStatic, setStatic } from './anim.ts'
import { subjectPath, type AudioAnalysis, type VideoAnalysis } from './analysis.ts'
import { EFFECTS, FONTS, LOOKS, TRANSITIONS, effectDef, lookGrade, newEffect } from './effects.ts'
import { ASPECTS, aspectOf, clamp, clipEnd, defAnim, defGrade, defShape, defText, dims, getMedia, newClip, projectDuration, uid, type AnimPreset, type Clip, type MediaRef, type Project, type ShapeKind, type Transition } from './model.ts'
import * as O from './ops.ts'
import { norm, search } from './search.ts'
import { soundDesign } from './sound.ts'
import { CAPTION_STYLES, addCaptions, type Cue } from './subs.ts'

export interface LibSound { id: string; name: string; cat: string; kw: string; kind: 'sfx' | 'trilha'; dur: number; bpm?: number }
export interface Services {
  analyze(id: string): Promise<{ video?: VideoAnalysis; audio?: AudioAnalysis }>
  library: LibSound[]
  useSound(id: string): Promise<MediaRef>
  matchCut(a: string, ta: number, b: string, from: number, to: number): Promise<{ time: number; score: number }>
  /** busca e baixa um som de acervo aberto; undefined = nada adequado */
  openSound?(query: string, max: number): Promise<MediaRef | undefined>
  /** cria um som em código (Earshot); undefined = não instalado ou nada adequado */
  makeSound?(query: string, max: number, variation: number): Promise<MediaRef | undefined>
  derive(id: string, op: string, from: number, dur: number): Promise<MediaRef>
  transcribe?(id: string): Promise<Cue[]>
}
export interface Ctx { p: Project; svc: Services; sel: string[]; selMedia: string[]; playhead: number; warn: (m: string) => void }
type S = { type: string; description?: string; enum?: readonly unknown[]; items?: S | object; properties?: Record<string, S>; required?: string[]; minimum?: number; maximum?: number }
export interface Command { name: string; title: string; skill: string; desc: string; props: Record<string, S>; req?: string[]; run: (a: any, x: Ctx) => Promise<string> | string }

export class NeedInfo extends Error {}
const str = (description: string, e?: readonly string[]): S => ({ type: 'string', description, ...(e ? { enum: e } : {}) })
const num = (description: string, minimum?: number, maximum?: number): S => ({ type: 'number', description, ...(minimum != null ? { minimum } : {}), ...(maximum != null ? { maximum } : {}) })
const bool = (description: string): S => ({ type: 'boolean', description })
const strs = (description: string): S => ({ type: 'array', items: { type: 'string' }, description })
const DIRS = ['up', 'down', 'left', 'right'] as const
const ids = strs('ids dos clipes; vazio = seleção atual')

// ---------- apoio ----------
const F = (x: Ctx, s: number) => Math.round(s * x.p.settings.fps)
const sec = (x: Ctx, f: number) => +(f / x.p.settings.fps).toFixed(2)
const K = (x: Ctx) => Math.min(x.p.settings.width, x.p.settings.height) / 1080
const pl = (n: number, s: string, p = s + 's') => `${n} ${n === 1 ? s : p}`
const VIS = (c: Clip) => (c.type === 'video' || c.type === 'image') && c.tag !== 'logo' && c.enabled
/** trilha principal: a de vídeo com mais conteúdo */
export function mainTrack(p: Project) {
  const t = p.tracks.filter((q) => q.kind === 'video' && !q.locked)
  const w = (id: string) => p.clips.filter((c) => c.trackId === id && VIS(c)).reduce((a, c) => a + c.dur, 0)
  return t.sort((a, b) => w(b.id) - w(a.id))[0] ?? O.addTrack(p, 'video')
}
export const mainClips = (p: Project) => { const t = mainTrack(p); return O.onTrack(p, w0(p) ? t.id : (p.tracks.filter((q) => q.kind === 'video').pop()?.id ?? t.id)).filter(VIS) }
const w0 = (p: Project) => p.clips.some(VIS)
const isLogo = (m: MediaRef) => /logo|marca|brand/.test(norm(m.name)) || (m.tags ?? []).includes('logo')
function pick(x: Ctx, list?: string[]): Clip[] {
  const want = list?.length ? list : x.sel, r = x.p.clips.filter((c) => want.includes(c.id))
  if (list?.length && r.length < list.length) throw new Error(`Clipe não encontrado: ${list.filter((i) => !r.some((c) => c.id === i)).join(', ')}`)
  return r.sort((a, b) => a.start - b.start)
}
const need = (cs: Clip[], what: string) => { if (!cs.length) throw new NeedInfo(what); return cs }
const targets = (x: Ctx, a: { target?: string; ids?: string[] }) => (a.ids?.length ? pick(x, a.ids) : a.target === 'selecionados' || (!a.target && x.sel.some((i) => x.p.clips.some((c) => c.id === i && c.type !== 'audio'))) ? pick(x).filter((c) => c.type !== 'audio') : mainClips(x.p))
async function voice(x: Ctx, c: Clip) { const m = getMedia(x.p, c.mediaId); if (!m?.hasAudio || c.audio.muted) return 0; return (await x.svc.analyze(m.id)).audio?.speechLike ?? 0 }
const musicClips = (p: Project) => p.clips.filter((c) => c.type === 'audio' && (c.tag === 'trilha' || (c.tag !== 'sfx' && p.tracks.find((t) => t.id === c.trackId)?.name === 'Trilha')))
/** desloca tudo a partir de `from` */
const shiftAll = (p: Project, from: number, d: number, skip = new Set<string>()) => { for (const c of p.clips) if (c.start >= from && !skip.has(c.id)) c.start = Math.max(0, c.start + d); for (const m of p.markers) if (m.f >= from) m.f = Math.max(0, m.f + d) }
/** janela de `len` s com mais movimento dentro de [a,z], evitando atravessar cortes */
function best(v: VideoAnalysis | undefined, a: number, z: number, len: number, taken: [number, number][] = []) {
  if (!v || z - a <= len) return a
  let top = -1, at = a
  for (let t = a; t <= z - len + 1e-6; t += 0.25) {
    if (taken.some(([p, q]) => t < q && t + len > p)) continue
    let s = 0, n = 0
    for (let i = Math.floor(t * 2); i <= Math.floor((t + len) * 2); i++) { s += v.motion[i] ?? 0; n++ }
    s = s / n + 1e-6
    if (v.scenes.some((q) => q > t + 0.05 && q < t + len - 0.05)) s *= 0.35
    if (s > top) { top = s; at = t }
  }
  return at
}

const ANIM_IDS = ANIM_PRESETS.map((a) => a.id)
export function makeAnim(x: Ctx, preset: string, a: { dur?: number; dir?: AnimPreset['dir']; intensity?: number; unit?: AnimPreset['unit']; ease?: string } = {}): AnimPreset {
  const d = animPreset(preset)
  return { ...defAnim(d.id), ease: a.ease && EASES[a.ease] ? a.ease : (d.ease ?? 'saida'), dur: Math.max(1, a.dur != null ? F(x, a.dur) : Math.round(((d.dur ?? 15) * x.p.settings.fps) / 30)), unit: a.unit ?? d.unit ?? 'all', dir: a.dir ?? 'up', intensity: a.intensity ?? 1 }
}
const TITLE_STYLES: Record<string, { font: string; weight: number; size: number; upper?: boolean; tracking?: number; anim: string; unit?: AnimPreset['unit']; shadow?: number }> = {
  premium: { font: 'Montserrat Variable', weight: 800, size: 120, tracking: -0.02, anim: 'smooth', unit: 'word', shadow: 14 },
  cinema: { font: 'Playfair Display Variable', weight: 600, size: 128, tracking: 0.04, anim: 'cinematic', shadow: 18 },
  impacto: { font: 'Anton', weight: 400, size: 190, upper: true, anim: 'kinetic', unit: 'word', shadow: 10 },
  moderno: { font: 'Space Grotesk Variable', weight: 700, size: 112, tracking: -0.02, anim: 'slide', unit: 'char', shadow: 8 },
  minimal: { font: 'Inter Variable', weight: 500, size: 72, anim: 'fade', shadow: 6 },
}
function putText(x: Ctx, content: string, style: string, at: number, dur: number, over: { y?: number; x?: number; size?: number; anim?: string; color?: string; name?: string; tag?: string } = {}) {
  const st = TITLE_STYLES[style] ?? TITLE_STYLES.premium, k = K(x), W = x.p.settings.width
  // corpo cabe na largura: estima pelo comprimento da maior linha
  const longest = Math.max(...content.split('\n').map((l) => Math.min(l.length, 22))), size = Math.min((over.size ?? st.size) * k, (W * 0.84) / Math.max(4, longest) / 0.56)
  const c = newClip('text', { name: over.name ?? content.slice(0, 40), start: at, dur, tag: over.tag ?? 'titulo', text: { ...defText(content), font: st.font, weight: st.weight, size, upper: !!st.upper, tracking: st.tracking ?? 0, shadow: (st.shadow ?? 0) * k, color: over.color ?? '#ffffff' } })
  c.t.y = over.y ?? 0; c.t.x = over.x ?? 0
  const pre = over.anim ?? st.anim
  c.animIn = makeAnim(x, pre, { unit: st.anim === pre ? st.unit : undefined }); c.animIn.dur = Math.min(c.animIn.dur, Math.round(dur * 0.6)); c.animOut = { ...makeAnim(x, 'fade'), dur: Math.min(Math.round(x.p.settings.fps * 0.4), Math.floor(dur / 3)) }
  return O.placeClip(x.p, c)
}
async function sfx(x: Ctx, q: string, f: number, gain = -6, max?: number): Promise<Clip | undefined> {
  const list = x.svc.library.filter((s) => s.kind === 'sfx'), s = list.find((l) => l.id === q) ?? search(list, q, (l) => `${l.name} ${l.cat} ${l.kw}`)[0]
  if (!s) return
  const m = await x.svc.useSound(s.id)
  if (!x.p.media.some((k) => k.id === m.id)) x.p.media.push(m)
  const c = O.placeMedia(x.p, m.id, Math.max(0, f), sfxTrack(x.p, Math.max(0, f), m.duration), { tag: 'sfx', name: s.name, ...(max ? { dur: Math.min(max, F(x, s.dur)) } : {}) })
  if (c) { c.audio.gain = gain; if (max && max < F(x, s.dur)) c.audio.fadeOut = Math.min(Math.round(max / 2), F(x, 0.5)) }
  return c
}
/** trilha de efeitos com espaço, sem invadir a trilha musical */
function sfxTrack(p: Project, f: number, d: number) {
  const n = Math.ceil(d * p.settings.fps), t = p.tracks.filter((q) => q.kind === 'audio' && q.name !== 'Trilha' && !q.locked).find((q) => !p.clips.some((c) => c.trackId === q.id && c.start < f + n && clipEnd(c) > f))
  return (t ?? O.addTrack(p, 'audio')).id
}
function findLogo(x: Ctx, id?: string): MediaRef {
  const vis = x.p.media.filter((m) => ['image', 'lottie', 'model3d', 'video'].includes(m.kind))
  const m = id ? vis.find((q) => q.id === id) : (vis.find((q) => x.selMedia.includes(q.id) && (isLogo(q) || q.hasAlpha || q.kind === 'image')) ?? vis.filter(isLogo).pop() ?? (vis.filter((q) => q.hasAlpha && q.kind === 'image').length === 1 ? vis.find((q) => q.hasAlpha && q.kind === 'image') : undefined))
  if (!m) throw new NeedInfo('Não encontrei o logotipo. Importe o arquivo (PNG transparente ou SVG) e deixe "logo" no nome, ou selecione-o na biblioteca.')
  return m
}
const logoScale = (x: Ctx, m: MediaRef, frac: number) => { const { width: W, height: H } = x.p.settings, q = Math.min(W / m.width, H / m.height); return Math.min((W * frac) / (m.width * q), (H * frac * 0.8) / (m.height * q)) }

/** pontos de impacto: picos de movimento da imagem + ataques fortes do áudio original + entradas de título */
async function impacts(x: Ctx, max: number): Promise<number[]> {
  const { fps } = x.p.settings, pts: { f: number; s: number }[] = []
  for (const c of mainClips(x.p)) {
    if (c.type !== 'video') continue
    const a = await x.svc.analyze(c.mediaId!), v = a.video?.motion ?? [], z = c.in + (c.dur / fps) * c.speed, mean = v.reduce((q, w) => q + w, 0) / Math.max(1, v.length)
    for (let i = 1; i < v.length - 1; i++) { const t = i * 0.5; if (t > c.in + 0.1 && t < z - 0.2 && v[i] > v[i - 1] * 1.4 && v[i] >= v[i + 1] && v[i] > mean * 1.5 + 0.005) pts.push({ f: c.start + ((t - c.in) / c.speed) * fps, s: v[i] / (mean + 0.01) }) }
    if ((a.audio?.speechLike ?? 1) < 0.5) for (const t of a.audio!.onsets) { const l = a.audio!.rms[Math.round(t * 100) + 2] ?? 0, before = a.audio!.rms[Math.round(t * 100) - 5] ?? 0; if (t > c.in && t < z && l > 0.12 && l > before * 3) pts.push({ f: c.start + ((t - c.in) / c.speed) * fps, s: 1 + l * 4 }) }
  }
  for (const c of x.p.clips) if (c.tag === 'titulo' || c.tag === 'logo') pts.push({ f: c.start + (c.animIn?.dur ?? 0) * 0.3, s: 3 })
  const out: number[] = []
  for (const q of pts.sort((a, b) => b.s - a.s)) if (out.length < max && out.every((f) => Math.abs(f - q.f) > fps * 1.2)) out.push(Math.round(q.f))
  return out.sort((a, b) => a - b)
}

// ---------- comandos ----------
export const COMMANDS: Command[] = [
  {
    name: 'setFormat', title: 'Definir formato', skill: 'rendering', desc: 'Muda proporção, resolução (lado menor em px) e fps do projeto. Posições e tempos são convertidos. Use autoReframe depois, para manter o assunto em quadro.',
    props: { aspect: str('proporção', Object.keys(ASPECTS)), res: num('lado menor em px: 720, 1080, 1440 ou 2160', 16, 4320), fps: num('quadros por segundo', 1, 120), background: str('cor de fundo #rrggbb') },
    run(a, x) {
      const s = x.p.settings, [w, h] = a.aspect || a.res ? (a.aspect || aspectOf(s) !== 'livre' ? dims(a.aspect ?? aspectOf(s), a.res ?? Math.min(s.width, s.height)) : [(s.width * a.res) / Math.min(s.width, s.height), (s.height * a.res) / Math.min(s.width, s.height)]) : [s.width, s.height]
      O.setSettings(x.p, { width: w, height: h, ...(a.fps ? { fps: a.fps } : {}), ...(/^#[0-9a-f]{6}$/i.test(a.background ?? '') ? { background: a.background } : {}) })
      const n = x.p.settings; return `Projeto em ${n.width}×${n.height}, ${n.fps} fps`
    },
  },
  {
    name: 'assemble', title: 'Montar a sequência', skill: 'video-editing', desc: 'Coloca mídias em sequência na trilha principal, na ordem informada (padrão: ordem de importação; logotipos ficam de fora). Não faz nada se já houver montagem, exceto com replace.',
    props: { mediaIds: strs('ids das mídias em ordem'), imageSeconds: num('duração das fotos em s', 0.5, 60), replace: bool('substitui a montagem atual') },
    run(a, x) {
      const cur = mainClips(x.p)
      if (cur.length && !a.replace && !a.mediaIds?.length) return `Mantive a montagem existente (${pl(cur.length, 'clipe')})`
      const all = x.p.media.filter((m) => m.kind === 'video' || m.kind === 'image'), sel = all.filter((m) => x.selMedia.includes(m.id) && !isLogo(m))
      const list = a.mediaIds?.length ? a.mediaIds.map((i: string) => { const m = getMedia(x.p, i); if (!m) throw new Error('Mídia não encontrada: ' + i); return m }) : (sel.length ? sel : all.filter((m) => !isLogo(m)))
      if (!list.length) throw new NeedInfo('Não há vídeos ou fotos importados para montar. Importe seu material na aba Mídia.')
      if (a.replace) O.removeClips(x.p, cur.map((c) => c.id))
      const t = x.p.tracks.filter((q) => q.kind === 'video' && !q.locked).pop() ?? O.addTrack(x.p, 'video')
      let at = O.onTrack(x.p, t.id).reduce((m, c) => Math.max(m, clipEnd(c)), 0)
      for (const m of list) { const c = O.placeMedia(x.p, m.id, at, t.id, m.kind === 'image' ? { dur: F(x, a.imageSeconds ?? 4) } : {})!; if (m.kind === 'image') { c.fit = 'cover'; c.animLoop = { preset: 'drift', intensity: 1, speed: 1 } } at = clipEnd(c) }
      return `${pl(list.length, 'mídia')} em sequência: ${list.map((m: MediaRef) => m.name).join(' → ')}`
    },
  },
  {
    name: 'splitScenes', title: 'Separar cenas', skill: 'video-editing', desc: 'Detecta cortes de cena dentro dos clipes e divide nesses pontos.', props: { ids },
    async run(a, x) {
      let n = 0
      for (const c of a.ids?.length || x.sel.length ? pick(x, a.ids) : mainClips(x.p)) {
        if (c.type !== 'video') continue
        const v = (await x.svc.analyze(c.mediaId!)).video
        for (const t of [...(v?.scenes ?? [])].reverse()) { const f = c.start + Math.round(((t - c.in) / c.speed) * x.p.settings.fps); if (f - c.start > 5 && clipEnd(c) - f > 5 && O.splitAt(x.p, c.id, f)) n++ }
      }
      return n ? `${pl(n, 'corte')} de cena encontrados e divididos` : 'Nenhuma mudança de cena encontrada'
    },
  },
  {
    name: 'fitDuration', title: 'Ajustar à duração', skill: 'video-editing', desc: 'Encurta a montagem principal para a duração pedida, mantendo a ordem e escolhendo os trechos com mais movimento; em falas, corta nas pausas. Não inventa material: se faltar, avisa.',
    props: { seconds: num('duração total desejada', 1), minShot: num('plano mínimo em s', 0.3, 10) }, req: ['seconds'],
    async run(a, x) {
      const { fps } = x.p.settings, tail = x.p.clips.filter((c) => c.tag === 'logo-fim').reduce((m, c) => Math.max(m, c.dur), 0)
      let cs = mainClips(x.p); need(cs, 'Não há montagem para ajustar.')
      const fixed = cs.filter((c) => c.tag === 'abertura').reduce((s, c) => s + c.dur, 0), total = projectDuration(x.p), goal = F(x, a.seconds) - fixed - tail, mainEnd = clipEnd(cs[cs.length - 1])
      if (total <= F(x, a.seconds)) { if (total < F(x, a.seconds) - 1) x.warn(`O material soma ${sec(x, total)}s, menos que os ${a.seconds}s pedidos. Não repeti nem inventei imagens; importe mais material se quiser completar.`); return `Duração atual: ${sec(x, total)}s` }
      if (goal < fps * 0.5) throw new Error('A duração pedida é curta demais para a abertura e o logotipo.')
      const tid = cs[0].trackId; let body = cs.filter((c) => c.tag !== 'abertura')
      const speech = new Map<string, number>(); for (const c of body) speech.set(c.id, await voice(x, c))
      // planos longos com várias cenas viram segmentos, para representar todo o material
      if (body.length < 3) { const keep = x.sel; x.sel = []; for (const c of [...body]) if ((speech.get(c.id) ?? 0) < 0.5) await cmd('splitScenes').run({ ids: [c.id] }, x); x.sel = keep; body = O.onTrack(x.p, tid).filter((c) => VIS(c) && c.tag !== 'abertura') }
      const min = Math.round((a.minShot ?? 1) * fps), maxN = Math.max(1, Math.floor(goal / min))
      if (body.length > maxN) { const drop = body.map((c, i) => ({ c, i })).filter(({ i }) => i !== 0 && i !== body.length - 1).sort((p, q) => p.c.dur - q.c.dur).slice(0, body.length - maxN).map(({ c }) => c.id); O.removeClips(x.p, drop); x.warn(`${pl(drop.length, 'trecho curto', 'trechos curtos')} ficaram de fora para caber em ${a.seconds}s.`); body = body.filter((c) => !drop.includes(c.id)) }
      const sum = body.reduce((s, c) => s + c.dur, 0), q = body.map((c) => Math.min(c.dur, Math.max(min, Math.floor((c.dur * goal) / sum))))
      for (let g = 0; g < 200; g++) { const d = q.reduce((s, v) => s + v, 0) - goal; if (!d) break; const i = d > 0 ? q.indexOf(Math.max(...q)) : q.findIndex((v, j) => v < body[j].dur && v === Math.min(...q.filter((w, k) => w < body[k].dur))); if (i < 0) break; q[i] -= d > 0 ? Math.min(d, Math.max(1, q[i] - min)) : -Math.min(-d, body[i].dur - q[i]) }
      let at = fixed
      for (const [i, c] of body.entries()) {
        const len = (q[i] / fps) * c.speed, z = c.in + (c.dur / fps) * c.speed
        if (c.type === 'video' && q[i] < c.dur) {
          const an = await x.svc.analyze(c.mediaId!)
          let t = best(an.video, c.in, z, len)
          if ((speech.get(c.id) ?? 0) > 0.5) { const starts = [c.in, ...an.audio!.silences.map((s) => s[1] - 0.08)].filter((s) => s >= c.in && s + len <= z + 0.01); t = starts.length ? starts.sort((p, r) => Math.abs(p - t) - Math.abs(r - t))[0] : t }
          const d = Math.round(((t - c.in) / c.speed) * fps); if (d) O.trim(x.p, c.id, 'l', d)
        }
        O.trim(x.p, c.id, 'r', q[i] - c.dur); c.start = at; at += c.dur
      }
      const keep = new Set(O.onTrack(x.p, tid).map((c) => c.id)), d = at - mainEnd
      shiftAll(x.p, mainEnd, d, keep); trimTail(x.p)
      return `Montagem ajustada para ${sec(x, projectDuration(x.p))}s em ${pl(body.length, 'plano')}`
    },
  },
  {
    name: 'quickOpening', title: 'Abertura com cortes rápidos', skill: 'cinematic-production', desc: 'Insere no início uma sequência de planos muito curtos, escolhidos entre os momentos de maior movimento do próprio material (sem som original).',
    props: { seconds: num('duração da abertura', 0.5, 15), shots: num('quantidade de planos', 2, 20) },
    async run(a, x) {
      const cs = need(mainClips(x.p).filter((c) => c.tag !== 'abertura'), 'Não há material para criar a abertura.'), total = F(x, a.seconds ?? 3), n = clamp(Math.round(a.shots ?? (a.seconds ?? 3) / 0.55), 2, 20), tid = cs[0].trackId
      const pool: { c: Clip; t: number; s: number }[] = [], len = total / n / x.p.settings.fps
      const taken: Record<string, [number, number][]> = {}
      for (let r = 0; pool.length < n && r < n; r++) for (const c of cs) {
        if (pool.length >= n) break
        const v = c.type === 'video' ? (await x.svc.analyze(c.mediaId!)).video : undefined, z = c.in + (c.dur / x.p.settings.fps) * c.speed
        if (c.type === 'video' && (z - c.in) < len) continue
        const tk = (taken[c.mediaId!] ??= []), t = v ? best(v, c.in, z, len, tk) : 0
        if (v && tk.some(([p, q]) => t < q && t + len > p)) continue
        if (!v && tk.length) continue
        tk.push([t, t + len]); pool.push({ c, t, s: r })
      }
      if (pool.length < 2) throw new Error('O material é curto demais para uma abertura com cortes rápidos.')
      // alterna as origens para maximizar contraste entre planos
      pool.sort((p, q) => p.s - q.s || p.t - q.t)
      shiftAll(x.p, 0, total)
      let at = 0
      for (const [i, s] of pool.entries()) {
        const e = Math.round(((i + 1) * total) / pool.length), c = O.placeMedia(x.p, s.c.mediaId!, at, tid, { in: s.t, dur: e - at, tag: 'abertura', name: `Abertura ${i + 1}`, fit: s.c.fit, ...(s.c.grade ? { grade: structuredClone(s.c.grade) } : {}) })!
        c.audio.muted = true
        O.setKeyframe(c, 't.scale', 0, i % 2 ? 1.12 : 1, 'saida'); O.setKeyframe(c, 't.scale', c.dur - 1, i % 2 ? 1 : 1.12, 'saida')
        at = e
      }
      return `Abertura de ${sec(x, total)}s com ${pool.length} planos rápidos do seu material`
    },
  },
  {
    name: 'autoReframe', title: 'Reenquadrar no assunto', skill: 'compositing', desc: 'Preenche o quadro (cover) e cria keyframes de posição que seguem o assunto detectado (movimento, contraste, pele). Ideal após mudar de horizontal para vertical.', props: { ids },
    async run(a, x) {
      const { width: W, height: H, fps } = x.p.settings; let n = 0, kf = 0
      // logotipos e gráficos têm tamanho próprio: só preenchem o quadro se forem pedidos pelo id
      const own = new Set(x.p.tracks.filter((t) => t.kind === 'graphic').map((t) => t.id)), auto = (c: Clip) => { const m = getMedia(x.p, c.mediaId); return VIS(c) && !own.has(c.trackId) && !c.tag?.startsWith('logo') && !(m && isLogo(m)) }
      for (const c of a.ids?.length ? pick(x, a.ids) : x.p.clips.filter(auto)) {
        const m = getMedia(x.p, c.mediaId); if (!m?.width || Math.abs(m.width / m.height - W / H) < 0.02) continue
        c.fit = 'cover'; n++
        const q = Math.max(W / m.width, H / m.height), w = m.width * q, h = m.height * q, hor = w > W + 1, ax = hor ? 't.x' : 't.y'
        delete c.anim[ax]; setStatic(c, ax, 0)
        if (m.kind !== 'video') continue
        const an = await x.svc.analyze(m.id); if (!an.video) continue
        const sp = hor ? an.video.subject : an.video.subject.map((s) => ({ ...s, x: s.y })), z = c.in + (c.dur / fps) * c.speed, path = subjectPath(sp, c.in, z, an.video.scenes), lim = hor ? (w - W) / 2 : (h - H) / 2, size = hor ? w : h
        const pos = (s: number) => Math.round(clamp((0.5 - s) * size, -lim, lim)), lf = (t: number) => clamp(Math.round(((t - c.in) / c.speed) * fps), 0, c.dur - 1)
        if (path.length === 1 || path.every((s) => pos(s.x) === pos(path[0].x))) { setStatic(c, ax, pos(path[0].x)); continue }
        for (const [i, s] of path.entries()) { const cut = path[i + 1] && path[i + 1].t - s.t < 0.01; O.setKeyframe(c, ax, lf(s.t) - (cut ? 1 : 0), pos(s.x), cut ? 'segurar' : 'suave'); kf++ }
      }
      return n ? `${pl(n, 'clipe')} reenquadrado${n > 1 ? 's' : ''} no assunto${kf ? ` com ${kf} keyframes editáveis` : ''}` : 'Os clipes já estão na proporção do projeto'
    },
  },
  {
    name: 'addTransitions', title: 'Aplicar transições', skill: 'transitions', desc: 'Aplica uma transição entre clipes vizinhos. where: "todas", "selecionados" (entre os clipes selecionados/ids) ou "cenas" (só onde muda a mídia).',
    props: { type: str('tipo', TRANSITIONS.map((t) => t.id)), where: str('onde', ['todas', 'selecionados', 'cenas']), ids, seconds: num('duração', 0.07, 5), dir: str('direção', DIRS), intensity: num('0 a 2', 0, 2) }, req: ['type'],
    run(a, x) {
      const d = TRANSITIONS.find((t) => t.id === a.type); if (!d) throw new Error('Transição desconhecida: ' + a.type)
      let cs = mainClips(x.p)
      if (a.where === 'selecionados' || a.ids?.length) { const s = pick(x, a.ids).filter((c) => c.type !== 'audio'); need(s, 'Selecione na timeline as cenas que recebem a transição.'); cs = s.length === 1 ? (O.previous(x.p, s[0]) ? s : x.p.clips.filter((c) => c.trackId === s[0].trackId && c.start === clipEnd(s[0]))) : s.slice(1); for (const c of cs) if (!O.previous(x.p, c)) { const prev = x.p.clips.filter((q) => q.trackId === c.trackId && clipEnd(q) <= c.start).sort((p, q) => clipEnd(q) - clipEnd(p))[0]; if (prev) x.warn(`Há um intervalo vazio antes de "${c.name}"; a transição parte do fundo.`) } }
      let n = 0, skip = 0
      for (const c of cs) {
        const prev = O.previous(x.p, c); if (!prev && a.where !== 'selecionados' && !a.ids?.length) continue
        if (a.where !== 'selecionados' && !a.ids?.length && (c.tag === 'abertura' || (a.where === 'cenas' && prev?.mediaId === c.mediaId))) continue
        const dur = Math.min(F(x, a.seconds ?? d.dur), Math.floor(Math.min(c.dur, prev?.dur ?? c.dur) * 0.6)); if (dur < 3) { skip++; continue }
        O.setTransition(x.p, c.id, { type: d.id, dur, intensity: a.intensity ?? 1, dir: a.dir ?? 'left' }); n++
      }
      if (skip) x.warn(`${pl(skip, 'plano muito curto', 'planos muito curtos')} ficaram em corte seco.`)
      if (!n) throw new NeedInfo('Não encontrei dois clipes encostados para aplicar a transição.')
      return `${d.name} em ${pl(n, 'passagem', 'passagens')}`
    },
  },
  {
    name: 'applyLook', title: 'Color grading', skill: 'color-grading', desc: 'Aplica um look de cor não destrutivo a cada clipe de imagem.', props: { look: str('look', LOOKS.map((l) => l.id)), intensity: num('0 a 1', 0, 1), target: str('alvo', ['todos', 'selecionados']), ids }, req: ['look'],
    run(a, x) {
      const l = LOOKS.find((q) => q.id === a.look); if (!l) throw new Error('Look desconhecido: ' + a.look)
      const cs = need(a.target === 'todos' ? x.p.clips.filter(VIS) : targets(x, a), 'Não há imagens na timeline para colorir.')
      const lookFx = new Set(LOOKS.flatMap((q) => (q.fx ?? []).map((f) => f[0])))
      for (const c of cs) { const lut = c.grade?.lutId; c.grade = { ...lookGrade(l.id, a.intensity ?? 1), ...(lut ? { lutId: lut } : {}) }; for (const k in c.anim) if (k.startsWith('grade.')) delete c.anim[k]; c.fx = c.fx.filter((e) => !lookFx.has(e.type)); for (const [t, v] of l.fx ?? []) c.fx.push(newEffect(t, v, a.intensity ?? 1)) }
      return `Look ${l.name} em ${pl(cs.length, 'clipe')}`
    },
  },
  {
    name: 'grade', title: 'Ajuste de cor', skill: 'color-grading', desc: 'Ajusta controles de cor dos clipes. Valores de -1 a 1 (exposure em stops de -3 a 3, hue em graus). Omitidos ficam como estão.',
    props: { ids, target: str('alvo', ['todos', 'selecionados']), ...Object.fromEntries(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temperature', 'tint', 'saturation', 'vibrance', 'hue', 'vignette'].map((k) => [k, num(k)])), relative: bool('soma aos valores atuais') },
    run(a, x) { const cs = need(a.target === 'todos' ? x.p.clips.filter(VIS) : targets(x, a), 'Não há imagens para ajustar.'), ks = Object.keys(a).filter((k) => typeof a[k] === 'number' && k in defGrade()); for (const c of cs) { const g = (c.grade ??= defGrade()) as any; for (const k of ks) { const r = k === 'hue' ? 180 : k === 'exposure' ? 3 : 1; g[k] = clamp((a.relative ? g[k] : 0) + a[k], -r, r) } } return `Cor ajustada em ${pl(cs.length, 'clipe')}` },
  },
  {
    name: 'addMusic', title: 'Adicionar trilha', skill: 'audio-processing', desc: 'Coloca música sob toda a edição. Usa mediaId, senão uma música importada pelo usuário, senão a biblioteca original (CC0). crescendo cria automação de volume crescente. A trilha abaixa sozinha durante falas.',
    props: { query: str('clima desejado'), mediaId: str('mídia de áudio'), libraryId: str('id de som da biblioteca'), crescendo: bool('volume crescente'), gain: num('volume em dB', -60, 12), duck: bool('abaixar durante a fala (padrão true)') },
    async run(a, x) {
      const own = x.p.media.filter((m) => m.kind === 'audio' && !m.id.startsWith('lib_') && !x.p.clips.some((c) => c.mediaId === m.id && c.tag === 'sfx'))
      let m = a.mediaId ? getMedia(x.p, a.mediaId) : undefined, why = ''
      if (a.mediaId && !m) throw new Error('Mídia não encontrada: ' + a.mediaId)
      if (!m && !a.libraryId) { m = own.find((q) => x.selMedia.includes(q.id)) ?? own.find((q) => /trilha|music|song|track|beat|instrumental/.test(norm(q.name))); if (!m) for (const q of own) if (((await x.svc.analyze(q.id)).audio?.speechLike ?? 1) < 0.4 && q.duration > 15) { m = q; break } if (m) why = ' (sua música)' }
      if (!m) { const l = x.svc.library.filter((s) => s.kind === 'trilha'), s = l.find((q) => q.id === a.libraryId) ?? search(l, a.query ?? '', (q) => `${q.name} ${q.kw}`)[0] ?? l[0]; if (!s) throw new Error('Biblioteca de trilhas indisponível.'); m = await x.svc.useSound(s.id); why = ' (biblioteca original, CC0)'; if (!x.p.media.some((q) => q.id === m!.id)) x.p.media.push(m) }
      O.removeClips(x.p, x.p.clips.filter((c) => c.tag === 'trilha').map((c) => c.id))
      const end = projectDuration(x.p); if (!end) throw new NeedInfo('Monte o vídeo antes de adicionar a trilha.')
      const t = x.p.tracks.find((q) => q.name === 'Trilha' && !q.locked) ?? O.addTrack(x.p, 'audio', 'Trilha'), g = a.gain ?? -12, len = F(x, m.duration), xf = Math.min(F(x, 1.5), len >> 2)
      const made: Clip[] = []
      for (let at = 0; at < end; at += Math.max(1, len - xf)) { const alt = made.length % 2 ? O.freeTrack(x.p, 'audio', at, Math.min(len, end - at)) : t, c = O.placeMedia(x.p, m.id, at, alt.id, { dur: Math.min(len, end - at), tag: 'trilha' })!; if (made.length) { c.audio.fadeIn = xf; made[made.length - 1].audio.fadeOut = xf } made.push(c) }
      for (const c of made) {
        c.audio.gain = g
        if (a.crescendo) { const q = (f: number) => g - 16 * (1 - clamp(f / (end * 0.82), 0, 1)) ** 1.3; for (const f of [c.start, Math.round((c.start + clipEnd(c)) / 2), clipEnd(c) - 1]) O.setKeyframe(c, 'audio.gain', f - c.start, +q(f).toFixed(1), 'linear') }
      }
      made[0].audio.fadeIn = F(x, 0.5); made[made.length - 1].audio.fadeOut = Math.min(F(x, 2), made[made.length - 1].dur >> 1)
      let r = `Trilha "${m.name.replace(/\.\w+$/, '')}"${why}${a.crescendo ? ', com volume crescente' : ''}`
      if (made.length > 1) r += `, repetida ${made.length}× com fusão`
      if (a.duck !== false) { const d = await duck(x, 9); if (d) r += `; abaixa em ${pl(d, 'trecho')} de fala` }
      return r
    },
  },
  { name: 'duckMusic', title: 'Abaixar música na fala', skill: 'audio-processing', desc: 'Cria automação que reduz a trilha durante falas detectadas nos clipes principais.', props: { amount: num('redução em dB', 1, 30) }, async run(a, x) { if (!musicClips(x.p).length) throw new NeedInfo('Não há música na trilha.'); const n = await duck(x, a.amount ?? 9); return n ? `Música reduzida em ${pl(n, 'trecho')} de fala` : 'Não detectei falas nos clipes principais' } },
  {
    name: 'addSfx', title: 'Efeitos sonoros', skill: 'sound-design', desc: 'Insere efeitos da biblioteca original (CC0). where: "impactos" (picos de movimento/áudio e entradas de título), "transicoes", "cortes", "titulos" ou "tempos" com at em segundos.',
    props: { query: str('busca, ex.: "impacto cinematográfico profundo"'), where: str('onde', ['impactos', 'transicoes', 'cortes', 'titulos', 'tempos']), at: { type: 'array', items: { type: 'number' }, description: 'tempos em segundos' }, gain: num('dB', -60, 12), max: num('máximo de inserções', 1, 60) },
    async run(a, x) {
      let pts: number[]; const main = mainClips(x.p), w = a.at?.length ? 'tempos' : (a.where ?? 'tempos')
      if (w === 'impactos') pts = await impacts(x, a.max ?? 8)
      else if (w === 'transicoes') { const t = x.p.clips.filter((c) => c.transIn); pts = t.length ? t.map((c) => c.start) : main.slice(1).filter((c) => O.previous(x.p, c)).map((c) => c.start - F(x, 0.15)) }
      else if (w === 'cortes') pts = main.slice(1).map((c) => c.start)
      else if (w === 'titulos') pts = x.p.clips.filter((c) => c.tag === 'titulo' || c.tag === 'logo' || c.tag === 'logo-fim').map((c) => c.start)
      else pts = a.at?.length ? a.at.map((s: number) => F(x, s)) : [x.playhead]
      pts = [...new Set(pts)].slice(0, a.max ?? 40)
      if (!pts.length) { x.warn(w === 'impactos' ? 'Não detectei impactos claros na imagem ou no som. Posicione o cursor e peça "adicione um impacto aqui".' : 'Não há pontos desse tipo na timeline.'); return 'Nenhum efeito inserido' }
      const q = a.query || (w === 'impactos' ? 'impacto-profundo' : w === 'titulos' ? 'hit-epico' : 'whoosh-rapido'), end = projectDuration(x.p)
      let name = '', n = 0
      for (const f of pts) { const c = await sfx(x, q, f, a.gain ?? -8, w === 'tempos' ? undefined : Math.max(4, end - f)); if (!c) { const s = [...new Set(x.svc.library.map((l) => l.cat))].join(', '); throw new Error(`Nenhum som da biblioteca corresponde a "${q}". Categorias: ${s}`) } name = c.name; n++ }
      return `"${name}" em ${pl(n, 'ponto')}: ${pts.map((f) => sec(x, f) + 's').join(', ')}`
    },
  },
  {
    name: 'soundDesign', title: 'Sound design', skill: 'sound-design', desc: 'Sonoriza a timeline inteira: identifica cortes (inclusive dentro de um vídeo pronto), transições, textos, logo e viradas de energia; escolhe um som para cada momento, alinha o pico no quadro exato, equilibra com a voz e a música e define a exportação em -14 LUFS. Refazer substitui só os sons criados por este comando.',
    props: { source: str('"estudio" usa só sons próprios; "openverse" busca primeiro no acervo aberto e cria com o Earshot o que não achar; "earshot" cria todos em código. Use openverse ou earshot só se o usuário pedir', ['estudio', 'openverse', 'earshot']), density: str('quantidade e presença', ['discreto', 'equilibrado', 'marcante']) },
    async run(a, x) {
      if (!x.p.clips.some((c) => c.enabled && c.type !== 'audio')) throw new NeedInfo('Coloque o vídeo na timeline para eu criar o sound design.')
      const r = await soundDesign(x, mainClips(x.p), { ...a, track: (f, d) => sfxTrack(x.p, f, d) }); x.p.master.target = -14
      if (r.failed) x.warn(`${r.failed} Completei com as outras fontes.`)
      if (!r.placed.length) return 'Não encontrei momentos que peçam som. A exportação ficou em −14 LUFS'
      const from = [['openverse', 'do Openverse'], ['earshot', 'do Earshot']].map(([k, n]) => [r.placed.filter((q) => q.from === k).length, n] as const).filter(([n]) => n).map((q) => q.join(' ')).join(', ')
      if (a.source === 'earshot' && !from && !r.failed) x.warn('O Earshot não está instalado ou não tinha sons adequados.')
      return `${pl(r.placed.length, 'som', 'sons')} no quadro exato${from ? ` (${from})` : ''}, exportação em −14 LUFS:\n${r.placed.map((q) => `${sec(x, q.cue.f)}s, ${q.cue.why}: ${q.name}, ${String(q.gain).replace('.', ',')} dB`).join('\n')}`
    },
  },
  {
    name: 'syncCutsToBeat', title: 'Sincronizar cortes com a batida', skill: 'video-editing', desc: 'Move cada corte da montagem para a batida mais próxima da música, respeitando o material disponível em cada clipe.', props: { every: num('usar 1 a cada N batidas', 1, 16) },
    async run(a, x) {
      const mus = musicClips(x.p); if (!mus.length) throw new NeedInfo('Adicione uma música primeiro; depois sincronizo os cortes com as batidas.')
      const { fps } = x.p.settings, beats: number[] = []; let bpm = 0
      for (const m of mus) { const an = (await x.svc.analyze(m.mediaId!)).audio; if (!an?.beats.length) continue; bpm = an.bpm; for (const [i, b] of an.beats.entries()) { const t = m.start + ((b - m.in) / m.speed) * fps; if (i % (a.every ?? 1) === 0 && t > m.start - 0.5 && t < clipEnd(m)) beats.push(Math.round(t)) } }
      if (!beats.length) throw new Error('Não identifiquei uma batida regular nesta música.')
      const cs = mainClips(x.p); need(cs, 'Não há montagem para sincronizar.')
      const oldEnd = clipEnd(cs[cs.length - 1]), all = new Set(cs.map((c) => c.id)); let at = cs[0].start, n = 0
      for (const [i, c] of cs.entries()) {
        c.start = at
        if (i < cs.length - 1) {
          const max = O.handles(x.p, c).maxDur, min = Math.min(c.dur, Math.max(4, Math.round(fps * 0.2))), end = at + c.dur, ok = beats.filter((b) => b - at >= min && b - at <= max).sort((p, q) => Math.abs(p - end) - Math.abs(q - end))[0]
          if (ok != null && Math.abs(ok - end) <= fps * 1.2) { O.trim(x.p, c.id, 'r', ok - end); n++ }
        }
        if (c.transIn) c.transIn.dur = Math.max(2, Math.min(c.transIn.dur, Math.floor(c.dur * 0.6)))
        at += c.dur
      }
      shiftAll(x.p, oldEnd, at - oldEnd, all); trimTail(x.p)
      if (n < cs.length - 1) x.warn(`${cs.length - 1 - n} corte(s) ficaram onde estavam: não havia batida alcançável com o material disponível.`)
      return `${pl(n, 'corte')} na batida (${bpm} BPM)`
    },
  },
  {
    name: 'addTitle', title: 'Título animado', skill: 'motion-design', desc: 'Cria texto animado e editável. Use somente textos fornecidos pelo usuário. at em segundos (padrão: cursor).',
    props: { text: str('conteúdo exato'), subtitle: str('linha de apoio'), style: str('estilo', Object.keys(TITLE_STYLES)), animation: str('animação de entrada', ANIM_IDS), at: num('início em s', 0), seconds: num('duração', 0.3), position: str('posição', ['centro', 'topo', 'base', 'terco']), color: str('#rrggbb') }, req: ['text'],
    run(a, x) {
      if (!String(a.text).trim()) throw new NeedInfo('Qual é o texto?')
      const at = a.at != null ? F(x, a.at) : x.playhead, d = F(x, a.seconds ?? 3.5), H = x.p.settings.height, y = ({ centro: 0, topo: -0.32, base: 0.32, terco: 0.26 } as Record<string, number>)[a.position ?? 'centro'] * H
      const c = putText(x, a.text, a.style ?? 'premium', at, d, { y, anim: a.animation, color: a.color })
      if (a.subtitle) { const s = putText(x, a.subtitle, 'minimal', at + F(x, 0.35), Math.max(4, d - F(x, 0.35)), { y: y + c.text!.size * 0.62 * (1 + a.text.split('\n').length * 0.5), size: 46, anim: 'smooth', tag: 'subtitulo' }); O.group(x.p, [c.id, s.id]) }
      x.sel = [c.id]; return `Título "${a.text}" em ${sec(x, at)}s (id ${c.id})`
    },
  },
  {
    name: 'animateClip', title: 'Animar elemento', skill: 'animation', desc: 'Define animação de entrada, saída e/ou contínua de clipes. "nenhuma" remove.',
    props: { ids, in: str('entrada', [...ANIM_IDS, 'nenhuma']), out: str('saída', [...ANIM_IDS, 'nenhuma']), loop: str('contínua', [...LOOPS.map((l) => l.id), 'nenhuma']), seconds: num('duração', 0.03, 20), dir: str('direção', DIRS), intensity: num('0 a 3', 0, 3), unit: str('texto: por', ['all', 'char', 'word', 'line']), ease: str('easing', Object.keys(EASES)) },
    run(a, x) {
      const cs = need(pick(x, a.ids).filter((c) => c.type !== 'audio'), 'Selecione na timeline o texto, logotipo ou imagem que devo animar.')
      for (const c of cs) {
        for (const [k, q] of [['animIn', a.in], ['animOut', a.out]] as const) if (q) c[k] = q === 'nenhuma' ? undefined : { ...makeAnim(x, animPreset(q).textOnly && c.type !== 'text' ? 'smooth' : q, { dur: a.seconds, dir: a.dir, intensity: a.intensity, unit: c.type === 'text' ? a.unit : 'all', ease: a.ease }) }
        for (const k of ['animIn', 'animOut'] as const) if (c[k]) c[k]!.dur = Math.min(c[k]!.dur, c.dur)
        if (a.loop) c.animLoop = a.loop === 'nenhuma' ? undefined : { preset: a.loop, intensity: a.intensity ?? 1, speed: 1 }
      }
      return `Animação aplicada a ${pl(cs.length, 'elemento')}`
    },
  },
  {
    name: 'setKeyframes', title: 'Keyframes', skill: 'animation', desc: 'Cria keyframes em uma propriedade animável (t.x, t.y, t.scale, t.rot, t.opacity, t.blur, audio.gain, text.size, shape.w, shape.progress, grade.exposure, fx.<id>.<param>, mask.<id>.x…). t em segundos desde o início do clipe.',
    props: { id: str('clipe'), path: str('propriedade'), keys: { type: 'array', items: { type: 'object', properties: { t: { type: 'number' }, v: { type: 'number' }, ease: { type: 'string', enum: Object.keys(EASES) } }, required: ['t', 'v'] } }, replace: bool('remove os keyframes existentes') }, req: ['id', 'path', 'keys'],
    run(a, x) { const [c] = pick(x, [a.id]); if (typeof getStatic(c, a.path) !== 'number' || !/^(t|audio|text|shape|grade|fx|mask)\./.test(a.path)) throw new Error('Propriedade não animável: ' + a.path); if (a.replace) delete c.anim[a.path]; for (const k of a.keys) { if (!Number.isFinite(k.t) || !Number.isFinite(k.v)) throw new Error('Keyframe inválido'); O.setKeyframe(c, a.path, F(x, k.t), k.v, EASES[k.ease] ? k.ease : 'suave') } return `${a.keys.length} keyframes em ${a.path}` },
  },
  {
    name: 'addLogo', title: 'Logotipo', skill: 'motion-design', desc: 'Posiciona o logotipo importado. where: "fim" (cartela final), "marca" (marca d\'água discreta por toda a edição) ou "aqui" (no cursor/at).',
    props: { mediaId: str('mídia do logotipo'), where: str('onde', ['fim', 'marca', 'aqui']), at: num('início em s', 0), seconds: num('duração', 0.5), animation: str('animação', ANIM_IDS), corner: str('canto da marca', ['sd', 'se', 'id', 'ie']) },
    run(a, x) {
      const m = findLogo(x, a.mediaId), w = a.where ?? 'aqui', { width: W, height: H } = x.p.settings
      if (w === 'marca') { const d = projectDuration(x.p); if (!d) throw new NeedInfo('Monte o vídeo antes de aplicar a marca.'); const c = O.placeClip(x.p, newClip(m.kind as Clip['type'], { mediaId: m.id, name: m.name, start: 0, dur: d, tag: 'logo' }), O.freeTrack(x.p, 'graphic', 0, d).id), q = Math.min(W / m.width, H / m.height); c.t.scale = logoScale(x, m, 0.16); c.t.opacity = 0.8; const mw = m.width * q * c.t.scale / 2, mh = m.height * q * c.t.scale / 2, z = a.corner ?? 'sd'; c.t.x = (W / 2 - mw - W * 0.05) * (z[1] === 'd' ? 1 : -1); c.t.y = (H / 2 - mh - H * 0.05) * (z[0] === 's' ? -1 : 1); return `Marca discreta com "${m.name}" em toda a edição` }
      let at = a.at != null ? F(x, a.at) : x.playhead; const d = F(x, a.seconds ?? (w === 'fim' ? 2.8 : 3))
      if (w === 'fim') { const old = x.p.clips.filter((c) => c.tag === 'logo-fim'); O.removeClips(x.p, old.map((c) => c.id)); const cs = mainClips(x.p); at = cs.length ? clipEnd(cs[cs.length - 1]) : projectDuration(x.p); if (cs.length) { const l = cs[cs.length - 1]; if (!l.animOut) l.animOut = { ...makeAnim(x, 'fade'), dur: Math.min(F(x, 0.6), l.dur >> 1) } } }
      const c = O.placeClip(x.p, newClip(m.kind as Clip['type'], { mediaId: m.id, name: m.name, start: at, dur: d, tag: w === 'fim' ? 'logo-fim' : 'logo' }), O.freeTrack(x.p, 'graphic', at, d).id)
      c.t.scale = logoScale(x, m, W > H ? 0.42 : 0.62); c.animIn = makeAnim(x, a.animation ?? 'logo'); c.animIn.dur = Math.min(c.animIn.dur, d >> 1); c.animLoop = { preset: 'drift', intensity: 1, speed: 1 }; c.animOut = { ...makeAnim(x, 'fade'), dur: Math.min(F(x, 0.4), d >> 2) }
      return `Logotipo "${m.name}" ${w === 'fim' ? 'encerrando o vídeo' : 'em ' + sec(x, at) + 's'} (id ${c.id})`
    },
  },
  {
    name: 'logoIntro', title: 'Abertura com logotipo', skill: 'cinematic-production', desc: 'Cria no início uma abertura cinematográfica em camadas editáveis: fundo em gradiente, luz, logotipo revelado e impacto sonoro.', props: { mediaId: str('mídia do logotipo'), seconds: num('duração', 2, 15), tagline: str('frase fornecida pelo usuário') },
    async run(a, x) {
      const m = findLogo(x, a.mediaId), d = F(x, a.seconds ?? 4.5), { width: W, height: H } = x.p.settings, G = (c: Clip) => O.placeClip(x.p, c, O.freeTrack(x.p, 'graphic', 0, d).id)
      shiftAll(x.p, 0, d)
      const first = mainClips(x.p)[0]; if (first && first.start === d && !first.animIn) first.animIn = { ...makeAnim(x, 'fade'), dur: Math.min(F(x, 0.6), first.dur >> 1) }
      const bg = G(newClip('shape', { name: 'Fundo da abertura', dur: d, tag: 'abertura', shape: { ...defShape('rect'), w: W, h: H, fill: '#1b2030', fill2: '#07080b' } })); bg.fx.push(newEffect('smoke', { amount: 0.28, speed: 0.5 }), newEffect('grain', { amount: 0.18 })); bg.animOut = { ...makeAnim(x, 'fade'), dur: F(x, 0.5) }
      const c = G(newClip(m.kind as Clip['type'], { mediaId: m.id, name: m.name, start: F(x, 0.6), dur: d - F(x, 0.6), tag: 'logo' })); c.t.scale = logoScale(x, m, W > H ? 0.45 : 0.68)
      c.animIn = makeAnim(x, 'logo', { dur: 1.4 }); c.animLoop = { preset: 'drift', intensity: 1.2, speed: 1 }; c.animOut = { ...makeAnim(x, 'fade'), dur: F(x, 0.5) }; const gl = newEffect('glow', { amount: 0.5, radius: 34 }); c.fx.push(gl)
      O.setKeyframe(c, `fx.${gl.id}.amount`, 0, 2.2, 'saida'); O.setKeyframe(c, `fx.${gl.id}.amount`, F(x, 1.6), 0.35, 'saida')
      const fl = O.placeClip(x.p, newClip('adjustment', { name: 'Reflexo de lente', start: 0, dur: d, tag: 'abertura' })), e = newEffect('flare', { amount: 0, x: 0.1, y: 0.42, streak: 1 }); fl.fx.push(e)
      O.setKeyframe(fl, `fx.${e.id}.x`, 0, 0.05, 'suave'); O.setKeyframe(fl, `fx.${e.id}.x`, F(x, 2.4), 0.95, 'suave'); for (const [t, v] of [[0.2, 0], [1.1, 1.1], [2.4, 0]]) O.setKeyframe(fl, `fx.${e.id}.amount`, F(x, t), v)
      if (a.tagline) putText(x, a.tagline, 'minimal', F(x, 1.6), d - F(x, 1.6), { y: H * 0.24, size: 48, anim: 'tracking', tag: 'subtitulo' })
      await sfx(x, 'riser-curto', 0, -12, F(x, 0.9)); await sfx(x, 'impacto-profundo', F(x, 0.9), -5, d - F(x, 0.9))
      return `Abertura de ${sec(x, d)}s com "${m.name}": fundo, luz, revelação e som em camadas editáveis`
    },
  },
  {
    name: 'explainProcess', title: 'Motion design explicativo', skill: 'motion-design', desc: 'Cria um motion gráfico com título e uma cartela por etapa (número, texto e barra de progresso). As etapas devem vir do usuário.', props: { title: str('título'), steps: strs('etapas em ordem'), secondsPerStep: num('s por etapa', 1, 20), color: str('cor de destaque #rrggbb'), at: num('início em s', 0) }, req: ['steps'],
    async run(a, x) {
      const st: string[] = (a.steps ?? []).map((s: string) => s.trim()).filter(Boolean); if (st.length < 2) throw new NeedInfo('Liste as etapas do processo, por exemplo: "explique o processo: medir; cortar; instalar".')
      const { width: W, height: H } = x.p.settings, k = K(x), d = F(x, a.secondsPerStep ?? 3), at0 = a.at != null ? F(x, a.at) : projectDuration(x.p), col = /^#[0-9a-f]{6}$/i.test(a.color ?? '') ? a.color : '#ff7a45', T = a.title ? F(x, 2.5) : 0, tot = T + d * st.length, left = -W / 2 + W * 0.09
      const put = (c: Clip) => O.placeClip(x.p, c, O.freeTrack(x.p, 'graphic', c.start, c.dur).id)
      put(newClip('shape', { name: 'Fundo', start: at0, dur: tot, tag: 'processo', shape: { ...defShape('rect'), w: W, h: H, fill: '#14161c', fill2: '#0b0c10' } }))
      if (a.title) putText(x, a.title, 'premium', at0, T)
      const track = put(newClip('shape', { name: 'Trilho', start: at0 + T, dur: d * st.length, tag: 'processo', shape: { ...defShape('rect'), w: W * 0.82, h: 6 * k, radius: 3 * k, fill: '#2b2f3a' } })); track.t.y = H * 0.36
      const bar = put(newClip('shape', { name: 'Progresso', start: at0 + T, dur: d * st.length, tag: 'processo', shape: { ...defShape('rect'), w: W * 0.82, h: 6 * k, radius: 3 * k, fill: col } })); bar.t.y = H * 0.36
      const vert = H > W
      for (const [i, s] of st.entries()) {
        const f = at0 + T + i * d, full = W * 0.82
        for (const [t, n] of [[i * d, i / st.length], [i * d + F(x, 0.7), (i + 1) / st.length]] as const) { O.setKeyframe(bar, 'shape.w', t, Math.max(6 * k, full * n)); O.setKeyframe(bar, 't.x', t, (-full + Math.max(6 * k, full * n)) / 2) }
        const c = put(newClip('shape', { name: `Marcador ${i + 1}`, start: f, dur: d, tag: 'processo', shape: { ...defShape('ellipse'), w: 190 * k, h: 190 * k, fill: col } })); c.t.x = vert ? 0 : left + 95 * k; c.t.y = vert ? -H * 0.16 : 0; c.animIn = makeAnim(x, 'elastic', { dur: 0.9 }); c.animOut = makeAnim(x, 'fade', { dur: 0.25 })
        const n = putText(x, String(i + 1), 'premium', f + F(x, 0.12), d - F(x, 0.12), { x: c.t.x, y: c.t.y, size: 104, anim: 'zoom', color: '#14161c', name: `Número ${i + 1}`, tag: 'processo' }); n.text!.shadow = 0
        const tx = putText(x, s, 'premium', f + F(x, 0.2), d - F(x, 0.2), { x: vert ? 0 : (left + 240 * k) / 2 + W * 0.21, y: vert ? H * 0.06 : 0, size: vert ? 84 : 78, name: s.slice(0, 40), tag: 'processo' }); tx.text!.width = vert ? 0.84 : 0.66; tx.text!.align = vert ? 'center' : 'left'; tx.text!.shadow = 0; tx.text!.size = Math.min(tx.text!.size * (vert ? 1 : 1), 84 * k)
        if (i) await sfx(x, 'whoosh-rapido', f - F(x, 0.1), -14); await sfx(x, 'ui-pop', f + F(x, 0.1), -10)
      }
      return `Motion com ${pl(st.length, 'etapa')} em ${sec(x, tot)}s, a partir de ${sec(x, at0)}s`
    },
  },
  {
    name: 'addShape', title: 'Forma ou gráfico', skill: 'motion-design', desc: 'Cria forma vetorial animável ou gráfico (bar, linechart, pie) com dados do usuário. Coordenadas em px a partir do centro do quadro.',
    props: { kind: str('tipo', ['rect', 'ellipse', 'triangle', 'polygon', 'star', 'line', 'arrow', 'bar', 'linechart', 'pie']), x: num('x'), y: num('y'), w: num('largura', 1), h: num('altura', 1), fill: str('#rrggbb'), at: num('início s', 0), seconds: num('duração', 0.1), animation: str('entrada', ANIM_IDS), data: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } }, required: ['label', 'value'] } } }, req: ['kind'],
    run(a, x) {
      const chart = ['bar', 'linechart', 'pie'].includes(a.kind); if (chart && !(a.data?.length > 1)) throw new NeedInfo('Quais são os dados do gráfico? Ex.: "gráfico de barras: Jan 10, Fev 14, Mar 21".')
      const k = K(x), s = { ...defShape(a.kind as ShapeKind), w: a.w ?? (chart ? 900 : 400) * k, h: a.h ?? (chart ? 560 : 400) * k, ...(a.fill ? { fill: a.fill } : {}), ...(chart ? { data: a.data } : {}) }
      const c = newClip('shape', { name: chart ? 'Gráfico' : 'Forma', start: a.at != null ? F(x, a.at) : x.playhead, dur: F(x, a.seconds ?? 4), shape: s }); c.t.x = a.x ?? 0; c.t.y = a.y ?? 0
      if (chart) { O.setKeyframe(c, 'shape.progress', 0, 0, 'saida'); O.setKeyframe(c, 'shape.progress', F(x, 1.2), 1, 'saida') } else c.animIn = makeAnim(x, a.animation ?? 'zoom')
      const n = O.placeClip(x.p, c); return `${chart ? 'Gráfico animado' : 'Forma'} criada (id ${n.id})`
    },
  },
  {
    name: 'addEffect', title: 'Efeito visual', skill: 'visual-effects', desc: 'Aplica efeito aos clipes ou a toda a edição (camada de ajuste). params aceita as chaves do efeito.', props: { effect: str('efeito', EFFECTS.map((e) => e.id)), params: { type: 'object', description: 'parâmetros numéricos' }, mix: num('0 a 1', 0, 1), target: str('alvo', ['selecionados', 'todos', 'camada']), ids }, req: ['effect'],
    run(a, x) {
      const d = effectDef(a.effect); if (!d) throw new Error('Efeito desconhecido: ' + a.effect)
      const q: Record<string, number> = {}; for (const [k, v] of Object.entries(a.params ?? {})) { const r = d.params.find((z) => z.k === k); if (r && Number.isFinite(v)) q[k] = clamp(v as number, r.min, r.max) }
      if (a.target === 'camada') { const e = projectDuration(x.p); if (!e) throw new NeedInfo('A timeline está vazia.'); O.placeClip(x.p, newClip('adjustment', { name: d.name, start: 0, dur: e, fx: [newEffect(d.id, q, a.mix ?? 1)] })); return `${d.name} em camada de ajuste sobre toda a edição` }
      const cs = need(targets(x, { ...a, target: a.target === 'todos' ? 'todos' : a.target }), 'Não há imagem para receber o efeito.'); for (const c of cs) c.fx.push(newEffect(d.id, q, a.mix ?? 1)); return `${d.name} em ${pl(cs.length, 'clipe')}`
    },
  },
  { name: 'removeEffects', title: 'Remover efeitos', skill: 'visual-effects', desc: 'Remove efeitos (um tipo ou todos) dos clipes.', props: { effect: str('tipo; vazio = todos'), ids, color: bool('remove também a correção de cor') }, run(a, x) { const cs = targets(x, a); let n = 0; for (const c of cs) { const l = c.fx.length; const gone = c.fx.filter((e) => !a.effect || e.type === a.effect).map((e) => e.id); c.fx = c.fx.filter((e) => !gone.includes(e.id)); for (const k in c.anim) if (gone.includes(k.split('.')[1])) delete c.anim[k]; n += l - c.fx.length; if (a.color) c.grade = undefined } return `${pl(n, 'efeito')} removidos` } },
  {
    name: 'removeSilence', title: 'Cortar silêncios', skill: 'audio-processing', desc: 'Remove pausas dos clipes com fala, fechando os espaços.', props: { minSeconds: num('pausa mínima', 0.2, 10), pad: num('respiro mantido em cada lado', 0, 1), ids },
    async run(a, x) {
      const min = a.minSeconds ?? 0.6, pad = a.pad ?? 0.12, { fps } = x.p.settings; let cut = 0, n = 0
      const cs = (a.ids?.length ? pick(x, a.ids) : x.sel.length ? pick(x) : mainClips(x.p)).filter((c) => getMedia(x.p, c.mediaId)?.hasAudio)
      need(cs, 'Nenhum clipe com áudio para analisar.')
      for (const c of [...cs].reverse()) {
        const au = (await x.svc.analyze(c.mediaId!)).audio; if (!au) continue
        for (const [s, e] of [...au.silences].reverse()) {
          if (e - s < min) continue
          const f = (t: number) => c.start + Math.round(((t - c.in) / c.speed) * fps), z0 = clipEnd(c), a0 = s <= c.in + 0.02 ? c.start : Math.max(c.start, f(s + pad)), a1 = e >= c.in + (c.dur / fps) * c.speed - 0.02 ? z0 : Math.min(z0, f(e - pad))
          if (a1 - a0 < 3 || a0 >= z0 || a1 <= c.start) continue
          let mid: Clip | undefined
          if (a1 < z0) O.splitAt(x.p, c.id, a1)
          if (a0 > c.start) mid = O.splitAt(x.p, c.id, a0)
          else mid = c
          if (mid) { cut += mid.dur; O.removeClips(x.p, [mid.id], true); n++ }
          if (mid === c) break
        }
      }
      if (n) trimTail(x.p)
      return n ? `${pl(n, 'pausa')} removidas (${sec(x, cut)}s)` : 'Nenhuma pausa longa encontrada'
    },
  },
  {
    name: 'captions', title: 'Legendas', skill: 'subtitles', desc: 'Cria legendas editáveis. Informe cues com o texto real, ou deixe vazio para transcrever a fala (exige faster-whisper instalado).', props: { style: str('estilo', CAPTION_STYLES.map((s) => s.id)), cues: { type: 'array', items: { type: 'object', properties: { s: { type: 'number' }, e: { type: 'number' }, text: { type: 'string' } }, required: ['s', 'e', 'text'] } } },
    async run(a, x) {
      let cues: Cue[] = a.cues ?? []
      if (!cues.length) {
        if (!x.svc.transcribe) throw new NeedInfo('A transcrição automática não está instalada neste computador. Importe um arquivo .srt/.vtt em Texto → Legendas, ou instale o faster-whisper (veja o README).')
        for (const c of mainClips(x.p)) { const m = getMedia(x.p, c.mediaId); if (!m?.hasAudio || c.audio.muted) continue; const r = await x.svc.transcribe(m.id), z = c.in + (c.dur / x.p.settings.fps) * c.speed, at = (t: number) => c.start / x.p.settings.fps + (t - c.in) / c.speed; for (const q of r) if (q.e > c.in && q.s < z) cues.push({ s: at(Math.max(q.s, c.in)), e: at(Math.min(q.e, z)), text: q.text, words: q.words?.filter((w) => w.e > c.in && w.s < z).map((w) => ({ t: w.t, s: at(w.s), e: at(w.e) })) }) }
        if (!cues.length) throw new Error('Não encontrei fala para legendar.')
      }
      return `${pl(addCaptions(x.p, cues, a.style ?? 'destaque').length, 'legenda')} criadas`
    },
  },
  {
    name: 'setVolume', title: 'Volume', skill: 'audio-processing', desc: 'Ajusta volume em dB. target: musica, voz, efeitos, selecionados ou geral.', props: { target: str('alvo', ['musica', 'voz', 'efeitos', 'selecionados', 'geral']), db: num('dB'), relative: bool('soma ao valor atual'), mute: bool('silencia'), ids }, req: ['target'],
    run(a, x) {
      const d = a.db ?? 0
      if (a.target === 'geral') { x.p.master.gain = clamp((a.relative ? x.p.master.gain : 0) + d, -60, 12); return `Volume geral em ${x.p.master.gain} dB` }
      const cs = need(a.ids?.length ? pick(x, a.ids) : a.target === 'musica' ? musicClips(x.p) : a.target === 'efeitos' ? x.p.clips.filter((c) => c.tag === 'sfx') : a.target === 'voz' ? mainClips(x.p).filter((c) => getMedia(x.p, c.mediaId)?.hasAudio && c.tag !== 'abertura') : pick(x), 'Não há áudio desse tipo na timeline.')
      for (const c of cs) { if (a.mute != null) c.audio.muted = a.mute; if (a.db == null) continue; const k = c.anim['audio.gain']; const delta = a.relative ? d : d - c.audio.gain; c.audio.gain = clamp(c.audio.gain + delta, -60, 12); if (k) for (const q of k) q.v = clamp(q.v + delta, -60, 12) }
      return a.mute != null ? `${pl(cs.length, 'clipe')} ${a.mute ? 'silenciado(s)' : 'com som'}` : `Volume ajustado em ${pl(cs.length, 'clipe')}`
    },
  },
  { name: 'setSpeed', title: 'Velocidade', skill: 'video-editing', desc: 'Muda a velocidade dos clipes (0.5 = câmera lenta 2×).', props: { ids, speed: num('fator', 0.1, 16) }, req: ['speed'], run(a, x) { const cs = need(pick(x, a.ids).filter((c) => c.type === 'video' || c.type === 'audio'), 'Selecione o clipe que deve mudar de velocidade.'); for (const c of cs) O.setSpeed(x.p, c.id, a.speed); return `Velocidade ${a.speed}× em ${pl(cs.length, 'clipe')}` } },
  {
    name: 'matchCut', title: 'Match cut assistido', skill: 'transitions', desc: 'Procura, no segundo clipe, o quadro mais parecido com o final do primeiro e ajusta a entrada para um corte por semelhança.', props: { ids },
    async run(a, x) {
      const s = pick(x, a.ids).filter((c) => c.type === 'video'); if (s.length !== 2) throw new NeedInfo('Selecione exatamente dois clipes de vídeo para o match cut.')
      const [p, q] = s, { fps } = x.p.settings, m = getMedia(x.p, q.mediaId)!, r = await x.svc.matchCut(p.mediaId!, p.in + ((p.dur - 1) / fps) * p.speed, q.mediaId!, q.in, Math.min(m.duration, q.in + (q.dur / fps) * q.speed))
      const d = Math.min(q.dur - 2, Math.round(((r.time - q.in) / q.speed) * fps)); if (d > 0) O.trim(x.p, q.id, 'l', d); q.start = clipEnd(p); if (q.trackId !== p.trackId) q.trackId = p.trackId; O.overwrite(x.p, [q.id]); q.transIn = undefined
      if (r.score < 0.5) x.warn('As cenas têm pouca semelhança; o match cut pode não ser percebido.')
      return `Entrada ajustada para ${r.time.toFixed(2)}s (semelhança ${Math.round(r.score * 100)}%)`
    },
  },
  {
    name: 'derive', title: 'Reverso / estabilização', skill: 'video-editing', desc: 'Gera uma nova mídia derivada (o original é preservado) e troca o clipe: "reverso" ou "estabilizar".', props: { op: str('operação', ['reverso', 'estabilizar']), ids }, req: ['op'],
    async run(a, x) { const cs = need(pick(x, a.ids).filter((c) => c.type === 'video' || (c.type === 'audio' && a.op === 'reverso')), 'Selecione o clipe.'); for (const c of cs) { const d = (c.dur / x.p.settings.fps) * c.speed, m = await x.svc.derive(c.mediaId!, a.op, c.in, d); x.p.media.push(m); c.mediaId = m.id; c.name = m.name; c.in = 0; const h = O.handles(x.p, c).maxDur; if (c.dur > h) c.dur = h } return `${a.op === 'reverso' ? 'Reverso' : 'Estabilização'} em ${pl(cs.length, 'clipe')}` },
  },
  { name: 'placeMedia', title: 'Inserir mídia', skill: 'video-editing', desc: 'Insere uma mídia importada na timeline. in e seconds selecionam o trecho.', props: { mediaId: str('mídia'), at: num('início s', 0), in: num('ponto de entrada na mídia s', 0), seconds: num('duração', 0.03), trackId: str('trilha'), mode: str('modo', ['overwrite', 'insert']) }, req: ['mediaId', 'at'], run(a, x) { const m = getMedia(x.p, a.mediaId); if (!m) throw new Error('Mídia não encontrada: ' + a.mediaId); const f = F(x, a.at); let dur = a.seconds ? F(x, a.seconds) : undefined; if (m.duration && (m.kind === 'video' || m.kind === 'audio')) { const max = Math.floor((m.duration - (a.in ?? 0)) * x.p.settings.fps + 1e-6); if (max < 1) throw new Error('O ponto de entrada passa do fim da mídia.'); dur = Math.min(dur ?? max, max) } if (a.mode === 'insert' && a.trackId) for (const c of x.p.clips) if (c.trackId === a.trackId && c.start >= f) c.start += dur ?? F(x, 5); const c = O.placeMedia(x.p, m.id, f, a.trackId, { in: a.in ?? 0, ...(dur ? { dur } : {}) }); if (!c) throw new Error('Esta mídia não pode ir para a timeline.'); return `"${m.name}" em ${a.at}s (id ${c.id})` } },
  { name: 'split', title: 'Dividir', skill: 'video-editing', desc: 'Divide clipes em um instante (padrão: cursor).', props: { at: num('s', 0), ids }, run(a, x) { const n = O.splitAll(x.p, a.at != null ? F(x, a.at) : x.playhead, a.ids?.length ? a.ids : x.sel.length ? x.sel : mainClips(x.p).map((c) => c.id)); if (!n.length) throw new NeedInfo('Não há clipe sob o cursor para dividir.'); return `${pl(n.length, 'clipe')} divididos (novos ids: ${n.join(', ')})` } },
  { name: 'trimClip', title: 'Ajustar clipe', skill: 'video-editing', desc: 'Define início na timeline, ponto de entrada e/ou duração de um clipe, em segundos.', props: { id: str('clipe'), start: num('s', 0), in: num('s', 0), seconds: num('s', 0.03), ripple: bool('empurra os seguintes') }, req: ['id'], run(a, x) { const [c] = pick(x, [a.id]); if (a.in != null) { const d = Math.round(((a.in - c.in) / c.speed) * x.p.settings.fps), s = c.start; O.trim(x.p, c.id, 'l', d); c.start = s } if (a.seconds) O.trim(x.p, c.id, 'r', F(x, a.seconds) - c.dur, a.ripple); if (a.start != null) O.moveClips(x.p, [c.id], F(x, a.start) - c.start); else O.overwrite(x.p, [c.id]); return `"${c.name}": ${sec(x, c.start)}s a ${sec(x, clipEnd(c))}s` } },
  { name: 'moveClips', title: 'Mover', skill: 'video-editing', desc: 'Desloca clipes no tempo e, opcionalmente, para outra trilha.', props: { ids, by: num('deslocamento em s'), trackId: str('trilha destino') }, run(a, x) { const cs = need(pick(x, a.ids), 'Selecione o que devo mover.'); if (a.trackId) { const t = O.track(x.p, a.trackId); if (!t || t.locked || cs.some((c) => !O.compatible(c, t))) throw new Error('Trilha incompatível ou bloqueada.'); for (const c of cs) c.trackId = t.id } O.moveClips(x.p, cs.map((c) => c.id), F(x, a.by ?? 0)); return `${pl(cs.length, 'clipe')} movidos` } },
  { name: 'removeClips', title: 'Remover clipes', skill: 'video-editing', desc: 'Remove clipes da timeline (a mídia original é preservada). what remove por categoria.', props: { ids, what: str('categoria', ['selecionados', 'musica', 'efeitos-sonoros', 'legendas', 'titulos', 'logo', 'transicoes', 'tudo']), ripple: bool('fecha o espaço') }, run(a, x) { if (a.what === 'transicoes') { let n = 0; for (const c of x.p.clips) if (c.transIn) { c.transIn = undefined; n++ } return `${pl(n, 'transição', 'transições')} removidas` } const w = a.what, cs = need(!w || w === 'selecionados' ? pick(x, a.ids) : x.p.clips.filter((c) => w === 'tudo' || (w === 'musica' && musicClips(x.p).includes(c)) || (w === 'efeitos-sonoros' && c.tag === 'sfx') || (w === 'legendas' && c.tag === 'legenda') || (w === 'titulos' && (c.tag === 'titulo' || c.tag === 'subtitulo')) || (w === 'logo' && c.tag?.startsWith('logo'))), w && w !== 'selecionados' ? 'Não há nada desse tipo na timeline.' : 'Selecione o que devo remover.'); const n = x.p.clips.length; O.removeClips(x.p, cs.map((c) => c.id), a.ripple); return `${pl(n - x.p.clips.length, 'clipe')} removidos` } },
  { name: 'duplicateClips', title: 'Duplicar', skill: 'video-editing', desc: 'Duplica clipes.', props: { ids }, run(a, x) { return `Novos ids: ${O.duplicate(x.p, need(pick(x, a.ids), 'Selecione o que devo duplicar.').map((c) => c.id)).join(', ')}` } },
  {
    name: 'setClip', title: 'Editar propriedades', skill: 'compositing', desc: 'Altera propriedades de um clipe. set: mapa caminho→valor. Ex.: {"t.x":120,"t.scale":1.2,"text.content":"Novo","text.color":"#ffcc00","text.font":"Anton","blend":"screen","fit":"cover","enabled":false,"audio.fadeOut":15}. Tempos aqui em frames.', props: { id: str('clipe'), set: { type: 'object', description: 'caminho → valor' } }, req: ['id', 'set'],
    run(a, x) {
      const [c] = pick(x, [a.id])
      for (const [k, v] of Object.entries(a.set ?? {})) {
        if (!/^(t|text|shape|audio|grade|fx|mask)\.[\w.]+$|^(blend|fit|enabled|name|motionBlur)$/.test(k) || /__proto__|constructor|prototype/.test(k)) throw new Error('Propriedade não permitida: ' + k)
        const old = getStatic(c, k) as unknown; if (old === undefined && !['text.color2', 'text.highlight', 'shape.fill2', 'text.counterFrom', 'text.counterTo'].includes(k)) throw new Error('Propriedade inexistente neste clipe: ' + k)
        if (old !== undefined && typeof old !== typeof v) throw new Error(`Tipo inválido em ${k}: esperado ${typeof old}`)
        if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Número inválido em ' + k)
        if (typeof old === 'string' && /^#/.test(old) && !/^#[0-9a-f]{6}$/i.test(String(v))) throw new Error('Cor inválida em ' + k)
        if (k === 'text.font' && !FONTS.some((f) => f.f === v) && !x.p.media.some((m) => m.kind === 'font' && m.name.replace(/\.\w+$/, '') === v)) throw new Error('Fonte indisponível: ' + v)
        if (k === 'blend' && !['normal', 'multiply', 'screen', 'overlay', 'add', 'softlight', 'darken', 'lighten', 'difference', 'colordodge'].includes(String(v)) || (k === 'fit' && !['contain', 'cover', 'none'].includes(String(v)))) throw new Error('Valor inválido em ' + k)
        setStatic(c, k, v); if (k in c.anim) delete c.anim[k]
      }
      return `${Object.keys(a.set ?? {}).length} propriedade(s) alteradas em "${c.name}"`
    },
  },
  { name: 'addMarker', title: 'Marcador', skill: 'video-editing', desc: 'Adiciona marcador na timeline.', props: { at: num('s', 0), label: str('rótulo') }, run(a, x) { x.p.markers.push({ id: uid('k'), f: a.at != null ? F(x, a.at) : x.playhead, label: a.label ?? 'Marcador', color: '#ffc857' }); return 'Marcador criado' } },
]
export const cmd = (n: string): Command => { const c = COMMANDS.find((q) => q.name === n); if (!c) throw new Error('Comando desconhecido: ' + n); return c }

/** elementos de apoio (trilha, legendas, ajustes) não passam do fim da edição */
function trimTail(p: Project) {
  const end = p.clips.filter((c) => VIS(c) || c.tag === 'logo-fim' || c.tag === 'titulo' || c.tag === 'processo').reduce((m, c) => Math.max(m, clipEnd(c)), 0)
  if (!end) return
  p.clips = p.clips.filter((c) => c.start < end)
  for (const c of p.clips) if (clipEnd(c) > end && (c.type === 'audio' || c.type === 'adjustment' || c.tag === 'logo')) { c.dur = end - c.start; if (c.tag === 'trilha') c.audio.fadeOut = Math.min(Math.round(p.settings.fps * 2), c.dur >> 1) }
}
async function duck(x: Ctx, amount: number) {
  const { fps } = x.p.settings, talk: [number, number][] = []
  for (const c of mainClips(x.p)) {
    if (await voice(x, c) < 0.4) continue
    const au = (await x.svc.analyze(c.mediaId!)).audio!, z = c.in + (c.dur / fps) * c.speed, f = (t: number) => c.start + ((t - c.in) / c.speed) * fps
    let t = c.in; for (const [s, e] of au.silences.filter((q) => q[1] - q[0] > 0.8 && q[1] > c.in && q[0] < z)) { if (s > t + 0.1) talk.push([f(t), f(Math.min(z, s))]); t = Math.max(t, e) } if (z > t + 0.1) talk.push([f(t), f(z)])
  }
  const m: [number, number][] = []; for (const q of talk.sort((a, b) => a[0] - b[0])) { const l = m[m.length - 1]; if (l && q[0] - l[1] < fps * 0.9) l[1] = Math.max(l[1], q[1]); else m.push([...q]) }
  if (!m.length) return 0
  const r = fps * 0.35
  for (const c of musicClips(x.p)) {
    const k0 = c.anim['audio.gain'] ? structuredClone(c.anim['audio.gain']) : undefined, base = (f: number) => { if (!k0?.length) return c.audio.gain; let i = 0; while (i < k0.length - 1 && k0[i + 1].f <= f) i++; const a = k0[i], b = k0[i + 1]; return !b || f <= a.f ? a.v : a.v + ((b.v - a.v) * (f - a.f)) / (b.f - a.f) }
    for (const [s, e] of m) { const a = s - c.start, z = e - c.start; if (z <= 0 || a >= c.dur) continue; if (a - r > 0) O.setKeyframe(c, 'audio.gain', a - r, +base(a - r).toFixed(1), 'suave'); for (const f of [Math.max(0, a), Math.min(c.dur - 1, z)]) O.setKeyframe(c, 'audio.gain', f, +(base(f) - amount).toFixed(1), f === Math.max(0, a) ? 'linear' : 'suave'); if (z + r < c.dur) O.setKeyframe(c, 'audio.gain', z + r, +base(z + r).toFixed(1), 'linear') }
    // keyframes antigos dentro da fala perturbariam a redução
    if (k0) for (const q of k0) if (m.some(([s, e]) => q.f + c.start > s + 1 && q.f + c.start < e - 1)) { const w = c.anim['audio.gain'].find((n) => n.f === q.f); if (w && w.v === q.v) w.v = q.v - amount }
  }
  return m.length
}

/** revisão automática do resultado */
export function review(p: Project): string[] {
  const out: string[] = [], { fps, width: W, height: H } = p.settings, cs = mainClips(p)
  for (let i = 1; i < cs.length; i++) { const g = cs[i].start - clipEnd(cs[i - 1]); if (g > 0 && !p.clips.some((c) => c.type !== 'audio' && c.trackId !== cs[i].trackId && c.start <= clipEnd(cs[i - 1]) && clipEnd(c) >= cs[i].start)) out.push(`Há ${(g / fps).toFixed(2)}s sem imagem em ${(clipEnd(cs[i - 1]) / fps).toFixed(2)}s.`) }
  for (const c of p.clips) { if (c.mediaId && !getMedia(p, c.mediaId)) out.push(`"${c.name}" aponta para uma mídia ausente.`); if (c.type === 'text' && (Math.abs(c.t.x) > W / 2 || Math.abs(c.t.y) > H / 2)) out.push(`O texto "${c.name}" está fora do quadro.`) }
  const odd = new Set(p.clips.filter((c) => VIS(c) && c.fit === 'contain' && !c.anim['t.scale'] && c.t.scale === 1).filter((c) => { const m = getMedia(p, c.mediaId); return m?.width && Math.abs(m.width / m.height - W / H) > 0.05 }).map((c) => c.name))
  if (odd.size) out.push(`${odd.size} mídia(s) aparecem com faixas pretas por terem outra proporção. Peça "reenquadre os clipes" para preencher.`)
  if (p.clips.some((c) => c.type === 'audio' && c.audio.gain > 6)) out.push('Há áudio com ganho acima de +6 dB; confira distorção.')
  return out
}
export { type Transition }
