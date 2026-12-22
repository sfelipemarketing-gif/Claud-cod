import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as PE } from 'react'
import { set, setPref, get, useS, type MenuItem } from './store.ts'
import { clamp } from '../core/model.ts'

const I: Record<string, string> = {
  play: 'M7 4.5v15l12-7.5z', pause: 'M8 5v14M16 5v14', prev: 'M18 5 9 12l9 7zM6 5v14', next: 'm6 5 9 7-9 7zM18 5v14', back: 'm15 6-6 6 6 6', fwd: 'm9 6 6 6-6 6', loop: 'M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18', check: 'm5 12 5 5L20 7', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', more: 'M5 12h.01M12 12h.01M19 12h.01',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.7h4M4 14.3h4M16 9.7h4M16 14.3h4', text: 'M5 7V5h14v2M12 5v14M9 19h6', shapes: 'M4 13h7v7H4zM17 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17.5 14l3.5 6h-7z', fx: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z', trans: 'M4 6h7v12H4zM13 6h7v12h-7zM9 12h6', sound: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4', chat: 'M4 5h16v11H9l-5 4z', cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.5 8 20 19M8.5 16 20 5', cursor: 'm5 3 14 8-6 1.5L10 19z', slip: 'M7 8l-4 4 4 4M17 8l4 4-4 4M10 5v14M14 5v14', magnet: 'M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', eyeoff: 'M4 4l16 16M9.5 6A9.4 9.4 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a16 16 0 0 1-3 3.700M6.300 7.800A15.500 15.500 0 0 0 2.500 12S6 18.500 12 18.500c1.300 0 2.500-.3 3.500-.8', mute: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5', vol: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', grid: 'M4 4h16v16H4zM9.300 4v16M14.700 4v16M4 9.300h16M4 14.700h16', compare: 'M4 5h16v14H4zM12 3v18M7 12h2M15 12h2', mask: 'M4 5h16v14H4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', flag: 'M6 21V4h11l-2 4 2 4H6', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', folder: 'M3 6h6l2 2h10v11H3z', save: 'M5 4h11l4 4v12H4V4zM8 4v5h7V4M8 20v-6h8v6', key: 'M12 4.500 19.500 12 12 19.500 4.500 12z', target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 2v5M12 17v5M2 12h5M17 12h5', down: 'm6 9 6 6 6-6', upload: 'M12 16V4M7 9l5-5 5 5M4 17v3h16v-3', download: 'M12 4v12M7 11l5 5 5-5M4 20h16', clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v4l3 2', info: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 11v5M12 8h.01', send: 'M12 19V5M6 11l6-6 6 6', reset: 'M4 12a8 8 0 1 0 2.500-5.800M4 4v5h5', mic: 'M9 4h6v8a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3', cube: 'm12 3 8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9.500h.01', music: 'M9 18V6l11-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM20 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z', font: 'M4 19 10 5l6 14M6 14.500h8M17 19v-7M20 12h-3', palette: 'M12 20a8 8 0 1 1 8-8c0 2.500-2 3-3.500 3H14c-1.500 0-2 1.500-1 2.500S13.500 20 12 20zM8 11h.01M11 8h.01M15.500 9h.01', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M5.600 18.400l2.200-2.200M16.200 7.800l2.200-2.200',
}
export const Icon = ({ n, s = 16 }: { n: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill={n === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={I[n] ?? I.info} /></svg>

export function Btn({ icon, tip, on, kind = '', children, ...r }: { icon?: string; tip?: string; on?: boolean; kind?: string; children?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`btn ${kind} ${children ? '' : 'sq'} ${on ? 'on' : ''}`} title={tip} aria-label={children ? undefined : tip} aria-pressed={on} {...r}>{icon && <Icon n={icon} />}{children}</button>
}
export const Seg = <T extends string | number>({ v, opts, on, label }: { v: T; opts: { v: T; n: ReactNode; tip?: string }[]; on: (v: T) => void; label?: string }) => <div className="seg" role="radiogroup" aria-label={label}>{opts.map((o) => <button key={o.v} type="button" role="radio" aria-checked={o.v === v} title={o.tip} className={o.v === v ? 'on' : ''} onClick={() => on(o.v)}>{o.n}</button>)}</div>

export function Select({ v, opts, on, label }: { v: string; opts: [string, string][]; on: (v: string) => void; label: string }) {
  return <select aria-label={label} value={v} onChange={(e) => on(e.target.value)}>{!opts.some((o) => o[0] === v) && <option value={v}>{v}</option>}{opts.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
}

/** número com arraste horizontal (scrub), setas e digitação */
export function Num({ v, on, min = -1e6, max = 1e6, step = 1, unit = '', label, dec, w }: { v: number; on: (v: number) => void; min?: number; max?: number; step?: number; unit?: string; label: string; dec?: number; w?: number }) {
  const [t, setT] = useState<string | null>(null), d = dec ?? (step >= 1 ? 0 : step >= 0.1 ? 1 : 2), drag = useRef<{ x: number; v: number; moved: boolean } | null>(null), ref = useRef<HTMLInputElement>(null)
  const fmt = (n: number) => +n.toFixed(d) + '', put = (n: number) => { if (Number.isFinite(n)) on(clamp(+n.toFixed(Math.max(d, 3)), min, max)) }
  const commit = () => { if (t != null) { put(parseFloat(t.replace(',', '.'))); setT(null) } }
  return <span className="num" style={w ? { width: w } : undefined}><input ref={ref} aria-label={label} inputMode="decimal" value={t ?? fmt(v)} readOnly={t == null}
    onPointerDown={(e) => { if (t != null) return; drag.current = { x: e.clientX, v, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) }}
    onPointerMove={(e) => { const g = drag.current; if (!g) return; const dx = e.clientX - g.x; if (Math.abs(dx) > 2) g.moved = true; if (g.moved) put(g.v + Math.round(dx / 2) * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)) }}
    onPointerUp={() => { const g = drag.current; drag.current = null; if (g && !g.moved) { setT(fmt(v)); requestAnimationFrame(() => ref.current?.select()) } }}
    onFocus={(e) => { if (!drag.current && t == null) { setT(fmt(v)); const el = e.currentTarget; requestAnimationFrame(() => el.select()) } }}
    onChange={(e) => setT(e.target.value)} onBlur={commit}
    onKeyDown={(e) => { if (e.key === 'Enter') { commit(); e.currentTarget.blur() } else if (e.key === 'Escape') { setT(null); e.currentTarget.blur(); e.stopPropagation() } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const n = (t != null ? parseFloat(t.replace(',', '.')) : v) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1); put(n); setT(fmt(clamp(n, min, max))) } }} />{unit && <i>{unit}</i>}</span>
}
export function Range({ v, on, min, max, step = 0.01, label, zero }: { v: number; on: (v: number) => void; min: number; max: number; step?: number; label: string; /** origem do preenchimento */ zero?: number }) {
  const q = (n: number) => clamp(((n - min) / (max - min)) * 100, 0, 100), a = q(zero ?? min), b = q(v)
  return <input type="range" className="range" aria-label={label} min={min} max={max} step={step} value={clamp(v, min, max)} onChange={(e) => on(+e.target.value)} style={{ '--a': Math.min(a, b) + '%', '--b': Math.max(a, b) + '%' } as CSSProperties} />
}
export const Row = ({ label, children, onReset, extra, col }: { label: ReactNode; children: ReactNode; onReset?: () => void; extra?: ReactNode; col?: boolean }) => <div className={'row' + (col ? ' col' : '')}><span className="lb" onDoubleClick={onReset} title={onReset ? 'Duplo clique restaura o padrão' : undefined}>{label}</span><div className="ct">{children}</div>{extra}</div>
export function Slide({ label, v, on, min, max, step = 0.01, zero, d, unit, extra }: { label: string; v: number; on: (v: number) => void; min: number; max: number; step?: number; zero?: number; d?: number; unit?: string; extra?: ReactNode }) {
  return <Row label={label} onReset={d != null ? () => on(d) : undefined} extra={extra}><Range label={label} v={v} on={on} min={min} max={max} step={step} zero={zero} /><Num label={label} v={v} on={on} min={min} max={max} step={step} unit={unit} w={54} /></Row>
}
export const Color = ({ v, on, label }: { v: string; on: (v: string) => void; label: string }) => <label className="color" title={label}><input type="color" aria-label={label} value={v} onChange={(e) => on(e.target.value)} /><span style={{ background: v }} /><code>{v}</code></label>
export const Check = ({ v, on, children }: { v: boolean; on: (v: boolean) => void; children: ReactNode }) => <label className="chk"><input type="checkbox" checked={v} onChange={(e) => on(e.target.checked)} /><span />{children}</label>

export function Section({ t, children, right, open: o0 = true, id }: { t: string; children: ReactNode; right?: ReactNode; open?: boolean; id?: string }) {
  const k = 'sec:' + (id ?? t), [o, setO] = useState(() => { const v = localStorage.getItem('felps:' + k); return v == null ? o0 : v === 'true' })
  return <section className={'sec' + (o ? ' open' : '')}><header><button type="button" aria-expanded={o} onClick={() => { setO(!o); setPref(k, !o) }}><Icon n="down" s={13} />{t}</button>{right}</header>{o && <div className="in">{children}</div>}</section>
}
export const Empty = ({ icon, children, action }: { icon: string; children: ReactNode; action?: ReactNode }) => <div className="empty"><Icon n={icon} s={24} /><p>{children}</p>{action}</div>

export function Dialog({ title, children, foot, wide, onClose }: { title: string; children: ReactNode; foot?: ReactNode; wide?: boolean; onClose?: () => void }) {
  const r = useRef<HTMLDialogElement>(null), close = onClose ?? (() => set({ dialog: null }))
  useEffect(() => { r.current?.showModal() }, [])
  return <dialog ref={r} className={wide ? 'wide' : ''} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => e.target === r.current && close()} onKeyDown={(e) => e.stopPropagation()}><header><h2>{title}</h2><Btn icon="x" tip="Fechar" onClick={close} /></header><div className="body">{children}</div>{foot && <footer>{foot}</footer>}</dialog>
}
export function Menu() {
  const m = useS((s) => s.menu), r = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ x: 0, y: 0 })
  useLayoutEffect(() => { if (m && r.current) { const b = r.current.getBoundingClientRect(); setPos({ x: Math.max(4, Math.min(m.x, innerWidth - b.width - 6)), y: Math.max(4, Math.min(m.y, innerHeight - b.height - 6)) }); (r.current.querySelector('button:not(:disabled)') as HTMLElement)?.focus() } }, [m])
  useEffect(() => { if (!m) return; const c = (e: Event) => { if (!r.current?.contains(e.target as Node)) set({ menu: null }) }; addEventListener('pointerdown', c, true); addEventListener('blur', c); return () => { removeEventListener('pointerdown', c, true); removeEventListener('blur', c) } }, [m])
  if (!m) return null
  return <div ref={r} className="menu" role="menu" style={{ left: pos.x, top: pos.y }} onKeyDown={(e) => { e.stopPropagation(); const b = [...r.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = b.indexOf(document.activeElement as HTMLElement); if (e.key === 'Escape') set({ menu: null }); else if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length].focus() } else if (e.key === 'ArrowUp') { e.preventDefault(); b[(i - 1 + b.length) % b.length].focus() } }}>
    {m.items.map((i, k) => i.sep ? <hr key={k} /> : <button key={k} type="button" role="menuitem" disabled={i.off} className={i.danger ? 'danger' : ''} onClick={() => { set({ menu: null }); i.run?.() }}><span className="ck">{i.on && <Icon n="check" s={13} />}</span>{i.label}{i.key && <kbd>{i.key}</kbd>}</button>)}
  </div>
}
export const menuAt = (e: { clientX: number; clientY: number; preventDefault(): void; stopPropagation(): void }, items: MenuItem[]) => { e.preventDefault(); e.stopPropagation(); set({ menu: { x: e.clientX, y: e.clientY, items } }) }
export const menuUnder = (el: HTMLElement, items: MenuItem[]) => { const b = el.getBoundingClientRect(); set({ menu: { x: b.left, y: b.bottom + 4, items } }) }

export function Split({ k, dir, min, max, flip }: { k: 'left' | 'right' | 'bottom' | 'dock'; dir: 'x' | 'y'; min: number; max: number; flip?: boolean }) {
  const mv = (e: PE<HTMLDivElement>) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const s = get().size, d = (dir === 'x' ? e.movementX : e.movementY) * (flip ? -1 : 1); set({ size: { ...s, [k]: clamp(s[k] + d, min, max) } }) }
  const kd = (d: number) => { const s = get().size; const n = { ...s, [k]: clamp(s[k] + d * (flip ? -1 : 1), min, max) }; set({ size: n }); setPref('size', n) }
  return <div className={'split ' + dir} role="separator" aria-orientation={dir === 'x' ? 'vertical' : 'horizontal'} aria-label="Redimensionar painel" tabIndex={0} onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={mv} onPointerUp={() => setPref('size', get().size)} onKeyDown={(e) => { const a = dir === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'], i = a.indexOf(e.key); if (i >= 0) { e.preventDefault(); e.stopPropagation(); kd(i ? 16 : -16) } }} />
}
export function Toasts() {
  const t = useS((s) => s.toasts)
  return <div className="toasts" aria-live="polite">{t.map((x) => <div key={x.id} className={'toast ' + x.kind}><span>{x.text}</span>{x.action && <button type="button" onClick={() => { x.action!.run(); set((s) => ({ toasts: s.toasts.filter((q) => q.id !== x.id) })) }}>{x.action.label}</button>}<Btn icon="x" tip="Dispensar" onClick={() => set((s) => ({ toasts: s.toasts.filter((q) => q.id !== x.id) }))} /></div>)}</div>
}
export const clock = (s: number) => { s = Math.max(0, Math.round(s)); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
export const bytes = (n = 0) => (n > 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB')
