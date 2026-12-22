/** Legendas: SRT/VTT, quebra em blocos curtos e estilos. */
import { defAnim, defText, newClip, type Clip, type Project, type TextStyle } from './model.ts'
import { addTrack } from './ops.ts'

export interface Cue { s: number; e: number; text: string; words?: { t: string; s: number; e: number }[] } // segundos

export function parseSubs(src: string): Cue[] {
  const tm = (t: string) => { const q = t.trim().replace(',', '.').split(':').map(Number); return q.reduce((a, b) => a * 60 + b, 0) }
  return src.replace(/\r/g, '').split(/\n\s*\n/).flatMap((b) => {
    const l = b.split('\n'), i = l.findIndex((x) => x.includes('-->'))
    if (i < 0) return []
    const [a, z] = l[i].split('-->')
    const s = tm(a), e = tm(z.trim().split(/\s+/)[0]), text = l.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim()
    return text && e > s ? [{ s, e, text }] : []
  })
}
export function toSrt(cues: Cue[]): string {
  const f = (t: number) => { const ms = Math.round(t * 1000), z = (n: number, l = 2) => String(n).padStart(l, '0'); return `${z(Math.floor(ms / 3.6e6))}:${z(Math.floor(ms / 6e4) % 60)}:${z(Math.floor(ms / 1000) % 60)},${z(ms % 1000, 3)}` }
  return cues.map((c, i) => `${i + 1}\n${f(c.s)} --> ${f(c.e)}\n${c.text}\n`).join('\n')
}
/** tempos por palavra: usa os reais quando existem; senão distribui pelo tamanho das palavras */
export function wordTimes(c: Cue): { t: string; s: number; e: number }[] {
  if (c.words?.length) return c.words
  const w = c.text.split(/\s+/).filter(Boolean), tot = w.reduce((a, x) => a + x.length + 1, 0)
  let at = c.s
  return w.map((t) => { const s = at; at += ((c.e - c.s) * (t.length + 1)) / tot; return { t, s, e: at } })
}
export function chunk(cues: Cue[], maxWords: number): Cue[] {
  if (maxWords <= 0) return cues
  return cues.flatMap((c) => {
    const w = wordTimes(c), out: Cue[] = []
    for (let i = 0; i < w.length; i += maxWords) { const g = w.slice(i, i + maxWords); out.push({ s: g[0].s, e: g[g.length - 1].e, text: g.map((x) => x.t).join(' '), words: g }) }
    return out
  })
}

export const CAPTION_STYLES: { id: string; name: string; words: number; s: Partial<TextStyle>; anim?: string }[] = [
  { id: 'classica', name: 'Clássica', words: 0, s: { font: 'Inter Variable', weight: 600, size: 46, shadow: 8 } },
  { id: 'destaque', name: 'Palavra em destaque', words: 4, s: { font: 'Montserrat Variable', weight: 900, size: 84, upper: true, strokeW: 10, highlight: '#ffd23e' }, anim: 'zoom' },
  { id: 'caixa', name: 'Caixa', words: 6, s: { font: 'Inter Variable', weight: 700, size: 56, boxOn: true, boxOpacity: 0.85, highlight: '#ff7a45' } },
  { id: 'impacto', name: 'Impacto', words: 2, s: { font: 'Anton', weight: 400, size: 130, upper: true, strokeW: 6, highlight: '#ff7a45' }, anim: 'elastic' },
  { id: 'cinema', name: 'Cinema', words: 0, s: { font: 'Playfair Display Variable', weight: 500, italic: true, size: 52, shadow: 10 } },
]

export function addCaptions(p: Project, cues: Cue[], styleId: string, offset = 0): Clip[] {
  const st = CAPTION_STYLES.find((x) => x.id === styleId) ?? CAPTION_STYLES[0]
  const { fps, width, height } = p.settings, k = Math.min(width, height) / 1080, vertical = height > width
  let tr = p.tracks.find((t) => t.name === 'Legendas' && !t.locked)
  if (tr) { const id = tr.id; p.clips = p.clips.filter((c) => c.trackId !== id) } else tr = addTrack(p, 'text', 'Legendas')
  const tid = tr.id
  let last = 0
  for (const c of chunk(cues, st.words)) {
    const start = Math.max(last, Math.round(c.s * fps) + offset), end = Math.max(start + 2, Math.round(c.e * fps) + offset)
    last = end
    const px = (v: number) => v * k
    p.clips.push(newClip('text', {
      trackId: tid, name: c.text.slice(0, 40), start, dur: end - start, tag: 'legenda',
      text: { ...defText(c.text), ...st.s, size: px(st.s.size ?? 50), strokeW: px(st.s.strokeW ?? 0), shadow: px(st.s.shadow ?? 0), boxPad: px(20), boxRadius: px(12), words: wordTimes(c).map((w) => ({ t: w.t, s: Math.round(w.s * fps) + offset - start, e: Math.round(w.e * fps) + offset - start })) },
      ...(st.anim ? { animIn: { ...defAnim(st.anim), dur: Math.min(st.anim === 'elastic' ? 12 : 5, end - start), intensity: 0.4 } } : {}),
    }))
    p.clips[p.clips.length - 1].t.y = height * (vertical ? 0.22 : 0.38)
  }
  return p.clips.filter((c) => c.trackId === tid)
}
export function cuesFromProject(p: Project): Cue[] {
  const t = p.tracks.find((x) => x.name === 'Legendas')
  return p.clips.filter((c) => c.type === 'text' && (c.tag === 'legenda' || c.trackId === t?.id)).sort((a, b) => a.start - b.start)
    .map((c) => ({ s: c.start / p.settings.fps, e: (c.start + c.dur) / p.settings.fps, text: c.text!.content }))
}
