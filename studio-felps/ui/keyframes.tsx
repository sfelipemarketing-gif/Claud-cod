/** Editor de keyframes e curvas de velocidade. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EASES, SHORT, sample } from '../core/anim.ts'
import { effectDef } from '../core/effects.ts'
import { timecode, type Clip, type Keyframe } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { Btn, Empty, Num, menuAt, menuUnder } from './kit.tsx'
import { commitLive, frame, live, liveBase, seek, upd, useFrame, useP, useS } from './store.ts'
import { EaseSel, useTab } from './inspector.tsx'

const G: Record<string, string> = { exposure: 'Exposição', contrast: 'Contraste', highlights: 'Realces', shadows: 'Sombras', whites: 'Brancos', blacks: 'Pretos', temperature: 'Temperatura', tint: 'Tonalidade', saturation: 'Saturação', vibrance: 'Vibração', hue: 'Matiz', vignette: 'Vinheta', vignetteSoft: 'Suavidade da vinheta', lutMix: 'LUT', w: 'Largura', h: 'Altura', x: 'X', y: 'Y', rot: 'Rotação', feather: 'Suavização', opacity: 'Opacidade' }
export function pathName(c: Clip, path: string) {
  const s = path.split('.')
  if (s[0] === 't') return SHORT[s[1]] ?? s[1]
  if (s[0] === 'grade') return G[s[1]] ?? s[1]
  if (s[0] === 'fx') { const e = c.fx.find((x) => x.id === s[1]), d = e && effectDef(e.type); return d ? `${d.name}: ${s[2] === 'mix' ? 'Mistura' : d.params.find((p) => p.k === s[2])?.n}` : path }
  if (s[0] === 'mask') return `Máscara ${c.masks.findIndex((m) => m.id === s[1]) + 1}: ${G[s[2]] ?? s[2]}`
  return ({ 'audio.gain': 'Volume', 'text.size': 'Tamanho do texto', 'text.tracking': 'Entre letras', 'text.leading': 'Entre linhas', 'shape.w': 'Largura da forma', 'shape.h': 'Altura da forma', 'shape.strokeW': 'Traço', 'shape.radius': 'Cantos', 'shape.inner': 'Miolo', 'shape.trimStart': 'Traço de', 'shape.trimEnd': 'Traço até', 'shape.progress': 'Progresso' } as Record<string, string>)[path] ?? path
}
const addable = (c: Clip) => [...(c.type === 'audio' ? [] : ['t.x', 't.y', 't.z', 't.scale', 't.scaleX', 't.scaleY', 't.rot', 't.rotX', 't.rotY', 't.opacity', 't.blur']), ...(c.text ? ['text.size', 'text.tracking'] : []), ...(c.shape ? ['shape.w', 'shape.h', 'shape.trimEnd', 'shape.progress'] : []), ...(c.type === 'audio' || c.type === 'video' ? ['audio.gain'] : []), ...(c.grade ? ['exposure', 'contrast', 'saturation', 'temperature', 'hue'].map((k) => 'grade.' + k) : [])]

export function KeyframeDock() {
  const w = useS((s) => s.size.dock), sel = useS((s) => s.sel), clips = useP((p) => p.clips), c = clips.find((q) => q.id === sel[0]), path = useTab((s) => s.kf), paths = c ? Object.keys(c.anim).filter((k) => c.anim[k].length) : [], cur = path && c && (c.anim[path]?.length || addable(c).includes(path)) ? path : paths[0]
  return <section className="dock" style={{ width: w }} aria-label="Keyframes"><div className="ph" style={{ height: 36, display: 'flex', alignItems: 'center', padding: '0 8px 0 12px', gap: 6 }}><h3>Keyframes</h3>{c && <Btn icon="plus" onClick={(e) => menuUnder(e.currentTarget, addable(c).map((k) => ({ label: pathName(c, k), on: paths.includes(k), run: () => { useTab.setState({ kf: k }); upd(c.id, 'Keyframe', (q) => O.setKeyframe(q, k, Math.max(0, Math.min(q.dur - 1, Math.floor(frame()) - q.start)))) } })))}>Propriedade</Btn>}</div>
    {!c ? <Empty icon="key">Selecione um clipe para animar suas propriedades.</Empty> : <div className="kf"><div className="pl">{paths.map((k) => <button key={k} type="button" className={k === cur ? 'on' : ''} onClick={() => useTab.setState({ kf: k })} onContextMenu={(e) => menuAt(e, [{ label: 'Remover toda a animação', danger: true, run: () => upd(c.id, 'Remover animação', (q) => { const v = sample(q.anim[k], Math.floor(frame()) - q.start); for (const f of q.anim[k].map((z) => z.f)) O.removeKeyframe(q, k, f); if (Number.isFinite(v)) delete q.anim[k] }) }])}><i />{pathName(c, k)}</button>)}{!paths.length && <p className="note" style={{ paddingTop: 10 }}>Nenhuma propriedade animada.</p>}</div>{cur && c.anim[cur]?.length ? <Graph key={c.id + cur} c={c} path={cur} /> : <Empty icon="key">Adicione uma propriedade ou clique no losango do inspetor.</Empty>}</div>}
  </section>
}
const PAD = { l: 46, r: 16, t: 34, b: 20 }
function Graph({ c, path }: { c: Clip; path: string }) {
  const ks = c.anim[path], fps = useP((p) => p.settings.fps), box = useRef<HTMLDivElement>(null), [sz, setSz] = useState({ w: 300, h: 160 }), [si, setSi] = useState<number | null>(null), dr = useRef<any>(null), f = useFrame((s) => Math.floor(s.f)) - c.start
  useLayoutEffect(() => { const r = new ResizeObserver(() => box.current && setSz({ w: box.current.clientWidth, h: box.current.clientHeight })); r.observe(box.current!); return () => r.disconnect() }, [])
  const rng = useMemo(() => { const s = Array.from({ length: 120 }, (_, i) => sample(ks, (i / 119) * c.dur)).concat(ks.map((k) => k.v)); let a = Math.min(...s), b = Math.max(...s); if (b - a < 1e-4) { const d = Math.max(0.1, Math.abs(a) * 0.2); a -= d; b += d } const m = (b - a) * 0.1; return [a - m, b + m] }, [ks, c.dur]), R = dr.current?.rng ?? rng
  const X = (x: number) => PAD.l + (x / Math.max(1, c.dur)) * (sz.w - PAD.l - PAD.r), Y = (v: number) => sz.h - PAD.b - ((v - R[0]) / (R[1] - R[0])) * (sz.h - PAD.t - PAD.b), iX = (x: number) => ((x - PAD.l) / (sz.w - PAD.l - PAD.r)) * c.dur, iY = (y: number) => R[0] + ((sz.h - PAD.b - y) / (sz.h - PAD.t - PAD.b)) * (R[1] - R[0])
  const d = Array.from({ length: 241 }, (_, i) => { const q = (i / 240) * c.dur; return `${i ? 'L' : 'M'}${X(q).toFixed(1)},${Y(sample(ks, q)).toFixed(1)}` }).join(''), k = si != null ? ks[si] : undefined, fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)).replace('.', ',')
  const pos = (e: React.PointerEvent | React.MouseEvent) => { const b = box.current!.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
  const setE = (i: number, e: Keyframe['e']) => upd(c.id, 'Curva de velocidade', (q) => { q.anim[path][i].e = e }, 'ez' + i)
  const bz = (e: Keyframe['e']): [number, number, number, number] => (Array.isArray(e) ? e : EASES[e]?.b ?? [0.33, 0, 0.67, 1])
  const move = (e: React.PointerEvent) => {
    const g = dr.current; if (!g) return; const [x, y] = pos(e)
    if (g.i != null) { g.moved = true; const base = liveBase().clips.find((q) => q.id === c.id)!.anim[path], lo = g.i ? base[g.i - 1].f + 1 : 0, hi = g.i < base.length - 1 ? base[g.i + 1].f - 1 : c.dur - 1, nf = Math.round(Math.min(hi, Math.max(lo, e.shiftKey ? base[g.i].f : iX(x)))), nv = iY(y); live((p) => { const z = p.clips.find((q) => q.id === c.id)!.anim[path][g.i]; z.f = nf; z.v = +nv.toFixed(4) }) }
    else if (g.h != null) { const a = ks[g.k], b = ks[g.k + 1], px = Math.min(1, Math.max(0, (iX(x) - a.f) / (b.f - a.f))), py = b.v === a.v ? 0 : (iY(y) - a.v) / (b.v - a.v); g.moved = true; live((p) => { const z = p.clips.find((q) => q.id === c.id)!.anim[path][g.k], w = [...bz(g.e)] as [number, number, number, number]; w[g.h * 2] = +px.toFixed(3); w[g.h * 2 + 1] = +Math.min(2, Math.max(-1, py)).toFixed(3); g.e = w; z.e = w }) }
    else if (g.seek) seek(c.start + Math.min(c.dur - 1, Math.max(0, Math.round(iX(x)))))
  }
  return <div className="gr" ref={box}>
    <div style={{ position: 'absolute', zIndex: 2, left: 8, right: 8, top: 4, display: 'flex', gap: 6, alignItems: 'center' }}>{k ? <><Num label="Valor do keyframe" v={k.v} step={0.01} dec={2} on={(v) => upd(c.id, 'Valor do keyframe', (q) => { q.anim[path][si!].v = v }, 'kv')} w={74} /><span style={{ width: 150 }}><EaseSel v={Array.isArray(k.e) ? 'Personalizada' : k.e} on={(v) => v !== 'Personalizada' && setE(si!, v)} /></span><Btn onClick={() => setE(si!, bz(k.e))} disabled={si === ks.length - 1} tip="Mostra alças para desenhar a curva até o próximo keyframe">Editar curva</Btn><span style={{ flex: 1 }} /><Btn icon="trash" tip="Remover keyframe" onClick={() => { upd(c.id, 'Remover keyframe', (q) => O.removeKeyframe(q, path, k.f)); setSi(null) }} /></> : <span className="note in">Arraste os pontos. Duplo clique cria um keyframe.</span>}</div>
    <svg onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setSi(null); dr.current = { seek: true }; move(e) }} onPointerMove={move} onPointerUp={() => { const g = dr.current; dr.current = null; if (g?.moved) commitLive(g.i != null ? 'Mover keyframe' : 'Curva de velocidade') }} onDoubleClick={(e) => { const [x, y] = pos(e), nf = Math.round(Math.min(c.dur - 1, Math.max(0, iX(x)))); upd(c.id, 'Keyframe', (q) => O.setKeyframe(q, path, nf, iY(y))) }} aria-label={'Curva de ' + pathName(c, path)}>
      {[0, 0.5, 1].map((t) => { const v = R[0] + (R[1] - R[0]) * (0.08 + t * 0.84); return <g key={t}><line x1={PAD.l} x2={sz.w - PAD.r} y1={Y(v)} y2={Y(v)} stroke="#22252c" /><text x={PAD.l - 6} y={Y(v) + 4} textAnchor="end" fill="#878b95" fontSize="10.5">{fmt(v)}</text></g> })}
      <text x={PAD.l} y={sz.h - 5} fill="#878b95" fontSize="10.5">{timecode(c.start, fps)}</text><text x={sz.w - PAD.r} y={sz.h - 5} textAnchor="end" fill="#878b95" fontSize="10.5">{timecode(c.start + c.dur, fps)}</text>
      <path d={d} fill="none" stroke="#ffc857" strokeWidth="2" />{f >= 0 && f <= c.dur && <line x1={X(f)} x2={X(f)} y1={PAD.t - 6} y2={sz.h - PAD.b} stroke="#ff7a45" />}
      {k && si! < ks.length - 1 && Array.isArray(k.e) && [0, 1].map((h) => { const a = ks[si!], b = ks[si! + 1], e = k.e as number[], px = X(a.f + (b.f - a.f) * e[h * 2]), py = Y(a.v + (b.v - a.v) * e[h * 2 + 1]), o = h ? b : a; return <g key={h}><line x1={X(o.f)} y1={Y(o.v)} x2={px} y2={py} stroke="#7ce0ff" /><circle cx={px} cy={py} r="5" fill="#7ce0ff" style={{ cursor: 'move' }} onPointerDown={(ev) => { ev.stopPropagation(); ev.currentTarget.ownerSVGElement!.setPointerCapture(ev.pointerId); dr.current = { h, k: si, e: k.e, rng: R } }} /></g> })}
      {ks.map((q, i) => <rect key={i} x={X(q.f) - 5} y={Y(q.v) - 5} width="10" height="10" transform={`rotate(45 ${X(q.f)} ${Y(q.v)})`} fill={i === si ? '#fff' : '#ffc857'} stroke="#0d0e11" style={{ cursor: 'move' }} onPointerDown={(e) => { if (e.button) return; e.stopPropagation(); e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId); setSi(i); dr.current = { i, rng: R }; seek(c.start + q.f) }} onContextMenu={(e) => { setSi(i); menuAt(e, [...Object.entries(EASES).map(([n, z]) => ({ label: z.name, on: q.e === n, run: () => setE(i, n) })), { label: '', sep: true }, { label: 'Remover keyframe', danger: true, run: () => { upd(c.id, 'Remover keyframe', (z) => O.removeKeyframe(z, path, q.f)); setSi(null) } }]) }} />)}
    </svg></div>
}

