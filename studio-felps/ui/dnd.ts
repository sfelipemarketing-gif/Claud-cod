/** Itens criáveis: arrastados para a timeline ou inseridos com duplo clique. */
import { defShape, defText, newClip, type Clip, type ShapeStyle, type TextStyle } from '../core/model.ts'
import { TRANSITIONS, effectDef, newEffect } from '../core/effects.ts'
import { animPreset } from '../core/anim.ts'
import { defAnim } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { edit, frame, get, selected, set, toast } from './store.ts'

export interface Item { dur?: number; media?: string[]; sound?: string; effect?: string; transition?: string; text?: { s: Partial<TextStyle>; anim?: string; out?: string; y?: number; name: string }; shape?: Partial<ShapeStyle> & { kind: ShapeStyle['kind'] }; layer?: 'adjustment' | 'camera' }
export const DND: { cur: Item | null } = { cur: null }
export const drag = (it: Item) => ({ draggable: true, onDragStart: (e: React.DragEvent) => { DND.cur = it; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', 'felps') }, onDragEnd: () => { DND.cur = null } })

export function makeItem(it: Item, onClip?: string, at = Math.floor(frame()), trackId?: string) {
  const s = get(), fps = s.p!.settings.fps, k = Math.min(s.p!.settings.width, s.p!.settings.height) / 1080
  if (it.effect) {
    const ids = onClip ? [onClip] : selected().filter((c) => c.type !== 'audio').map((c) => c.id), d = effectDef(it.effect)!
    if (!ids.length) return toast('Selecione um clipe de imagem para aplicar o efeito.')
    edit(d.name, (p) => { for (const c of p.clips) if (ids.includes(c.id)) c.fx.push(newEffect(d.id)) }); set({ sel: ids }); return
  }
  if (it.transition) {
    const d = TRANSITIONS.find((t) => t.id === it.transition)!, cs = onClip ? s.p!.clips.filter((c) => c.id === onClip) : selected().filter((c) => c.type !== 'audio'), go = cs.length > 1 ? cs.filter((c) => { const q = O.previous(s.p!, c); return q && cs.some((z) => z.id === q.id) }) : cs
    if (!go.length) return toast(cs.length ? 'Os clipes selecionados não estão encostados.' : 'Selecione o clipe que entra, ou os dois clipes vizinhos.')
    edit(d.name, (p) => { for (const c of go) O.setTransition(p, c.id, { type: d.id, dur: Math.round(d.dur * fps), intensity: 1, dir: 'left' }) }); return
  }
  let c: Clip
  if (it.text) { const t = it.text, st = { ...defText(t.name), ...t.s }; c = newClip('text', { name: t.name, dur: fps * 4, tag: 'titulo', text: { ...st, size: st.size * k, strokeW: st.strokeW * k, shadow: st.shadow * k, boxPad: st.boxPad * k, boxRadius: st.boxRadius * k } }); c.t.y = (t.y ?? 0) * s.p!.settings.height; const mk = (id?: string) => { if (!id) return undefined; const a = animPreset(id); return { ...defAnim(id), dur: Math.round(((a.dur ?? 15) * fps) / 30), unit: a.unit ?? 'all', ease: a.ease ?? 'saida' } as Clip['animIn'] }; c.animIn = mk(t.anim); c.animOut = mk(t.out) }
  else if (it.shape) { const d = { ...defShape(it.shape.kind), ...it.shape }; c = newClip('shape', { name: 'Forma', dur: fps * 4, shape: { ...d, w: d.w * k, h: d.h * k, strokeW: d.strokeW * k, radius: d.radius * k } }) }
  else c = newClip(it.layer!, { name: it.layer === 'camera' ? 'Câmera' : 'Camada de ajuste', dur: fps * 5 })
  c.start = at; let id = ''
  edit('Inserir ' + c.name.toLowerCase(), (p) => { const kind = O.kindFor(c.type), t = trackId ? O.track(p, trackId) : undefined, ok = t && O.compatible(c, t) && !t.locked; id = O.placeClip(p, c, ok ? trackId : O.freeTrack(p, kind, c.start, c.dur).id).id }); set({ sel: [id] })
}
