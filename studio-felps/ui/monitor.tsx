import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { Player } from '../engine/player.ts'
import { Compositor } from '../engine/compositor.ts'
import { projectDuration, timecode, type Clip, type Project } from '../core/model.ts'
import { setStatic } from '../core/anim.ts'
import * as O from '../core/ops.ts'
import { Btn, Icon, Select, menuAt } from './kit.tsx'
import { act, commitLive, fail, frame, get, live, liveBase, localFrame, player, seek, set, useFrame, useP, useS, valueNow } from './store.ts'
import { clipMenu } from './menus.ts'
import { create } from 'zustand'

/** projeto alternativo mostrado sem aplicar (pré-visualização de efeitos) e ferramenta de rastreamento */
export const usePrev = create<{ p: Project | null; track: null | ((r: { x: number; y: number; w: number; h: number }) => void) }>(() => ({ p: null, track: null }))
type Q = { pts: [number, number][]; center: [number, number]; layer: [number, number][] } | null
const inside = (p: [number, number][], x: number, y: number) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r }
const write = (c: Clip, path: string, v: number) => { if (c.anim[path]?.length) O.setKeyframe(c, path, localFrame(c), v); else setStatic(c, path, v) }

export function Monitor() {
  const cv = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null)
  const W = useP((p) => p.settings.width), H = useP((p) => p.settings.height), view = useS((s) => s.view), playing = useS((s) => s.playing), empty = useP((p) => !p.clips.length), sel = useS((s) => s.sel)
  const [box, setBox] = useState({ x: 0, y: 0, w: 640, h: 360 }), slow = useRef(1), [err, setErr] = useState('')
  const size = useCallback(() => {
    const pl = player.cur; if (!pl) return
    const k = view.res || Math.min(1, (box.w * devicePixelRatio) / W) * slow.current; pl.setSize(W * k, H * k)
  }, [view.res, box.w, W, H])
  useLayoutEffect(() => {
    let pl: Player
    try { pl = new Player(cv.current!) } catch (e) { setErr((e as Error).message); return }
    player.cur = pl; pl.frame = frame()
    let last = 0
    pl.onFrame = (f) => {
      if (Math.floor(f) !== Math.floor(useFrame.getState().f)) useFrame.setState({ f })
      // reprodução pesada: reduz a resolução automaticamente e restaura na pausa
      const t = performance.now(); if (pl.playing && !get().view.res && pl.drawMs > 26 && slow.current > 0.3 && t - last > 700) { last = t; slow.current *= 0.7; sizeRef.current() }
    }
    pl.onState = (playing) => { set({ playing }); if (!playing) { slow.current = 1; sizeRef.current() } }
    let said = ''; pl.onError = (m) => { if (m !== said) { said = m; fail(new Error(m)) } }
    cv.current!.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pl.pause(); setErr('A placa de vídeo reiniciou. Recarregue a página para continuar; o projeto está salvo.') })
    const put = () => { const p = usePrev.getState().p ?? get().p; if (p && p !== pl.project) pl.setProject(p) }
    put(); const u1 = useS.subscribe(put), u2 = usePrev.subscribe(put)
    return () => { u1(); u2(); pl.pause(); pl.dispose(); player.cur = null }
  }, [])
  const sizeRef = useRef(size); sizeRef.current = size
  useEffect(size, [size])
  useEffect(() => { const pl = player.cur; if (!pl) return; pl.opts = { split: view.split ?? undefined, showMask: view.mask && sel.length === 1 ? sel[0] : undefined }; pl.redraw() }, [view.split, view.mask, sel])
  useLayoutEffect(() => {
    const el = stage.current!, f = () => { const a = el.clientWidth - 24, b = el.clientHeight - 24, k = Math.max(0.01, Math.min(a / W, b / H)); setBox({ w: W * k, h: H * k, x: (el.clientWidth - W * k) / 2, y: (el.clientHeight - H * k) / 2 }) }
    f(); const r = new ResizeObserver(f); r.observe(el); return () => r.disconnect()
  }, [W, H])
  return <div className="mon" ref={root} id="monitor">
    <div className="stage" ref={stage} onPointerDown={(e) => { if (e.target === stage.current) set({ sel: [] }) }}>
      <div className="fit" style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
        <canvas ref={cv} aria-label="Monitor de visualização" />
        {!playing && <Overlay k={box.w / W} W={W} H={H} />}
        <Guides W={W} H={H} />
        {view.split != null && <SplitBar />}
      </div>
      {empty && !err && <div className="hint"><div className="empty"><Icon n="film" s={28} /><p>A timeline está vazia. Arraste uma mídia para baixo ou peça uma montagem ao Assistente.</p></div></div>}
      {err && <div className="hint"><div className="empty"><Icon n="info" s={28} /><p>{err}</p><Btn kind="solid" onClick={() => location.reload()}>Recarregar</Btn></div></div>}
    </div>
    <Transport root={root} />
  </div>
}

function SplitBar() {
  const v = useS((s) => s.view.split)!
  return <svg className="ov" style={{ pointerEvents: 'none' }}><line x1={v * 100 + '%'} x2={v * 100 + '%'} y1="0" y2="100%" stroke="#fff" strokeWidth="1.5" /><text x={v * 100 + '%'} dx="-8" y="20" textAnchor="end" fill="#fff" fontSize="12">Antes</text><text x={v * 100 + '%'} dx="8" y="20" fill="#fff" fontSize="12">Depois</text>
    <rect x={v * 100 + '%'} width="16" height="100%" transform="translate(-8 0)" fill="transparent" style={{ pointerEvents: 'auto', cursor: 'ew-resize' }} onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={(e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const b = e.currentTarget.ownerSVGElement!.getBoundingClientRect(); set((s) => ({ view: { ...s.view, split: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) } })) }} /></svg>
}
function Guides({ W, H }: { W: number; H: number }) {
  const v = useS((s) => s.view); if (!v.guides && !v.safe) return null
  const L = (p: object) => <line stroke="#fff" strokeOpacity=".55" strokeWidth="1" vectorEffect="non-scaling-stroke" {...p} />
  const vert = H > W
  return <svg className="ov" viewBox={`0 0 ${W} ${H}`} style={{ pointerEvents: 'none' }}>
    {v.guides && <>{[1, 2].map((i) => <g key={i}>{L({ x1: (W * i) / 3, x2: (W * i) / 3, y1: 0, y2: H })}{L({ y1: (H * i) / 3, y2: (H * i) / 3, x1: 0, x2: W })}</g>)}{L({ x1: W / 2 - 20, x2: W / 2 + 20, y1: H / 2, y2: H / 2 })}{L({ x1: W / 2, x2: W / 2, y1: H / 2 - 20, y2: H / 2 + 20 })}</>}
    {v.safe && <>{[0.05, 0.1].map((m) => <rect key={m} x={W * m} y={H * m} width={W * (1 - 2 * m)} height={H * (1 - 2 * m)} fill="none" stroke="#fff" strokeOpacity=".6" strokeDasharray={m > 0.06 ? '6 5' : undefined} vectorEffect="non-scaling-stroke" />)}{vert && <path d={`M0 ${H * 0.8}H${W * 0.84}V${H * 0.42}H${W}V${H}H0zM0 0H${W}V${H * 0.1}H0z`} fill="#ff7a45" fillOpacity=".18"><title>Área coberta pela interface de Reels, TikTok e Shorts (aproximada)</title></path>}</>}
  </svg>
}

function Overlay({ k, W, H }: { k: number; W: number; H: number }) {
  const p = useS((s) => s.p)!, sel = useS((s) => s.sel), f = useFrame((s) => Math.floor(s.f)), on = useS((s) => s.view.handles), track = usePrev((s) => s.track), [q, setQ] = useState<Record<string, Q>>({}), [g, setG] = useState<{ x?: boolean; y?: boolean }>({}), svg = useRef<SVGSVGElement>(null), dr = useRef<any>(null), [rect, setRect] = useState<any>(null)
  useEffect(() => { let a = requestAnimationFrame(() => { a = requestAnimationFrame(() => { const pl = player.cur, o: Record<string, Q> = {}; if (pl) for (const c of p.clips) if (sel.includes(c.id) && c.start <= f && c.start + c.dur > f && c.type !== 'audio' && c.type !== 'camera') o[c.id] = pl.comp.quad(p, c, f); setQ(o) }) }); return () => cancelAnimationFrame(a) }, [p, sel, f])
  const pt = (e: PE | React.MouseEvent) => { const b = svg.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * H] as [number, number] }
  const hit = (x: number, y: number) => { const pl = player.cur; if (!pl) return; for (const { c } of [...Compositor.active(get().p!, f)].reverse()) { if (c.type === 'adjustment') continue; const u = pl.comp.quad(get().p!, c, f); if (u && inside(u.pts, x, y)) return c } }
  const start = (e: PE, mode: string, extra: object = {}) => { e.stopPropagation(); svg.current!.setPointerCapture(e.pointerId); dr.current = { mode, at: pt(e), moved: false, ...extra } }
  const down = (e: PE) => {
    if (e.button) return
    const [x, y] = pt(e)
    if (track) { start(e, 'rect'); return }
    const cur = Object.entries(q).find(([, u]) => u && inside(u.pts, x, y))?.[0], c = e.altKey || !cur ? hit(x, y)?.id : cur
    if (!c) { set({ sel: [] }); return }
    if (!get().sel.includes(c)) set({ sel: e.shiftKey ? [...get().sel, c] : [c] })
    const clip = get().p!.clips.find((z) => z.id === c)!; if (get().p!.tracks.find((t) => t.id === clip.trackId)?.locked) return
    start(e, 'move')
  }
  const move = (e: PE) => {
    const d = dr.current; if (!d) return
    const [x, y] = pt(e), dx = x - d.at[0], dy = y - d.at[1]; if (!d.moved && Math.hypot(dx, dy) * k < 3) return; d.moved = true
    if (d.mode === 'rect') return setRect({ x: Math.min(x, d.at[0]), y: Math.min(y, d.at[1]), w: Math.abs(dx), h: Math.abs(dy) })
    const ids = get().sel, b = liveBase(), v0 = (c: Clip, s: string) => valueNow(b.clips.find((z) => z.id === c.id)!, s)
    if (d.mode === 'move') {
      const one = ids.length === 1 && b.clips.find((c) => c.id === ids[0]); let mx = dx, my = dy; const sn = { x: false, y: false }
      if (one && get().snap) { const nx = valueNow(one, 't.x') + dx, ny = valueNow(one, 't.y') + dy; if (Math.abs(nx) * k < 7) { mx = -valueNow(one, 't.x'); sn.x = true } if (Math.abs(ny) * k < 7) { my = -valueNow(one, 't.y'); sn.y = true } }
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (my = 0) : (mx = 0)
      setG(sn); live((p) => { for (const c of p.clips) if (ids.includes(c.id)) { write(c, 't.x', Math.round(v0(c, 't.x') + mx)); write(c, 't.y', Math.round(v0(c, 't.y') + my)) } })
    } else if (d.mode === 'scale') { const r = Math.hypot(x - d.c[0], y - d.c[1]) / Math.max(1, Math.hypot(d.at[0] - d.c[0], d.at[1] - d.c[1])); live((p) => { for (const c of p.clips) if (c.id === d.id) write(c, 't.scale', +Math.max(0.01, v0(c, 't.scale') * r).toFixed(4)) }) }
    else if (d.mode === 'rot') { let a = ((Math.atan2(y - d.c[1], x - d.c[0]) - Math.atan2(d.at[1] - d.c[1], d.at[0] - d.c[0])) * 180) / Math.PI; live((p) => { for (const c of p.clips) if (c.id === d.id) { let r = v0(c, 't.rot') + a; if (e.shiftKey) r = Math.round(r / 15) * 15; write(c, 't.rot', +r.toFixed(1)) } }) }
    else { const u = uvAt(q[d.id]!.layer, x, y), u0 = uvAt(q[d.id]!.layer, ...(d.at as [number, number])); live((p) => { const c = p.clips.find((z) => z.id === d.id)!, m = c.masks.find((z) => z.id === d.m)!, b0 = b.clips.find((z) => z.id === d.id)!, m0 = b0.masks.find((z) => z.id === d.m)!; const val = (s: 'x' | 'y') => valueNow(b0, `mask.${d.m}.${s}`)
      if (d.mode === 'mmove') { write(c, `mask.${d.m}.x`, val('x') + u[0] - u0[0]); write(c, `mask.${d.m}.y`, val('y') + u[1] - u0[1]) } else if (d.mode === 'msize') { write(c, `mask.${d.m}.w`, Math.max(0.01, Math.abs(u[0] - val('x')) * 2)); write(c, `mask.${d.m}.h`, Math.max(0.01, Math.abs(u[1] - val('y')) * 2)) } else m.points![d.i] = [m0.points![d.i][0] + u[0] - u0[0], m0.points![d.i][1] + u[1] - u0[1]] }) }
  }
  const up = () => { const d = dr.current; dr.current = null; setG({}); if (!d) return; if (d.mode === 'rect') { if (rect && rect.w > 8 && rect.h > 8) track?.(rect); setRect(null); return } if (d.moved) commitLive(({ move: 'Mover no quadro', scale: 'Escala', rot: 'Rotação' } as Record<string, string>)[d.mode] ?? 'Máscara') }
  const r = 5 / k, one = sel.length === 1 ? p.clips.find((c) => c.id === sel[0]) : undefined
  return <svg ref={svg} className="ov" viewBox={`0 0 ${W} ${H}`} style={{ cursor: track ? 'crosshair' : 'default', touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => { const c = hit(...pt(e)); if (c) { if (!get().sel.includes(c.id)) set({ sel: [c.id] }); menuAt(e, clipMenu()) } else e.preventDefault() }} onDoubleClick={() => { const c = one; if (c?.type === 'text') (document.querySelector('#texto-conteudo') as HTMLTextAreaElement | null)?.focus() }}>
    <rect width={W} height={H} fill="transparent" />
    {g.x && <line x1={W / 2} x2={W / 2} y1={0} y2={H} stroke="#ffc857" vectorEffect="non-scaling-stroke" />}{g.y && <line y1={H / 2} y2={H / 2} x1={0} x2={W} stroke="#ffc857" vectorEffect="non-scaling-stroke" />}
    {rect && <rect {...{ x: rect.x, y: rect.y, width: rect.w, height: rect.h }} fill="#ffc85722" stroke="#ffc857" vectorEffect="non-scaling-stroke" />}
    {on && !track && Object.entries(q).map(([id, u]) => u && <g key={id}><polygon points={u.pts.map((a) => a.join()).join(' ')} fill="none" stroke="#ff7a45" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      {one && <>{u.pts.map((a, i) => <rect key={i} x={a[0] - r} y={a[1] - r} width={r * 2} height={r * 2} fill="#fff" stroke="#ff7a45" vectorEffect="non-scaling-stroke" style={{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }} onPointerDown={(e) => start(e, 'scale', { id, c: u.center })} />)}
        {(() => { const m = [(u.pts[0][0] + u.pts[1][0]) / 2, (u.pts[0][1] + u.pts[1][1]) / 2], l = Math.hypot(m[0] - u.center[0], m[1] - u.center[1]) || 1, up = m[1] - 26 / k > 0 ? 1 : -1, h = [m[0] + ((m[0] - u.center[0]) / l) * (22 / k) * up, m[1] + ((m[1] - u.center[1]) / l) * (22 / k) * up]; return <><line x1={m[0]} y1={m[1]} x2={h[0]} y2={h[1]} stroke="#ff7a45" vectorEffect="non-scaling-stroke" /><circle cx={h[0]} cy={h[1]} r={r * 1.1} fill="#fff" stroke="#ff7a45" vectorEffect="non-scaling-stroke" style={{ cursor: 'grab' }} onPointerDown={(e) => start(e, 'rot', { id, c: u.center })}><title>Girar</title></circle></> })()}</>}
      {one && one.masks.filter((m) => m.on).map((m) => { const v = (s: string) => valueNow(one, `mask.${m.id}.${s}`), x = v('x'), y = v('y'), w = v('w') / 2, h = v('h') / 2, a = (v('rot') * Math.PI) / 180, asp = quadAsp(u.layer), at = (dx: number, dy: number) => atUV(u.layer, x + (dx * asp * Math.cos(a) - dy * Math.sin(a)) / asp, y + dx * asp * Math.sin(a) + dy * Math.cos(a)), P = m.type === 'polygon' ? (m.points ?? []).map((z) => atUV(u.layer, z[0] + x - 0.5, z[1] + y - 0.5)) : m.type === 'rect' ? [at(-w, -h), at(w, -h), at(w, h), at(-w, h)] : Array.from({ length: 40 }, (_, i) => at(Math.cos((i / 20) * Math.PI) * w, Math.sin((i / 20) * Math.PI) * h)), c = atUV(u.layer, x, y), z = at(w, h)
        return <g key={m.id}><polygon points={P.map((q) => q.join()).join(' ')} fill="none" stroke="#7ce0ff" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" /><circle cx={c[0]} cy={c[1]} r={r} fill="#7ce0ff" style={{ cursor: 'move' }} onPointerDown={(e) => start(e, 'mmove', { id, m: m.id })}><title>Mover máscara</title></circle>{m.type === 'polygon' ? P.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={r * 0.9} fill="#fff" stroke="#7ce0ff" vectorEffect="non-scaling-stroke" style={{ cursor: 'move' }} onPointerDown={(e) => start(e, 'mpt', { id, m: m.id, i })} />) : <rect x={z[0] - r} y={z[1] - r} width={r * 2} height={r * 2} fill="#7ce0ff" style={{ cursor: 'nwse-resize' }} onPointerDown={(e) => start(e, 'msize', { id, m: m.id })}><title>Tamanho da máscara</title></rect>}</g> })}
    </g>)}
  </svg>
}
const quadAsp = (p: [number, number][]) => Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) / Math.max(1e-6, Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1]))
const atUV = (p: [number, number][], u: number, v: number): [number, number] => [0, 1].map((i) => p[0][i] * (1 - u) * (1 - v) + p[1][i] * u * (1 - v) + p[2][i] * u * v + p[3][i] * (1 - u) * v) as [number, number]
/** inverso aproximado (paralelogramo) — suficiente para arrastar alças */
function uvAt(p: [number, number][], x: number, y: number) { const a = p[1][0] - p[0][0], b = p[1][1] - p[0][1], c = p[3][0] - p[0][0], d = p[3][1] - p[0][1], D = a * d - b * c || 1, X = x - p[0][0], Y = y - p[0][1]; return [(X * d - Y * c) / D, (a * Y - b * X) / D] }

const Time = () => { const f = useFrame((s) => Math.floor(s.f)), fps = useP((p) => p.settings.fps), d = useP(projectDuration); return <span className="tc" data-testid="tempo">{timecode(f, fps)} <small>/ {timecode(d, fps)}</small></span> }
function Transport({ root }: { root: React.RefObject<HTMLDivElement | null> }) {
  const playing = useS((s) => s.playing), loop = useS((s) => s.loop), v = useS((s) => s.view), [rate, setRate] = useState('1'), sv = (q: Partial<typeof v>) => set((s) => ({ view: { ...s.view, ...q } }))
  useEffect(() => { if (player.cur) { player.cur.loop = loop } }, [loop])
  const go = (r = +rate) => { const pl = player.cur; if (!pl) return; if (pl.playing) pl.pause(); else void pl.play(r).catch(fail) }
  return <div className="trs">
    <div className="g"><Time /></div>
    <Btn icon="prev" tip="Início (Home)" onClick={() => seek(0)} /><Btn icon="back" tip="Quadro anterior (←)" onClick={() => { player.cur?.pause(); seek(frame() - 1) }} />
    <Btn icon={playing ? 'pause' : 'play'} kind="playb" tip={playing ? 'Pausar (espaço)' : 'Reproduzir (espaço)'} onClick={() => go()} />
    <Btn icon="fwd" tip="Próximo quadro (→)" onClick={() => { player.cur?.pause(); seek(Math.floor(frame()) + 1) }} /><Btn icon="next" tip="Fim (End)" onClick={() => seek(projectDuration(get().p!) - 1)} />
    <div className="g"><Btn icon="loop" tip="Repetir" on={loop} onClick={() => set({ loop: !loop })} />
      <Select label="Velocidade de reprodução" v={rate} opts={[['0.25', '0,25×'], ['0.5', '0,5×'], ['1', '1×'], ['1.5', '1,5×'], ['2', '2×'], ['4', '4×']]} on={(r) => { setRate(r); if (player.cur?.playing) { player.cur.pause(); go(+r) } }} />
      <Select label="Resolução da pré-visualização" v={String(v.res)} opts={[['0', 'Auto'], ['1', '100%'], ['0.5', '50%'], ['0.25', '25%']]} on={(r) => sv({ res: +r })} />
      <Btn icon="compare" tip="Comparar antes e depois" on={v.split != null} onClick={() => sv({ split: v.split == null ? 0.5 : null })} />
      <Btn icon="mask" tip="Ver máscara do clipe selecionado" on={v.mask} onClick={() => sv({ mask: !v.mask })} />
      <Btn icon="grid" tip="Guias e áreas seguras" on={v.guides || v.safe} onClick={(e) => menuAt(e, [{ label: 'Terços e centro', on: v.guides, run: () => sv({ guides: !v.guides }) }, { label: 'Áreas seguras', on: v.safe, run: () => sv({ safe: !v.safe }) }, { label: 'Alças de transformação', on: v.handles, run: () => sv({ handles: !v.handles }) }])} />
      <Btn icon="flag" tip="Marcador (M)" onClick={act.marker} />
      <Btn icon="full" tip="Tela cheia (F)" onClick={() => { document.fullscreenElement ? void document.exitFullscreen() : void root.current?.requestFullscreen().catch(fail) }} /></div>
  </div>
}
