/** Rasterização de texto e formas em Canvas 2D, com animação por letra/palavra/linha. */
import { clamp, type Clip, type ShapeStyle, type TextStyle } from '../core/model.ts'
import { ease, isPerUnit, unitState, value } from '../core/anim.ts'

export interface Raster { canvas: HTMLCanvasElement; w: number; h: number; key: string; /** área útil sem margens, em px do quadro */ box: { w: number; h: number } }
const mk = () => document.createElement('canvas')
const meas = mk().getContext('2d')!
/** muda quando uma fonte termina de carregar, para refazer textos desenhados com a fonte reserva */
let fontRev = 0
document.fonts.addEventListener('loadingdone', () => { fontRev++ })
const fontOf = (s: TextStyle, px: number) => `${s.italic ? 'italic ' : ''}${s.weight} ${px}px "${s.font}", "Inter Variable", sans-serif`

export function counterText(c: Clip, lf: number) {
  const s = c.text!
  let t = s.content
  if (t.includes('{n}') && s.counterTo != null) {
    const a = s.counterFrom ?? 0, p = ease('saida', clamp(lf / Math.max(1, c.dur * 0.7), 0, 1)), dec = Number.isInteger(a) && Number.isInteger(s.counterTo) ? 0 : 1
    t = t.replaceAll('{n}', (a + (s.counterTo - a) * p).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }))
  }
  return s.upper ? t.toLocaleUpperCase('pt-BR') : t
}
interface Word { t: string; x: number; w: number; wi: number }
export function layoutText(s: TextStyle, text: string, size: number, tracking: number, maxW: number) {
  meas.font = fontOf(s, size); meas.letterSpacing = `${tracking * size}px`
  const sp = meas.measureText(' ').width, lines: { words: Word[]; w: number }[] = []
  let wi = 0
  for (const para of text.split('\n')) {
    let l: Word[] = [], x = 0
    for (const t of para.split(/\s+/).filter(Boolean)) {
      const w = meas.measureText(t).width
      if (l.length && x + w > maxW) { lines.push({ words: l, w: x - sp }); l = []; x = 0 }
      l.push({ t, x, w, wi: wi++ }); x += w + sp
    }
    lines.push({ words: l, w: Math.max(0, x - sp) })
  }
  return { lines, w: Math.max(1, ...lines.map((l) => l.w)), lh: size * s.leading }
}

export function drawText(c: Clip, lf: number, W: number, H: number, k: number, tracking: number, old?: Raster): Raster {
  const s = c.text!, size = Math.max(1, value(c, 'text.size', lf)), tr = value(c, 'text.tracking', lf) + tracking, text = counterText(c, lf)
  const per = [c.animIn, c.animOut].filter((a) => isPerUnit(c, a)), unit = per[0]?.unit as 'char' | 'word' | 'line' | undefined
  const moving = (isPerUnit(c, c.animIn) && lf < c.animIn!.dur) || (isPerUnit(c, c.animOut) && lf > c.dur - c.animOut!.dur)
  const active = s.highlight && s.words ? s.words.findIndex((w) => lf >= w.s && lf < w.e) : -1
  const key = JSON.stringify([s, text, size, tr, k, W, H, active, unit, moving ? [lf, c.animIn, c.animOut, c.dur] : 0, fontRev])
  if (old?.key === key) return old
  const L = layoutText(s, text, size, tr, s.width * W), min = Math.min(W, H)
  const pad = (s.boxOn ? s.boxPad : 0), mg = Math.ceil(s.strokeW + s.shadow * 1.6 + size * 0.28 + (per.length ? min * 0.22 : 0)) + pad
  const bw = L.w, bh = L.lh * L.lines.length, w = Math.ceil(bw + mg * 2), h = Math.ceil(bh + mg * 2)
  const q = Math.min(k, 4096 / w, 4096 / h), cv = old?.canvas ?? mk()
  cv.width = Math.ceil(w * q); cv.height = Math.ceil(h * q)
  const x = cv.getContext('2d')!
  x.setTransform(cv.width / w, 0, 0, cv.height / h, 0, 0); x.clearRect(0, 0, w, h)
  if (s.boxOn && text.trim()) { x.globalAlpha = s.boxOpacity; x.fillStyle = s.boxColor; x.beginPath(); x.roundRect(mg - pad * 1.3, mg - pad * 0.7, bw + pad * 2.6, bh + pad * 1.4, s.boxRadius); x.fill(); x.globalAlpha = 1 }
  x.font = fontOf(s, size); x.letterSpacing = `${tr * size}px`; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'
  let fill: string | CanvasGradient = s.color
  if (s.color2) { const g = x.createLinearGradient(mg, mg, mg + bw * 0.35, mg + bh); g.addColorStop(0, s.color); g.addColorStop(1, s.color2); fill = g }
  const m = x.measureText('Hg'), asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent
  const nW = L.lines.reduce((a, l) => a + l.words.length, 0), nC = L.lines.reduce((a, l) => a + l.words.reduce((b, y) => b + [...y.t].length, 0), 0)
  let ci = 0
  const put = (t: string, px: number, py: number, wd: number, st: ReturnType<typeof unitState> | null, hot: boolean) => {
    x.save()
    if (st) {
      if (st.opacity <= 0) { x.restore(); return }
      const cx = px + wd / 2, cy = py - size * 0.35
      x.globalAlpha = clamp(st.opacity, 0, 1); x.translate(cx + st.x, cy + st.y); x.rotate((st.rot * Math.PI) / 180); x.scale(st.scale * st.scaleX * Math.cos((st.rotY * Math.PI) / 180), st.scale * Math.cos((st.rotX * Math.PI) / 180)); x.translate(-cx, -cy)
      if (st.blur > 0.3) x.filter = `blur(${(st.blur * cv.width) / w}px)`
    }
    // borda e sombra primeiro, preenchimento por cima
    if (s.shadow > 0) { x.shadowColor = s.shadowColor; x.shadowBlur = (s.shadow * cv.width) / w; x.shadowOffsetY = (s.shadow * 0.35 * cv.height) / h }
    if (s.strokeW > 0) { x.strokeStyle = s.strokeColor; x.lineWidth = s.strokeW * 2; x.strokeText(t, px, py); x.shadowColor = 'transparent' }
    x.fillStyle = hot ? s.highlight! : fill; x.fillText(t, px, py)
    x.restore()
  }
  L.lines.forEach((l, li) => {
    const ox = mg + (s.align === 'left' ? 0 : s.align === 'right' ? bw - l.w : (bw - l.w) / 2) + (s.align === 'center' ? (tr * size) / 2 : 0), oy = mg + li * L.lh + (L.lh - asc - desc) / 2 + asc
    const ls = moving && unit === 'line' ? unitState(c, lf, li, L.lines.length, min, 'line') : null
    for (const wd of l.words) {
      const hot = wd.wi === active
      if (moving && unit === 'char') { let acc = ''; for (const ch of wd.t) { const px = x.measureText(acc).width; acc += ch; put(ch, ox + wd.x + px, oy, x.measureText(acc).width - px, unitState(c, lf, ci++, nC, min, 'char'), hot) } }
      else put(wd.t, ox + wd.x, oy, wd.w, moving && unit === 'word' ? unitState(c, lf, wd.wi, nW, min, 'word') : ls, hot)
    }
  })
  return { canvas: cv, w, h, key, box: { w: bw + pad * 2.6, h: bh + pad * 1.4 } }
}

export function shapePath(s: ShapeStyle): string {
  const { w, h } = s, n = (v: number) => v.toFixed(3)
  const ring = (k: number, f: (i: number) => number) => Array.from({ length: k }, (_, i) => { const a = (i / k) * Math.PI * 2 - Math.PI / 2, r = f(i); return `${i ? 'L' : 'M'}${n(w / 2 + Math.cos(a) * r * w / 2)},${n(h / 2 + Math.sin(a) * r * h / 2)}` }).join('') + 'Z'
  switch (s.kind) {
    case 'rect': { const r = Math.min(s.radius, w / 2, h / 2); return r > 0 ? `M${r},0H${w - r}A${r},${r} 0 0 1 ${w},${r}V${h - r}A${r},${r} 0 0 1 ${w - r},${h}H${r}A${r},${r} 0 0 1 0,${h - r}V${r}A${r},${r} 0 0 1 ${r},0Z` : `M0,0H${w}V${h}H0Z` }
    case 'ellipse': return `M${w / 2},0A${w / 2},${h / 2} 0 0 1 ${w / 2},${h}A${w / 2},${h / 2} 0 0 1 ${w / 2},0Z`
    case 'triangle': return `M${w / 2},0L${w},${h}L0,${h}Z`
    case 'polygon': return ring(clamp(Math.round(s.sides), 3, 24), () => 1)
    case 'star': return ring(clamp(Math.round(s.sides), 3, 24) * 2, (i) => (i % 2 ? s.inner : 1))
    case 'line': return `M0,${h / 2}H${w}`
    case 'arrow': return `M0,${h / 2}H${w}M${w - h * 0.7},0L${w},${h / 2}L${w - h * 0.7},${h}`
    default: return s.path ?? ''
  }
}
const lens = new Map<string, number>()
function pathLen(d: string) {
  let l = lens.get(d)
  if (l == null) { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d); try { l = e.getTotalLength() } catch { l = 0 } if (lens.size > 500) lens.clear(); lens.set(d, l) }
  return l
}
export const PALETTE = ['#ff7a45', '#3fb6a8', '#ffc857', '#7c8cff', '#ef6f8f', '#8bd17c', '#c792ea', '#5cc8ff']
export function drawShape(c: Clip, lf: number, k: number, old?: Raster): Raster {
  const v = (p: string) => value(c, 'shape.' + p, lf)
  const s: ShapeStyle = { ...c.shape!, w: Math.max(1, v('w')), h: Math.max(1, v('h')), strokeW: Math.max(0, v('strokeW')), radius: v('radius'), trimStart: v('trimStart'), trimEnd: v('trimEnd'), progress: v('progress'), inner: v('inner'), sides: v('sides') }
  const key = JSON.stringify([s, k])
  if (old?.key === key) return old
  const chart = s.kind === 'bar' || s.kind === 'linechart' || s.kind === 'pie'
  const mg = Math.ceil(s.strokeW) + 3 + (chart ? 60 * (Math.min(s.w, s.h) / 500) : 0), w = s.w + mg * 2, h = s.h + mg * 2, q = Math.min(k, 4096 / w, 4096 / h), cv = old?.canvas ?? mk()
  cv.width = Math.ceil(w * q); cv.height = Math.ceil(h * q)
  const x = cv.getContext('2d')!
  x.setTransform(cv.width / w, 0, 0, cv.height / h, 0, 0); x.translate(mg, mg)
  let fill: string | CanvasGradient = s.fill
  if (s.fill2) { const g = x.createLinearGradient(0, 0, s.w * 0.4, s.h); g.addColorStop(0, s.fill); g.addColorStop(1, s.fill2); fill = g }
  x.lineCap = x.lineJoin = 'round'
  if (chart) drawChart(x, s, fill)
  else {
    const d = shapePath(s), p = new Path2D(d)
    let sc = 1
    if (s.kind === 'path') { const vb = s.viewBox || 24; sc = Math.min(s.w, s.h) / vb; x.translate((s.w - vb * sc) / 2, (s.h - vb * sc) / 2); x.scale(sc, sc) }
    if (!s.noFill) { x.fillStyle = fill; x.fill(p) }
    if (s.strokeW > 0) {
      x.strokeStyle = s.strokeColor; x.lineWidth = s.strokeW / sc
      const a = clamp(Math.min(s.trimStart, s.trimEnd), 0, 1), b = clamp(Math.max(s.trimStart, s.trimEnd), 0, 1)
      if (a > 0 || b < 1) { const L = pathLen(d); if (b > a) { x.setLineDash([L * (b - a), L * 2]); x.lineDashOffset = -L * a; x.stroke(p) } } else x.stroke(p)
    }
  }
  return { canvas: cv, w, h, key, box: { w: s.w, h: s.h } }
}
function drawChart(x: CanvasRenderingContext2D, s: ShapeStyle, fill: string | CanvasGradient) {
  const d = s.data ?? [], n = Math.max(1, d.length), mx = Math.max(1e-9, ...d.map((q) => q.value)), u = Math.min(s.w, s.h) / 500, p = clamp(s.progress, 0, 1)
  const at = (i: number) => ease('saida', clamp(p * (1 + n * 0.18) - i * 0.18, 0, 1)), fmt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: mx < 10 ? 1 : 0 })
  x.textAlign = 'center'; x.font = `600 ${26 * u}px "Geist Variable", sans-serif`
  if (s.kind === 'bar') {
    const g = (s.w / n) * 0.28, bw = s.w / n - g
    d.forEach((q, i) => { const e = at(i), h = (s.h * Math.max(0, q.value) * e) / mx, X = i * (bw + g) + g / 2; x.fillStyle = fill; x.beginPath(); x.roundRect(X, s.h - h, bw, Math.max(h, 0.01), [Math.min(12 * u, h), Math.min(12 * u, h), 0, 0]); x.fill(); x.globalAlpha = e; x.fillStyle = s.strokeColor; x.fillText(fmt(q.value * e), X + bw / 2, s.h - h - 14 * u); x.globalAlpha = 0.8 * e; x.fillText(q.label, X + bw / 2, s.h + 36 * u); x.globalAlpha = 1 })
  } else if (s.kind === 'linechart') {
    const P = d.map((q, i) => [n > 1 ? (i / (n - 1)) * s.w : s.w / 2, s.h - (s.h * q.value) / mx * 0.92] as const)
    x.save(); x.beginPath(); x.rect(-40 * u, -60 * u, s.w * p + 40 * u + (p >= 1 ? 40 * u : 0), s.h + 60 * u); x.clip(); x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.strokeStyle = fill; x.lineWidth = Math.max(2, s.strokeW || 8 * u); x.stroke()
    x.lineTo(s.w, s.h); x.lineTo(0, s.h); x.closePath(); x.globalAlpha = 0.16; x.fillStyle = fill; x.fill(); x.restore()
    P.forEach(([a, b], i) => { const e = clamp((p * s.w - a) / (s.w * 0.08) + (i === 0 ? 1 : 0), 0, 1); if (!e) return; x.globalAlpha = e; x.fillStyle = s.strokeColor; x.beginPath(); x.arc(a, b, 8 * u, 0, 7); x.fill(); x.fillText(fmt(d[i].value), a, b - 20 * u); x.globalAlpha = 0.8 * e; x.fillText(d[i].label, a, s.h + 36 * u); x.globalAlpha = 1 })
  } else {
    const tot = d.reduce((a, q) => a + Math.max(0, q.value), 0) || 1, R = Math.min(s.w, s.h) / 2, e = ease('suave', p)
    let a0 = -Math.PI / 2
    d.forEach((q, i) => { const a1 = a0 + (Math.max(0, q.value) / tot) * Math.PI * 2 * e; x.beginPath(); x.arc(s.w / 2, s.h / 2, R, a0, a1); x.arc(s.w / 2, s.h / 2, R * 0.58, a1, a0, true); x.closePath(); x.fillStyle = PALETTE[i % PALETTE.length]; x.fill(); const m = (a0 + a1) / 2; x.globalAlpha = clamp(p * 3 - 2, 0, 1); x.fillStyle = '#fff'; x.fillText(`${Math.round((q.value / tot) * 100)}%`, s.w / 2 + Math.cos(m) * R * 0.79, s.h / 2 + Math.sin(m) * R * 0.79 + 9 * u); x.globalAlpha = 1; a0 = a1 })
  }
}
