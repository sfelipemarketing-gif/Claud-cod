import { clipEnd, getMedia, type Clip } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { animPreset, clipState } from '../core/anim.ts'
import { act, addToProject, api2, attempt, edit, frame, get, onMedia, replace, selected, services, set, toast, type MenuItem } from './store.ts'
import { cmd } from '../core/commands.ts'

/** converte a animação predefinida em keyframes individuais e editáveis */
export function bake(c: Clip, w: number, h: number, fps: number) {
  const size = Math.min(w, h)
  for (const k of ['animIn', 'animOut'] as const) {
    const a = c[k]; if (!a) continue
    a.unit = 'all'; if (animPreset(a.preset).textOnly && a.preset === 'typewriter') a.preset = 'fade'
    const off = k === 'animIn' ? 0 : c.dur - a.dur, n = Math.min(12, Math.max(2, Math.ceil(a.dur / 3))), only = { ...c, animIn: k === 'animIn' ? a : undefined, animOut: k === 'animOut' ? a : undefined, animLoop: undefined } as Clip
    const props: [string, (s: ReturnType<typeof clipState>) => number, number][] = [['t.x', (s) => c.t.x + s.x, 0.5], ['t.y', (s) => c.t.y + s.y, 0.5], ['t.scale', (s) => c.t.scale * s.scale, 0.001], ['t.rot', (s) => c.t.rot + s.rot, 0.05], ['t.rotX', (s) => c.t.rotX + s.rotX, 0.05], ['t.rotY', (s) => c.t.rotY + s.rotY, 0.05], ['t.opacity', (s) => c.t.opacity * s.opacity, 0.003], ['t.blur', (s) => c.t.blur + s.blur, 0.05]]
    for (const [path, f, eps] of props) {
      if (c.anim[path]?.length && k === 'animIn') continue
      const v = Array.from({ length: n + 1 }, (_, i) => { const lf = Math.round(off + (a.dur * i) / n); return [lf, f(clipState(only, Math.min(lf, c.dur - 0.01), size, fps))] as const })
      if (Math.max(...v.map((q) => q[1])) - Math.min(...v.map((q) => q[1])) > eps) for (const [lf, q] of v) O.setKeyframe(c, path, lf, +q.toFixed(4), 'linear')
    }
    c[k] = undefined
  }
}
const run = (name: string, args: object, label: string) => attempt(async () => {
  const s = get(), p = structuredClone(s.p!); set({ busy: label })
  try { const warn: string[] = [], m = await cmd(name).run(args, { p, svc: services(), sel: s.sel, selMedia: s.selMedia, playhead: Math.floor(frame()), warn: (w) => warn.push(w) }); set({ busy: null }); replace(p, label); toast(m.split('\n')[0].replace(/:$/, ''), 'ok'); warn.forEach((w) => toast(w)) } finally { set({ busy: null }) }
})
export const runCmd = run
export function clipMenu(): MenuItem[] {
  const s = get(), cs = selected(s), c = cs[0], p = s.p!; if (!c) return trackMenu()
  const m = getMedia(p, c.mediaId), f = Math.floor(frame()), over = cs.some((q) => q.start < f && clipEnd(q) > f), vid = c.type === 'video', aud = c.type === 'audio' || (vid && !!m?.hasAudio), one = cs.length === 1
  return [
    { label: 'Dividir no cursor', key: 'S', off: !over, run: act.split }, { label: 'Copiar', key: 'Ctrl C', run: act.copy }, { label: 'Duplicar', key: 'Ctrl D', run: act.duplicate }, { label: 'Colar no cursor', key: 'Ctrl V', off: !s.clip.length, run: act.paste }, { label: '', sep: true },
    { label: c.enabled ? 'Desativar' : 'Ativar', key: 'E', run: () => edit('Ativar ou desativar', (d) => { for (const q of d.clips) if (s.sel.includes(q.id)) q.enabled = !c.enabled }) },
    { label: 'Agrupar', key: 'Ctrl G', off: cs.length < 2, run: act.group }, { label: 'Desagrupar', key: 'Ctrl Shift G', off: !cs.some((q) => q.groupId), run: act.ungroup }, { label: '', sep: true },
    ...(vid && aud ? [{ label: 'Separar áudio', off: c.audio.muted, run: () => edit('Separar áudio', (d) => { for (const q of cs) O.detachAudio(d, q.id) }) }] : []),
    ...(vid ? [{ label: 'Separar cenas', run: () => void run('splitScenes', { ids: s.sel }, 'Separar cenas') }, { label: 'Reenquadrar no assunto', run: () => void run('autoReframe', { ids: s.sel }, 'Reenquadrar') }, { label: 'Match cut com o outro clipe', off: cs.length !== 2, run: () => void run('matchCut', {}, 'Match cut') },
      { label: 'Congelar quadro no cursor', off: !over || !one, run: () => void freezeFrame(c) }, { label: 'Estabilizar', run: () => void run('derive', { op: 'estabilizar' }, 'Estabilizar') }] : []),
    ...(aud ? [{ label: 'Cortar silêncios', run: () => void run('removeSilence', { ids: s.sel }, 'Cortar silêncios') }] : []), ...(vid || c.type === 'audio' ? [{ label: 'Reverter', run: () => void run('derive', { op: 'reverso' }, 'Reverter') }] : []),
    { label: 'Converter animação em keyframes', off: !cs.some((q) => q.animIn || q.animOut), run: () => edit('Animação em keyframes', (d) => { for (const q of d.clips) if (s.sel.includes(q.id)) bake(q, d.settings.width, d.settings.height, d.settings.fps) }) },
    { label: '', sep: true }, { label: 'Excluir', key: 'Del', danger: true, run: () => act.remove() }, { label: 'Excluir e fechar espaço', key: 'Shift Del', danger: true, run: () => act.remove(true) },
  ]
}
async function freezeFrame(c: Clip) {
  const fps = get().p!.settings.fps, f = Math.floor(frame()), m = await attempt(() => api2(`media/${c.mediaId}/derive`, { op: 'congelar', from: c.in + ((f - c.start) / fps) * c.speed, dur: 1 })); if (!m) return
  onMedia(m); addToProject([m])
  edit('Congelar quadro', (p) => { O.splitAt(p, c.id, f); const d = Math.round(fps * 1.5); for (const q of p.clips) if (q.trackId === c.trackId && q.start >= f) q.start += d; const n = O.placeMedia(p, m.id, f, c.trackId, { dur: d, name: 'Quadro congelado' }); if (n) { n.t = structuredClone(JSON.parse(JSON.stringify(c.t))); n.fit = c.fit; if (c.grade) n.grade = JSON.parse(JSON.stringify(c.grade)) } });
}
export function trackMenu(tid?: string): MenuItem[] {
  const p = get().p!, t = p.tracks.find((q) => q.id === tid), add = (k: 'video' | 'graphic' | 'text' | 'effect' | 'audio', n: string): MenuItem => ({ label: 'Nova trilha de ' + n, run: () => edit('Nova trilha', (d) => void O.addTrack(d, k)) }), ed = (l: string, fn: (d: typeof p) => void) => () => edit(l, fn)
  return [
    { label: 'Colar no cursor', key: 'Ctrl V', off: !get().clip.length, run: act.paste }, { label: 'Selecionar tudo', key: 'Ctrl A', run: act.all }, { label: 'Marcador no cursor', key: 'M', run: act.marker },
    ...(t ? [{ label: '', sep: true }, { label: 'Fechar espaços desta trilha', off: t.locked, run: ed('Fechar espaços', (d) => O.closeGaps(d, t.id)) }, { label: 'Selecionar clipes da trilha', run: () => set({ sel: p.clips.filter((c) => c.trackId === t.id).map((c) => c.id) }) }, { label: 'Renomear trilha…', run: () => set({ dialog: { k: 'trilha', a: t.id } }) }, { label: 'Mover para cima', run: ed('Mover trilha', (d) => O.moveTrack(d, t.id, -1)) }, { label: 'Mover para baixo', run: ed('Mover trilha', (d) => O.moveTrack(d, t.id, 1)) }, { label: 'Excluir trilha', danger: true, off: t.locked, run: () => { const n = p.clips.filter((c) => c.trackId === t.id).length; edit('Excluir trilha', (d) => O.removeTrack(d, t.id)); if (n) toast(`Trilha excluída com ${n} clipe(s). Ctrl Z desfaz.`) } }] : []),
    { label: '', sep: true }, add('video', 'vídeo'), add('graphic', 'gráficos'), add('text', 'texto'), add('effect', 'efeitos'), add('audio', 'áudio'),
  ]
}

