import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE } from 'react'
import { canMakeSound, clamp, clipEnd, getMedia, isAudioTrack, projectDuration, timecode, type Clip, type Project, type Track } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { Btn, Icon, Range, menuAt, menuUnder } from './kit.tsx'
import { act, addToProject, cancelLive, commitLive, edit, frame, get, importFiles, live, liveBase, placeSound, player, seek, set, setPref, toast, useFrame, useP, useS } from './store.ts'
import { clipMenu, trackMenu } from './menus.ts'
import { DND, makeItem } from './dnd.ts'

const HD = 168
export const KCOL: Record<string, string> = { video: 'var(--k-video)', graphic: 'var(--k-graphic)', text: 'var(--k-text)', effect: 'var(--k-effect)', audio: 'var(--k-audio)' }
// ---------- picos e miniaturas ----------
const peaks = new Map<string, Uint8Array | Promise<void>>(), strips = new Map<string, HTMLImageElement>()
function getPeaks(id: string, done: () => void) { const x = peaks.get(id); if (x instanceof Uint8Array) return x; if (!x) peaks.set(id, fetch(`/api/media/${id}/peaks.bin`).then(async (r) => { if (r.ok) { peaks.set(id, new Uint8Array(await r.arrayBuffer())); done() } else peaks.delete(id) }).catch(() => { peaks.delete(id) })); else void x.then(done); return null }
function getStrip(id: string, done: () => void) { let i = strips.get(id); if (!i) { i = new Image(); i.src = `/api/media/${id}/strip.jpg`; strips.set(id, i) } if (i.complete && i.naturalWidth) return i; i.addEventListener('load', done, { once: true }); return null }
export function drawWave(g: CanvasRenderingContext2D, pk: Uint8Array, w: number, h: number, t0: number, dt: number, gain: (x: number) => number, top = 0) {
  const mid = top + h / 2; g.beginPath()
  for (let x = 0; x < w; x++) { const a = (t0 + x * dt) * 100, b = (t0 + (x + 1) * dt) * 100; let m = 0; for (let i = Math.max(0, Math.floor(a)); i < Math.max(Math.floor(a) + 1, b) && i < pk.length; i++) m = Math.max(m, pk[i]); const y = Math.max(0.5, Math.min(1, (m / 255) * gain(x)) * h * 0.48); g.moveTo(x + 0.5, mid - y); g.lineTo(x + 0.5, mid + y) }
  g.stroke()
}
import { level } from '../engine/audio.ts'

function ClipCanvas({ c, ppf, vis, h }: { c: Clip; ppf: number; vis: [number, number]; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null), [n, bump] = useState(0), m = useS((s) => s.media[c.mediaId!]), fps = useP((p) => p.settings.fps), W = c.dur * ppf, a = clamp(vis[0] - c.start * ppf, 0, W), z = clamp(vis[1] - c.start * ppf, 0, W), w = Math.ceil(z - a)
  useLayoutEffect(() => {
    const cv = ref.current, g = cv?.getContext('2d'); if (!cv || !g || !m || w < 2) return
    const d = devicePixelRatio, H = Math.max(4, h - 19); cv.width = w * d; cv.height = H * d; g.scale(d, d); const done = () => bump((q) => q + 1), spp = c.speed / fps / ppf, t0 = c.in + a * spp, snd = canMakeSound(c, m)
    let top = 0
    if (c.type === 'video' && m.ready.strip) {
      const im = getStrip(m.id, done), vh = snd && H > 30 ? H * 0.62 : H
      if (im) { const N = m.ready.strip, tw = im.naturalWidth / N, dw = Math.max(8, (tw / im.naturalHeight) * vh); for (let x = -(a % dw); x < w; x += dw) { const t = t0 + (x + dw / 2) * spp, i = clamp(Math.floor((t / m.duration) * N), 0, N - 1); g.drawImage(im, i * tw, 0, tw, im.naturalHeight, x, 0, dw + 0.5, vh) } }
      top = vh; if (vh === H) return
    }
    if (snd && m.ready.peaks) { const pk = getPeaks(m.id, done); if (pk) { g.strokeStyle = c.audio.muted ? '#ffffff33' : c.type === 'audio' ? '#9fe3d2' : '#c9dcff'; drawWave(g, pk, w, H - top, t0, spp, (x) => level(c, (a + x) / ppf), top) } }
  }, [c, ppf, a, w, h, m, n, fps])
  return <canvas ref={ref} style={{ left: a, width: w }} />
}
const NAMES: Record<string, string> = { adjustment: 'Ajuste', camera: 'Câmera' }
const ClipView = memo(function ClipView({ c, ppf, vis, h, sel, down }: { c: Clip; ppf: number; vis: [number, number]; h: number; sel: boolean; down: (e: PE, c: Clip, mode: string) => void }) {
  const m = useS((s) => (c.mediaId ? s.media[c.mediaId] : undefined)), missing = !!c.mediaId && (!m || m.offline), W = Math.max(2, c.dur * ppf), snd = c.type === 'audio' || (c.type === 'video' && !!m?.hasAudio && !c.audio.muted), ks = useMemo(() => [...new Set(Object.values(c.anim).flat().map((k) => k.f))], [c.anim])
  return <div className={'cl' + (sel ? ' sel' : '') + (c.enabled ? '' : ' dis')} data-clip={c.id} style={{ left: c.start * ppf, width: W }} onPointerDown={(e) => down(e, c, 'move')} onContextMenu={(e) => { if (!get().sel.includes(c.id)) set({ sel: O.related(get().p!, [c.id]) }); menuAt(e, clipMenu()) }} title={W < 60 ? c.name : undefined}>
    <span className="nm">{c.text ? c.text.content.replace(/\n/g, ' ') : c.name || NAMES[c.type]}{c.speed !== 1 && ` · ${c.speed}×`}{c.groupId && ' ⧉'}</span>
    {missing ? <div className="miss">Mídia ausente</div> : c.mediaId && (c.type === 'video' || c.type === 'audio') ? <ClipCanvas c={c} ppf={ppf} vis={vis} h={h} /> : m && c.type === 'image' && h > 40 ? <div style={{ position: 'absolute', inset: '15px 0 0', background: `url(/api/media/${m.id}/view) 0 0/auto 100% repeat-x`, opacity: 0.8 }} /> : null}
    {ks.length > 0 && <div className="kfs">{ks.map((f) => <i key={f} style={{ left: f * ppf }} />)}</div>}
    {snd && W > 30 && h > 34 && <><span className="fd" style={{ left: c.audio.fadeIn * ppf + 6 }} title="Fade de entrada do áudio" onPointerDown={(e) => down(e, c, 'fin')} /><span className="fd" style={{ left: W - c.audio.fadeOut * ppf - 6 }} title="Fade de saída do áudio" onPointerDown={(e) => down(e, c, 'fout')} />
      {(c.audio.fadeIn > 0 || c.audio.fadeOut > 0) && <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 2 }}><path d={`M0 ${h}L0 15L${c.audio.fadeIn * ppf} 15zM${W} ${h}L${W} 15L${W - c.audio.fadeOut * ppf} 15z`} fill="#0008" /></svg>}</>}
    <span className="e l" onPointerDown={(e) => down(e, c, 'l')} /><span className="e r" onPointerDown={(e) => down(e, c, 'r')} />
  </div>
})

function Header({ t, solo }: { t: Track; solo: boolean }) {
  const tog = (k: 'locked' | 'hidden' | 'muted' | 'solo', l: string) => edit(l, (p) => { const q = O.track(p, t.id)!; q[k] = !q[k] }), au = isAudioTrack(t), hasSnd = au || t.kind === 'video'
  return <div className="hd" style={{ '--k': KCOL[t.kind] } as React.CSSProperties} onContextMenu={(e) => menuAt(e, trackMenu(t.id))}>
    <b title={t.name} onDoubleClick={() => set({ dialog: { k: 'trilha', a: t.id } })}>{t.name}</b>
    {hasSnd && <Btn icon={t.muted ? 'mute' : 'vol'} tip={t.muted ? 'Ativar som' : 'Silenciar trilha'} on={t.muted} onClick={() => tog('muted', 'Silenciar trilha')} />}
    {au && <Btn tip="Ouvir só esta trilha" on={t.solo} style={{ height: 20, padding: '0 5px', fontSize: 11, opacity: solo && !t.solo ? 0.5 : 1 }} onClick={() => tog('solo', 'Solo')}>S</Btn>}
    {!au && <Btn icon={t.hidden ? 'eyeoff' : 'eye'} tip={t.hidden ? 'Mostrar trilha' : 'Ocultar trilha'} on={t.hidden} onClick={() => tog('hidden', 'Ocultar trilha')} />}
    <Btn icon={t.locked ? 'lock' : 'unlock'} tip={t.locked ? 'Desbloquear' : 'Bloquear'} on={t.locked} onClick={() => tog('locked', 'Bloquear trilha')} />
    <span className="rs" onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) edit('Altura da trilha', (p) => { const q = O.track(p, t.id)!; q.height = clamp(q.height + e.movementY, 26, 180) }, 'alt' + t.id) }} />
  </div>
}

export function Timeline() {
  const p = useS((s) => s.p)!, sel = useS((s) => s.sel), ppf = useS((s) => s.ppf), tool = useS((s) => s.tool), scr = useRef<HTMLDivElement>(null), [vp, setVp] = useState({ x: 0, w: 1200 }), [snapX, setSnapX] = useState<number | null>(null), [mq, setMq] = useState<any>(null), [drop, setDrop] = useState<{ t: string | null; f: number; d: number } | null>(null), dr = useRef<any>(null)
  const dur = projectDuration(p), fps = p.settings.fps, width = Math.max(vp.w, (dur + fps * 20) * ppf), solo = p.tracks.some((t) => t.solo)
  const vis = useMemo<[number, number]>(() => { const a = Math.floor(vp.x / 400) * 400 - 400; return [a, a + Math.ceil(vp.w / 400) * 400 + 1200] }, [vp.x, vp.w])
  useLayoutEffect(() => { const el = scr.current!, f = () => setVp({ x: el.scrollLeft, w: el.clientWidth - HD }); f(); const r = new ResizeObserver(f); r.observe(el); return () => r.disconnect() }, [])
  // zoom ancorado no cursor do mouse
  const zoom = (k: number, cx?: number) => { const el = scr.current!, o = get().ppf, n = clamp(k, 0.02, 40), x = cx ?? clamp(frame() * o - el.scrollLeft, 0, vp.w), f = (el.scrollLeft + x) / o; set({ ppf: n }); requestAnimationFrame(() => { el.scrollLeft = f * n - x }) }
  useEffect(() => { const el = scr.current!, w = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(get().ppf * Math.exp(-e.deltaY * 0.0022), e.clientX - el.getBoundingClientRect().left - HD) } else if (e.shiftKey && !e.deltaX) { e.preventDefault(); el.scrollLeft += e.deltaY } }; el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w) }, [])
  useEffect(() => { zoomRef.fit = () => zoom((scr.current!.clientWidth - HD - 40) / Math.max(fps * 4, projectDuration(get().p!)), 0); zoomRef.by = (k) => zoom(get().ppf * k) }, [fps])
  useEffect(() => { if (dur) zoomRef.fit(); }, [p.id])
  // o cursor acompanha a reprodução
  useEffect(() => useFrame.subscribe(({ f }) => { const el = scr.current!, x = f * get().ppf; if (get().playing && (x > el.scrollLeft + el.clientWidth - HD - 40 || x < el.scrollLeft)) el.scrollLeft = Math.max(0, x - 80) }), [])

  const fAt = (x: number) => (x - scr.current!.getBoundingClientRect().left - HD + scr.current!.scrollLeft) / get().ppf
  const rowAt = (y: number) => { for (const r of scr.current!.querySelectorAll<HTMLElement>('.trk')) { const b = r.getBoundingClientRect(); if (y >= b.top && y < b.bottom) return r.dataset.t! } return null }
  const snap = (pts: number[], skip: Set<string>, d: number) => {
    if (!get().snap || dr.current?.alt) { setSnapX(null); return d }
    const S = O.snapPoints(liveBase(), skip, Math.floor(frame())); let best = 8 / get().ppf, r = d, at: number | null = null
    for (const q of pts) for (const s of S) { const k = Math.abs(q + d - s); if (k < best) { best = k; r = s - q; at = s } }
    setSnapX(at); return r
  }
  const down = useRef((e: PE, c: Clip, mode: string) => { void e; void c; void mode })
  down.current = (e, c, mode) => {
    if (e.button || get().busy) return
    e.stopPropagation()
    if (O.track(p, c.trackId)?.locked) return toast('Esta trilha está bloqueada.')
    if (tool === 'lamina') { const f = Math.round(fAt(e.clientX)); edit('Dividir', (d) => void O.splitAt(d, c.id, f)); return }
    let s = get().sel; const rel = e.ctrlKey && mode === 'move' ? [c.id] : O.related(p, [c.id])
    if (e.shiftKey) { s = s.includes(c.id) ? s.filter((i) => !rel.includes(i)) : [...s, ...rel]; set({ sel: s }); if (!s.includes(c.id)) return } else if (!s.includes(c.id)) { s = rel; set({ sel: s }) }
    ;(scr.current as HTMLElement).setPointerCapture(e.pointerId)
    dr.current = { mode: mode === 'move' && tool === 'deslizar' ? 'slip' : mode, id: c.id, c, ids: s, x: e.clientX, f: fAt(e.clientX), t0: p.tracks.findIndex((t) => t.id === c.trackId), moved: false, dup: e.altKey && mode === 'move', click: !e.shiftKey && s.length > rel.length ? rel : null }
  }
  const down2 = useMemo(() => (e: PE, c: Clip, m: string) => down.current(e, c, m), [])
  const move = (e: PE) => {
    const d = dr.current; if (!d) return
    if (!d.moved && Math.abs(e.clientX - d.x) < 3 && (d.mode !== 'move' || rowAt(e.clientY) === d.c.trackId) && d.mode !== 'marq') return
    d.moved = true; d.alt = e.ctrlKey || e.metaKey
    // rolagem automática nas bordas
    const el = scr.current!, b = el.getBoundingClientRect(); if (e.clientX > b.right - 24) el.scrollLeft += 14; else if (e.clientX < b.left + HD + 14 && el.scrollLeft > 0) el.scrollLeft -= 14
    const f = fAt(e.clientX), df = f - d.f, base = liveBase()
    if (d.mode === 'marq') {
      const x = [Math.min(f, d.f), Math.max(f, d.f)], y0 = Math.min(e.clientY, d.y), y1 = Math.max(e.clientY, d.y), hit: string[] = []
      el.querySelectorAll<HTMLElement>('.trk').forEach((r) => { const q = r.getBoundingClientRect(); if (q.bottom > y0 && q.top < y1) for (const c of get().p!.clips) if (c.trackId === r.dataset.t && c.start < x[1] && clipEnd(c) > x[0]) hit.push(c.id) })
      setMq({ left: x[0] * ppf + HD, width: (x[1] - x[0]) * ppf, top: y0 - b.top + el.scrollTop, height: y1 - y0 }); set({ sel: [...new Set([...d.keep, ...hit])] }); return
    }
    const skip = new Set<string>(d.ids), cs = base.clips.filter((c) => d.ids.includes(c.id))
    if (d.mode === 'move') {
      const n = Math.round(snap(cs.flatMap((c) => [c.start, clipEnd(c)]), d.dup ? new Set() : skip, df)), r = rowAt(e.clientY), dt = r ? base.tracks.findIndex((t) => t.id === r) - d.t0 : 0
      live((q) => { let ids = d.ids; if (d.dup) { const copies = q.clips.filter((c) => ids.includes(c.id)).map((c) => ({ ...JSON.parse(JSON.stringify(c)), id: c.id + '~' })); q.clips.push(...copies); ids = copies.map((c) => c.id) } O.moveClips(q, ids, n, dt) })
    } else if (d.mode === 'l' || d.mode === 'r') { const at = d.mode === 'l' ? d.c.start : clipEnd(d.c), n = Math.round(snap([at], skip, df)); live((q) => { O.trim(q, d.id, d.mode, n, e.altKey); if (!e.altKey) O.overwrite(q, [d.id]) }) }
    else if (d.mode === 'slip') live((q) => { for (const i of d.ids) O.slip(q, i, -Math.round(df)) })
    else if (d.mode === 'fin' || d.mode === 'fout') live((q) => { const c = q.clips.find((z) => z.id === d.id)!; if (d.mode === 'fin') c.audio.fadeIn = clamp(Math.round(d.c.audio.fadeIn + df), 0, c.dur - c.audio.fadeOut); else c.audio.fadeOut = clamp(Math.round(d.c.audio.fadeOut - df), 0, c.dur - c.audio.fadeIn) })
    else if (d.mode === 'tr') live((q) => { const c = q.clips.find((z) => z.id === d.id)!; O.setTransition(q, c.id, { ...c.transIn!, dur: Math.max(2, d.c.transIn.dur + Math.round(df)) }) })
  }
  const up = () => {
    const d = dr.current; dr.current = null; setSnapX(null); setMq(null); if (!d) return
    if (d.moved) { commitLive(({ move: d.dup ? 'Duplicar' : 'Mover', l: 'Aparar início', r: 'Aparar fim', slip: 'Deslizar conteúdo', fin: 'Fade de entrada', fout: 'Fade de saída', tr: 'Duração da transição' } as Record<string, string>)[d.mode] ?? 'Editar'); if (d.dup) set({ sel: d.ids.map((i: string) => i + '~') }); if (d.dup) edit('Duplicar', (q) => { for (const c of q.clips) if (c.id.endsWith('~')) c.id = c.id.slice(0, -1) + 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }) } else { cancelLive(); if (d.click) set({ sel: d.click }) }
  }
  const bgDown = (e: PE) => { if (e.button) return; const f = fAt(e.clientX); if (e.clientX - scr.current!.getBoundingClientRect().left < HD) return; if (!e.shiftKey) set({ sel: [] }); scr.current!.setPointerCapture(e.pointerId); dr.current = { mode: 'marq', f, x: e.clientX, y: e.clientY, keep: e.shiftKey ? get().sel : [], moved: false } }

  // ---------- soltar da biblioteca ou do computador ----------
  const over = (e: React.DragEvent) => { const it = DND.cur, files = e.dataTransfer.types.includes('Files'); if (!it && !files) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const f = Math.max(0, Math.round(fAt(e.clientX))), d = it?.dur ? Math.round(it.dur * fps) : fps * 5; let best = 8 / ppf, at = f; if (get().snap) for (const s of O.snapPoints(p, new Set(), Math.floor(frame()))) for (const o of [0, d]) if (Math.abs(f + o - s) < best) { best = Math.abs(f + o - s); at = s - o } setDrop({ t: rowAt(e.clientY), f: Math.max(0, at), d }) }
  const dropped = async (e: React.DragEvent) => {
    e.preventDefault(); const it = DND.cur, d = drop; setDrop(null); DND.cur = null; if (!d) return
    if (!it) { const ms = await importFiles([...e.dataTransfer.files]); if (ms.length) edit('Inserir na timeline', (q) => { let at = d.f; for (const m of ms) { const c = O.placeMedia(q, m.id, at, d.t ?? undefined); if (c) at = clipEnd(c) } }); return }
    const under = p.clips.find((c) => c.trackId === d.t && c.start <= fAt(e.clientX) && clipEnd(c) > fAt(e.clientX))
    if (it.sound) return void placeSound(it.sound, d.f, isAudioTrack(O.track(p, d.t ?? '') ?? ({ kind: 'video' } as Track)) ? d.t! : undefined).catch((x) => toast(x.message, 'erro'))
    if (it.media) { const ms = it.media.map((i) => get().media[i]).filter(Boolean); addToProject(ms); edit('Inserir na timeline', (q) => { let at = d.f; const ids: string[] = []; for (const m of ms) { const c = O.placeMedia(q, m.id, at, d.t ?? undefined); if (c) { at = clipEnd(c); ids.push(c.id) } else toast(m.kind === 'lut' ? 'LUTs são aplicadas na área Cor.' : 'Fontes são usadas no inspetor de texto.') } }); return }
    if (it.effect || it.transition) { if (!under || under.type === 'audio') return toast('Solte sobre um clipe de imagem.'); makeItem(it, under.id); return }
    makeItem(it, undefined, d.f, d.t ?? undefined)
  }
  return <div className={'tl tool-' + tool}>
    <Toolbar />
    <div ref={scr} className="tls" onScroll={(e) => { const x = e.currentTarget.scrollLeft; setVp((v) => (v.x === x ? v : { ...v, x })) }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { dr.current = null; cancelLive(); setMq(null); setSnapX(null) }} onDragOver={over} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null) }} onDrop={(e) => void dropped(e)}>
      <div className="tli" style={{ width: width + HD }} onPointerDown={bgDown} onContextMenu={(e) => menuAt(e, trackMenu())}>
        <div className="tlr"><div className="corner" /><Ruler p={p} ppf={ppf} x={vp.x} w={vp.w} scr={scr} /></div>
        {p.tracks.map((t) => <div key={t.id} data-t={t.id} className={'trk' + (t.locked ? ' lock' : '') + (t.hidden || t.muted || (solo && isAudioTrack(t) && !t.solo) ? ' off' : '') + (drop?.t === t.id ? ' drop' : '')} style={{ height: t.height, '--k': KCOL[t.kind] } as React.CSSProperties}>
          <Header t={t} solo={solo} />
          <div className="ln" style={{ width }} onContextMenu={(e) => menuAt(e, trackMenu(t.id))}>
            {p.clips.map((c) => c.trackId === t.id && c.start * ppf < vis[1] && clipEnd(c) * ppf > vis[0] && <ClipView key={c.id} c={c} ppf={ppf} vis={vis} h={t.height} sel={sel.includes(c.id)} down={down2} />)}
            {p.clips.map((c) => c.trackId === t.id && c.transIn && c.start * ppf < vis[1] && clipEnd(c) * ppf > vis[0] && <div key={'t' + c.id} className={'tr' + (sel.length === 1 && sel[0] === c.id ? ' sel' : '')} title="Transição: arraste a borda para mudar a duração" style={{ left: c.start * ppf, width: Math.max(6, c.transIn.dur * ppf) }} onPointerDown={(e) => { if (e.button) return; e.stopPropagation(); set({ sel: [c.id] }) }} onContextMenu={(e) => menuAt(e, [{ label: 'Remover transição', danger: true, run: () => edit('Remover transição', (q) => O.setTransition(q, c.id)) }])}><Icon n="trans" s={12} /><span className="e" onPointerDown={(e) => down2(e, c, 'tr')} /></div>)}
            {drop && (drop.t === t.id) && <div className="ghost" style={{ left: drop.f * ppf, width: drop.d * ppf }} />}
          </div>
        </div>)}
        {p.markers.map((m) => <div key={m.id} className="mk" style={{ left: HD + m.f * ppf }} />)}
        {snapX != null && <div className="snapl" style={{ left: HD + snapX * ppf }} />}
        {mq && <div className="marq" style={mq} />}
        <Playhead ppf={ppf} x={vp.x} />
      </div>
    </div>
  </div>
}
export const zoomRef = { fit: () => {}, by: (_k: number) => {} }
function Playhead({ ppf, x }: { ppf: number; x: number }) { const f = useFrame((s) => s.f), l = f * ppf; return l < x - 1 ? null : <div className="ph0" style={{ left: HD + l }} /> }

function Ruler({ p, ppf, x, w, scr }: { p: Project; ppf: number; x: number; w: number; scr: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null), fps = p.settings.fps
  useLayoutEffect(() => {
    const c = ref.current!, d = devicePixelRatio, g = c.getContext('2d')!; c.width = w * d; c.height = 24 * d; g.scale(d, d); g.font = '10.5px "Geist Mono Variable",monospace'; g.fillStyle = '#878b95'; g.strokeStyle = '#343842'
    const S = [1, 2, 5, 10, 15, fps, fps * 2, fps * 5, fps * 10, fps * 30, fps * 60, fps * 120, fps * 300, fps * 600, fps * 1800], step = S.find((s) => s * ppf >= 88) ?? fps * 3600, sub = step / (step % 5 === 0 ? 5 : step % 4 === 0 ? 4 : 2)
    for (let f = Math.floor(x / ppf / step) * step; f * ppf < x + w; f += step) { const X = Math.round(f * ppf - x) + 0.5; g.beginPath(); g.moveTo(X, 12); g.lineTo(X, 24); for (let k = sub; k < step - 0.01; k += sub) { const q = Math.round((f + k) * ppf - x) + 0.5; g.moveTo(q, 19); g.lineTo(q, 24) } g.stroke(); g.fillText(timecode(f, fps).replace(/^00:/, ''), X + 4, 12) }
    for (const m of p.markers) { const X = m.f * ppf - x; if (X > -8 && X < w + 8) { g.fillStyle = m.color; g.beginPath(); g.moveTo(X - 5, 13); g.lineTo(X + 5, 13); g.lineTo(X + 5, 19); g.lineTo(X, 24); g.lineTo(X - 5, 19); g.fill() } }
  }, [p.markers, ppf, x, w, fps])
  const go = (e: PE) => { const b = scr.current!.getBoundingClientRect(); seek(Math.max(0, Math.round((e.clientX - b.left - HD + scr.current!.scrollLeft) / ppf))) }
  const mk = (e: React.MouseEvent) => { const f = (e.clientX - ref.current!.getBoundingClientRect().left + x) / ppf; return p.markers.find((m) => Math.abs(m.f - f) * ppf < 7) }
  return <canvas ref={ref} style={{ width: w }} aria-label="Régua de tempo" onPointerDown={(e) => { e.stopPropagation(); if (e.button) return; const m = mk(e); if (m) seek(m.f); else go(e); e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId) && Math.abs(e.movementX) > 0) go(e) }} onDoubleClick={(e) => { const m = mk(e); if (m) set({ dialog: { k: 'marcador', a: m.id } }) }} onContextMenu={(e) => { const m = mk(e); menuAt(e, m ? [{ label: 'Renomear marcador…', run: () => set({ dialog: { k: 'marcador', a: m.id } }) }, { label: 'Excluir marcador', danger: true, run: () => edit('Excluir marcador', (d) => { d.markers = d.markers.filter((q) => q.id !== m.id) }) }] : [{ label: 'Marcador no cursor', key: 'M', run: act.marker }]) }} />
}
function Toolbar() {
  const tool = useS((s) => s.tool), snap = useS((s) => s.snap), ppf = useS((s) => s.ppf), sel = useS((s) => s.sel.length)
  const T = (t: typeof tool, icon: string, tip: string) => <Btn icon={icon} tip={tip} on={tool === t} onClick={() => set({ tool: t })} />
  return <div className="tlb">{T('selecao', 'cursor', 'Selecionar e mover (V)')}{T('lamina', 'cut', 'Lâmina: clique para dividir (C)')}{T('deslizar', 'slip', 'Deslizar o conteúdo dentro do clipe (Y)')}<span className="vsep" />
    <Btn icon="magnet" tip="Encaixe magnético (N)" on={snap} onClick={() => { set({ snap: !snap }); setPref('snap', !snap) }} /><Btn onClick={act.split} tip="Dividir no cursor (S)">Dividir</Btn><Btn icon="trash" tip="Excluir (Del). Shift Del fecha o espaço" disabled={!sel} onClick={(e) => act.remove(e.shiftKey)} />
    <Btn icon="plus" tip="Nova trilha" onClick={(e) => menuUnder(e.currentTarget, trackMenu().slice(4))} /><span style={{ flex: 1 }} />
    <Btn tip="Ver a edição inteira (Shift Z)" onClick={() => zoomRef.fit()}>Ajustar</Btn><span className="zoom" style={{ display: 'flex' }}><Range label="Zoom da timeline" min={-4} max={3.7} step={0.05} v={Math.log(ppf)} on={(v) => zoomRef.by(Math.exp(v) / get().ppf)} /></span></div>
}
void player
