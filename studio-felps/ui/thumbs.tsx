/** Miniaturas renderizadas pelo mesmo compositor do monitor (nenhuma imagem de demonstração é distribuída). */
import { useEffect, useRef } from 'react'
import { Compositor } from '../engine/compositor.ts'
import type { Sources } from '../engine/sources.ts'
import { defAnim, defShape, defText, defTransform, newClip, newProject, type Clip, type Project, type ShapeKind, type TextStyle } from '../core/model.ts'
import { lookGrade, LOOKS, newEffect } from '../core/effects.ts'
import { animPreset } from '../core/anim.ts'

const W = 320, H = 200, none: Sources = { frame: () => null }
let comp: Compositor | null = null
const cache = new Map<string, ImageBitmap | Promise<ImageBitmap | null>>()
const queue: (() => Promise<void>)[] = []; let busy = false
async function pump() { if (busy) return; busy = true; while (queue.length) { await queue.shift()!(); await new Promise((r) => setTimeout(r, 0)) } busy = false }

const sh = (kind: ShapeKind, w: number, h: number, x: number, y: number, fill: string, fill2?: string) => newClip('shape', { dur: 60, shape: { ...defShape(kind), w, h, fill, fill2 }, t: { ...defTransform(), x, y } })
const sceneA = () => [sh('rect', W, H, 0, 0, '#27406e', '#f2a27a'), sh('ellipse', 62, 62, 58, -14, '#ffe0a6'), sh('triangle', 210, 120, -62, 46, '#22324f'), sh('triangle', 190, 90, 84, 62, '#3a4a68'), sh('rect', W, 30, 0, 88, '#182236')]
const sceneB = () => [sh('rect', W, H, 0, 0, '#d9c3a0', '#8b5e4a'), sh('rect', 70, 150, -70, 30, '#3d6b62'), sh('rect', 70, 110, 10, 50, '#e8dcc4'), sh('rect', 70, 170, 90, 20, '#b4553c')]
function project(layers: Clip[]): Project { const p = newProject('mini', { width: W, height: H, background: '#15161a' }), t = p.tracks[0]; p.tracks = layers.map((c, i) => ({ ...t, id: 't' + i, kind: 'graphic' as const })).reverse(); layers.forEach((c, i) => { c.trackId = 't' + i }); p.clips = layers; return p }

export function lookThumb(id: string) { const a = newClip('adjustment', { dur: 60, grade: lookGrade(id), fx: (LOOKS.find((l) => l.id === id)!.fx ?? []).map(([t, v]) => newEffect(t, v)) }); return render('look:' + id, () => project([...sceneA(), a])) }
export function fxThumb(id: string) {
  return render('fx:' + id, () => {
    if (id === 'chroma') { const bg = sh('rect', 150, 170, 0, 0, '#00d646'); bg.fx = [newEffect('chroma')]; const half = sh('rect', 160, H, -80, 0, '#00d646'), el = sh('star', 110, 110, 0, 0, '#ffc857'); return project([...sceneB(), half, el]) }
    if (id === 'dropshadow') { const s = sh('star', 120, 120, 0, -6, '#ffc857'); s.fx = [newEffect(id, { radius: 10, dx: 8, dy: 12, amount: 0.9 })]; return project([sh('rect', W, H, 0, 0, '#b9b4aa'), s]) }
    const boost: Record<string, Record<string, number>> = { grain: { amount: 0.8, size: 1 }, blur: { radius: 8 }, dirblur: { amount: 24 }, sharpen: { amount: 2 }, rgbsplit: { amount: 7 }, chromatic: { amount: 1 }, pixelate: { size: 10 }, halftone: { size: 5 }, noise: { amount: 0.6 }, dof: { radius: 9, x: 0.68, y: 0.42, size: 0.18 }, bloom: { radius: 14, amount: 1.2 }, glow: { radius: 9 }, shake: { amount: 1 }, mono: {}, letterbox: { ratio: 2.39 } }
    return project([...sceneA(), newClip('adjustment', { dur: 60, fx: [newEffect(id, boost[id] ?? {})] })])
  }, 17)
}
export function transThumb(id: string) {
  return render('tr:' + id, () => {
    // as duas cenas são achatadas em trilhas alternadas: A termina onde B começa
    const p = project([...sceneA(), ...sceneB()]), nA = 5
    p.clips.forEach((c, i) => { if (i < nA) { c.dur = 30 } else { c.start = 30; c.dur = 60; const pair = Math.min(i - nA, nA - 1); c.trackId = 't' + pair; c.transIn = { type: id, dur: 20, intensity: 1, dir: 'left' } } })
    return p
  }, id === 'fadeblack' || id === 'fadewhite' || id === 'light' ? 37 : 40)
}
export function textThumb(key: string, s: Partial<TextStyle>, sample: string) { return render('tx:' + key + JSON.stringify(s), () => { const c = newClip('text', { dur: 60, text: { ...defText(sample), ...s, size: Math.min(46, (s.size ?? 96) * 0.4), strokeW: (s.strokeW ?? 0) * 0.35, shadow: (s.shadow ?? 0) * 0.35, boxPad: 10, boxRadius: 6, width: 0.94 } }); return project([sh('rect', W, H, 0, 0, '#262a33'), c]) }) }
export function animThumb(id: string) { const a = animPreset(id); return render('an:' + id, () => { const c = newClip('text', { dur: 90, text: { ...defText('Felps'), size: 62 } }); c.animIn = { ...defAnim(id), dur: a.dur ?? 15, unit: a.unit ?? 'all', ease: a.ease ?? 'saida' }; return project([sh('rect', W, H, 0, 0, '#262a33'), c]) }, Math.round((a.dur ?? 15) * 0.35)) }

function render(key: string, make: () => Project, f = 10): Promise<ImageBitmap | null> {
  const c = cache.get(key); if (c) return Promise.resolve(c)
  const r = new Promise<ImageBitmap | null>((ok) => { queue.push(async () => {
    try { if (!comp) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; comp = new Compositor(cv, () => {}) } await document.fonts.ready; const p = make(); if (p.clips.some((q) => q.text)) await Promise.all(p.clips.flatMap((q) => (q.text ? [document.fonts.load(`${q.text.weight} 40px "${q.text.font}"`)] : []))); comp.present(p, f, none); const b = await createImageBitmap(comp.canvas); cache.set(key, b); ok(b) } catch (e) { console.warn('miniatura', key, e); cache.delete(key); ok(null) }
  }) })
  cache.set(key, r); void pump(); return r
}
export function Thumb({ get }: { get: () => Promise<ImageBitmap | null> }) {
  const r = useRef<HTMLCanvasElement>(null)
  useEffect(() => { let on = true; const io = new IntersectionObserver((e) => { if (e.some((q) => q.isIntersecting)) { io.disconnect(); void get().then((b) => { if (on && b && r.current) r.current.getContext('2d')!.drawImage(b, 0, 0) }) } }); io.observe(r.current!); return () => { on = false; io.disconnect() } }, [])
  return <canvas ref={r} width={W} height={H} />
}
