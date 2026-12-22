import { useEffect, useMemo, useRef, useState } from 'react'
import { CAPTION_STYLES, addCaptions, cuesFromProject, parseSubs, toSrt } from '../core/subs.ts'
import { EFFECTS, TRANSITIONS, newEffect } from '../core/effects.ts'
import { clipEnd, getMedia, type MediaKind, type Preset, type Project, type ShapeStyle } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { produce } from 'immer'
import { search } from '../core/search.ts'
import { Btn, Empty, Icon, Section, Select, bytes, clock, menuAt, menuUnder, Seg } from './kit.tsx'
import { addToProject, attempt, edit, fail, frame, get, importFiles, onMedia, placeSound, selected, set, toast, useP, useS, type Media } from './store.ts'
import { api } from './api.ts'
import { drag, makeItem, type Item } from './dnd.ts'
import { Thumb, fxThumb, textThumb, transThumb } from './thumbs.tsx'
import { usePrev } from './monitor.tsx'
import { runCmd } from './menus.ts'
import { Assistant } from './assistant.tsx'
import type { LeftTab } from './store.ts'

const TABS: [LeftTab, string, string][] = [['assistente', 'chat', 'Assistente'], ['midia', 'film', 'Mídia'], ['texto', 'text', 'Texto'], ['elementos', 'shapes', 'Elementos'], ['efeitos', 'fx', 'Efeitos'], ['transicoes', 'trans', 'Transições'], ['sons', 'sound', 'Sons']]
export function Rail() { const l = useS((s) => s.left); return <nav className="rail" aria-label="Bibliotecas">{TABS.map(([k, i, n]) => <button key={k} type="button" className={l === k ? 'on' : ''} aria-current={l === k} onClick={() => set({ left: k })}><Icon n={i} s={19} />{n}</button>)}</nav> }
export function LeftPanel() {
  const l = useS((s) => s.left), w = useS((s) => s.size.left)
  return <aside className="panel" style={{ width: w }} aria-label={TABS.find((t) => t[0] === l)![2]}>{l === 'assistente' ? <Assistant /> : l === 'midia' ? <MediaTab /> : l === 'texto' ? <TextTab /> : l === 'elementos' ? <Elements /> : l === 'efeitos' ? <Effects /> : l === 'transicoes' ? <Transitions /> : <Sounds />}</aside>
}
const Search = ({ v, on, ph }: { v: string; on: (v: string) => void; ph: string }) => <div className="sr"><Icon n="search" s={14} /><input type="search" aria-label={ph} placeholder={ph} value={v} onChange={(e) => on(e.target.value)} /></div>
export const download = (name: string, body: string, type = 'text/plain') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }

// ---------- mídia ----------
const KN: Record<MediaKind, string> = { video: 'Vídeo', image: 'Imagem', audio: 'Áudio', lottie: 'Animação', model3d: '3D', font: 'Fonte', lut: 'LUT' }, KI: Record<MediaKind, string> = { video: 'film', image: 'image', audio: 'music', lottie: 'shapes', model3d: 'cube', font: 'font', lut: 'palette' }
export const ACCEPT = 'video/*,image/*,audio/*,.mkv,.mov,.mxf,.ttf,.otf,.woff,.woff2,.json,.glb,.cube,.svg'
export function pickFiles(on: (f: File[]) => void, accept = ACCEPT, multiple = true) { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => i.files?.length && on([...i.files]); i.click() }
function MediaTab() {
  const p = useS((s) => s.p)!, media = useS((s) => s.media), sel = useS((s) => s.selMedia), ups = useS((s) => s.uploads), jobs = useS((s) => s.jobs), [q, setQ] = useState(''), [k, setK] = useState<'' | MediaKind>(''), [all, setAll] = useState(false), [fold, setFold] = useState(''), [dz, setDz] = useState(false), last = useRef('')
  const inP = new Set(p.media.map((m) => m.id)), folderOf = (id: string) => getMedia(p, id)?.folder ?? ''
  const list = search((all ? Object.values(media) : p.media.map((m) => media[m.id] ?? ({ ...m, ready: {}, offline: true, importedAt: '' } as Media))).filter((m) => (!k || m.kind === k) && (!fold || folderOf(m.id) === fold)), q, (m) => `${m.name} ${KN[m.kind]} ${m.codec ?? ''} ${(m.tags ?? []).join(' ')} ${folderOf(m.id)}`)
  const kinds = [...new Set((all ? Object.values(media) : p.media).map((m) => m.kind))]
  const pick = (e: React.MouseEvent, id: string) => { if (e.ctrlKey || e.metaKey) set({ selMedia: sel.includes(id) ? sel.filter((i) => i !== id) : [...sel, id] }); else if (e.shiftKey && last.current) { const a = list.findIndex((m) => m.id === last.current), b = list.findIndex((m) => m.id === id); set({ selMedia: list.slice(Math.min(a, b), Math.max(a, b) + 1).map((m) => m.id) }); return } else set({ selMedia: [id] }); last.current = id }
  const insert = (ids: string[]) => { addToProject(ids.map((i) => media[i]).filter(Boolean)); edit('Inserir na timeline', (d) => { let at = Math.floor(frame()); for (const i of ids) { const c = O.placeMedia(d, i, at); if (c) at = clipEnd(c) } }) }
  const move = (ids: string[], f: string) => { addToProject(ids.map((i) => media[i]).filter(Boolean)); edit('Mover para pasta', (d) => { for (const m of d.media) if (ids.includes(m.id)) m.folder = f || undefined }) }
  const menu = (e: React.MouseEvent, m: Media) => {
    const ids = sel.includes(m.id) ? sel : [m.id]; if (!sel.includes(m.id)) set({ selMedia: ids }); const used = p.clips.filter((c) => c.mediaId === m.id || c.grade?.lutId === m.id).length
    menuAt(e, [{ label: 'Inserir no cursor', off: m.kind === 'font' || m.kind === 'lut' || m.offline, run: () => insert(ids) }, ...(!inP.has(m.id) ? [{ label: 'Adicionar ao projeto', run: () => addToProject(ids.map((i) => media[i])) }] : []), { label: 'Detalhes e licença…', run: () => set({ dialog: { k: 'midia', a: m.id } }) }, { label: '', sep: true },
      { label: 'Mover para a raiz', off: !folderOf(m.id), run: () => move(ids, '') }, ...p.folders.map((f) => ({ label: `Mover para “${f}”`, off: folderOf(m.id) === f, run: () => move(ids, f) })), { label: 'Nova pasta…', run: () => set({ dialog: { k: 'pasta', a: ids } }) }, { label: '', sep: true },
      { label: used ? `Remover do projeto (em uso em ${used} clipe${used > 1 ? 's' : ''})` : 'Remover do projeto', danger: true, off: !inP.has(m.id) || !!used, run: () => { edit('Remover mídia', (d) => { d.media = d.media.filter((x) => !ids.includes(x.id) || d.clips.some((c) => c.mediaId === x.id)) }); set({ selMedia: [] }) } },
      { label: 'Enviar para a lixeira…', danger: true, off: !!used, run: () => set({ dialog: { k: 'lixeira', a: m.id } }) }])
  }
  return <div style={{ display: 'contents' }}>
    <div className="ph"><h3>Mídia</h3><Btn icon="folder" tip="Nova pasta" onClick={() => set({ dialog: { k: 'pasta', a: [] } })} /><Btn icon="more" tip="Mais opções de importação" onClick={(e) => menuAt(e, [{ label: 'Importar pelo caminho do arquivo…', run: () => set({ dialog: { k: 'caminho' } }) }, { label: 'Mostrar só este projeto', on: !all, run: () => setAll(false) }, { label: 'Mostrar toda a biblioteca do estúdio', on: all, run: () => setAll(true) }])} /><Btn icon="upload" kind="solid" onClick={() => pickFiles((f) => void importFiles(f, fold || undefined))}>Importar</Btn></div>
    <Search v={q} on={setQ} ph="Buscar mídia" />
    <div className="fil"><button type="button" className={'chip' + (k === '' ? ' on' : '')} onClick={() => setK('')}>Tudo</button>{kinds.map((x) => <button key={x} type="button" className={'chip' + (k === x ? ' on' : '')} onClick={() => setK(k === x ? '' : x)}>{KN[x]}</button>)}{p.folders.map((f) => <button key={f} type="button" className={'chip' + (fold === f ? ' on' : '')} onClick={() => setFold(fold === f ? '' : f)} onContextMenu={(e) => menuAt(e, [{ label: 'Excluir pasta (as mídias ficam)', danger: true, run: () => { edit('Excluir pasta', (d) => { d.folders = d.folders.filter((x) => x !== f); for (const m of d.media) if (m.folder === f) m.folder = undefined }); setFold('') } }])}><Icon n="folder" s={12} /> {f}</button>)}</div>
    <div className={'scroll' + (dz ? ' dropz' : '')} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDz(true) } }} onDragLeave={() => setDz(false)} onDrop={(e) => { e.preventDefault(); setDz(false); if (e.dataTransfer.files.length) void importFiles([...e.dataTransfer.files], fold || undefined) }} style={{ display: 'flex', flexDirection: 'column' }}>
      {ups.map((u) => <div key={u.id} className={'job' + (u.error ? ' erro' : '')} style={{ margin: '0 12px 8px' }}><div className="t"><b>{u.name}</b>{u.error ? <Btn icon="x" tip="Dispensar" onClick={() => set((s) => ({ uploads: s.uploads.filter((x) => x.id !== u.id) }))} /> : <small>{u.p < 1 ? Math.round(u.p * 100) + '%' : 'Verificando'}</small>}</div>{u.error ? <small>{u.error}</small> : <div className="prog"><i style={{ width: u.p * 100 + '%' }} /></div>}</div>)}
      {list.length ? <div className="grid">{list.map((m) => { const j = Object.values(jobs).find((x) => x.ref === m.id && (x.status === 'rodando' || x.status === 'fila')); return <button key={m.id} type="button" className={'card' + (sel.includes(m.id) ? ' sel' : '')} title={`${m.name}\n${KN[m.kind]}${m.codec ? ' · ' + m.codec : ''}${m.width ? ` · ${m.width}×${m.height}` : ''}${m.fps ? ` · ${+m.fps.toFixed(2)} fps` : ''} · ${bytes(m.size)}${m.license ? '\nLicença: ' + m.license.license : ''}`} {...drag({ media: sel.includes(m.id) ? sel : [m.id], dur: m.duration || 5 })} onClick={(e) => pick(e, m.id)} onDoubleClick={() => (m.kind === 'font' || m.kind === 'lut' || m.offline ? set({ dialog: { k: 'midia', a: m.id } }) : insert([m.id]))} onContextMenu={(e) => menu(e, m)}>
        <span className="th" style={m.offline ? undefined : m.kind === 'image' ? { backgroundImage: `url(/api/media/${m.id}/view)`, backgroundSize: 'contain' } : m.kind === 'video' && m.ready.strip ? { backgroundImage: `url(/api/media/${m.id}/thumb.jpg)` } : undefined}>{(m.kind !== 'image' && !(m.kind === 'video' && m.ready.strip)) && (m.kind === 'audio' && m.ready.peaks ? <Wave id={m.id} d={m.duration} /> : <Icon n={KI[m.kind]} s={22} />)}{m.duration > 0 && <span className="du">{clock(m.duration)}</span>}{j && <span className="bar" style={{ width: j.progress * 100 + '%' }} />}</span>
        <span className={'cap' + (m.offline ? ' off' : '')}>{m.offline ? 'Ausente: ' : ''}{m.name}</span></button> })}</div>
        : <Empty icon="upload" action={!q && <Btn kind="solid" onClick={() => pickFiles((f) => void importFiles(f))}>Escolher arquivos</Btn>}>{q || k || fold ? 'Nenhuma mídia corresponde a este filtro.' : 'Arraste vídeos, imagens, áudios, fontes, Lottie, GLB ou LUTs para cá. Os originais nunca são alterados.'}</Empty>}
    </div>
  </div>
}
function Wave({ id, d }: { id: string; d: number }) {
  const r = useRef<HTMLCanvasElement>(null)
  useEffect(() => { let on = true; void fetch(`/api/media/${id}/peaks.bin`).then((x) => x.arrayBuffer()).then((b) => { const g = r.current?.getContext('2d'); if (!on || !g) return; const p = new Uint8Array(b); g.fillStyle = '#40b59d'; for (let x = 0; x < 160; x += 2) { let m = 0; const a = Math.floor((x / 160) * p.length), z = Math.max(a + 1, Math.floor(((x + 2) / 160) * p.length)); for (let i = a; i < z; i += Math.max(1, Math.floor((z - a) / 60))) m = Math.max(m, p[i] ?? 0); const h = Math.max(1, (m / 255) * 74); g.fillRect(x, 50 - h / 2, 1.3, h) } }).catch(() => {}); return () => { on = false } }, [id, d])
  return <canvas ref={r} width={160} height={100} />
}

// ---------- texto e legendas ----------
const TEXTS: { k: string; n: string; sample: string; t: NonNullable<Item['text']> }[] = [
  { k: 'titulo', n: 'Título', sample: 'Título', t: { name: 'Seu título', s: { size: 130 }, anim: 'smooth' } }, { k: 'sub', n: 'Subtítulo', sample: 'Subtítulo', t: { name: 'Subtítulo', s: { font: 'Inter Variable', size: 58, weight: 500 }, anim: 'fade', y: 0.12 } },
  { k: 'cine', n: 'Título de cinema', sample: 'CINEMA', t: { name: 'TÍTULO', s: { font: 'Montserrat Variable', weight: 300, size: 120, tracking: 0.3, upper: true }, anim: 'cinematic', out: 'fade' } }, { k: 'imp', n: 'Impacto', sample: 'IMPACTO', t: { name: 'IMPACTO', s: { font: 'Anton', weight: 400, size: 220, upper: true, color: '#ffc857' }, anim: 'scale' } },
  { k: 'kin', n: 'Tipografia cinética', sample: 'Palavra', t: { name: 'Cada palavra entra', s: { font: 'Archivo Black', weight: 400, size: 120 }, anim: 'kinetic' } }, { k: 'maq', n: 'Máquina de escrever', sample: 'Digita_', t: { name: 'Texto digitado letra por letra', s: { font: 'Geist Variable', weight: 500, size: 66 }, anim: 'typewriter' } },
  { k: 'lower', n: 'Identificação', sample: 'Nome', t: { name: 'Nome\nFunção', s: { font: 'Inter Variable', weight: 700, size: 46, boxOn: true, boxColor: '#15161a', boxOpacity: 0.9, align: 'left' }, anim: 'wipe', out: 'fade', y: 0.33 } }, { k: 'grad', n: 'Gradiente', sample: 'Cor', t: { name: 'Gradiente', s: { font: 'Space Grotesk Variable', weight: 700, size: 150, color: '#ff7a45', color2: '#ffc857' }, anim: 'zoom' } },
  { k: 'edit', n: 'Editorial', sample: 'Editorial', t: { name: 'Editorial', s: { font: 'DM Serif Display', weight: 400, size: 140 }, anim: 'tracking' } }, { k: 'mao', n: 'Manuscrito', sample: 'à mão', t: { name: 'Escrito à mão', s: { font: 'Permanent Marker', weight: 400, size: 110 }, anim: 'smooth' } },
  { k: 'cont', n: 'Contador', sample: '100', t: { name: '{n}', s: { font: 'Bebas Neue', weight: 400, size: 260, counterFrom: 0, counterTo: 100 }, anim: 'fade' } }, { k: 'cont2', n: 'Contorno', sample: 'Linha', t: { name: 'Contorno', s: { weight: 900, size: 150, color: '#15161a', strokeW: 12, strokeColor: '#ffffff' }, anim: 'bounce' } },
]
const Card = ({ n, it, thumb, on, onHover, act }: { n: string; it: Item; thumb: () => Promise<ImageBitmap | null>; on?: boolean; onHover?: (v: boolean) => void; act?: () => void }) => <button type="button" className={'card' + (on ? ' on' : '')} title={n} {...drag(it)} onMouseEnter={() => onHover?.(true)} onMouseLeave={() => onHover?.(false)} onFocus={() => onHover?.(true)} onBlur={() => onHover?.(false)} onClick={() => { onHover?.(false); act ? act() : makeItem(it) }}><span className="th"><Thumb get={thumb} /></span><span className="cap">{n}</span></button>
function TextTab() {
  const [st, setSt] = useState('classica'), wh = useS((s) => s.status?.whisper), n = useP((p) => cuesFromProject(p).length)
  const importSrt = () => pickFiles(async ([f]) => { try { const c = parseSubs(await f.text()); if (!c.length) throw new Error('Nenhuma legenda encontrada. Use um arquivo .srt ou .vtt.'); edit('Importar legendas', (p) => void addCaptions(p, c, st)); toast(`${c.length} legendas importadas`, 'ok') } catch (e) { fail(e) } }, '.srt,.vtt', false)
  return <div style={{ display: 'contents' }}><div className="ph"><h3>Texto</h3></div><div className="scroll">
    <Section t="Títulos"><p className="note in">Clique para inserir no cursor ou arraste para a timeline.</p></Section><div className="grid" style={{ paddingTop: 10 }}>{TEXTS.map((x) => <Card key={x.k} n={x.n} it={{ text: x.t, dur: 4 }} thumb={() => textThumb(x.k, x.t.s, x.sample)} />)}</div>
    <Section t="Legendas">
      <Select label="Estilo das legendas" v={st} opts={CAPTION_STYLES.map((s) => [s.id, s.name])} on={(v) => { setSt(v); if (n) edit('Estilo das legendas', (p) => { const c = cuesFromProject(p); addCaptions(p, c, v) }) }} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 6 }}><Btn icon="upload" kind="solid" onClick={importSrt}>Importar SRT ou VTT</Btn><Btn icon="download" kind="solid" disabled={!n} onClick={() => download(get().p!.name + '.srt', toSrt(cuesFromProject(get().p!)))}>Exportar SRT</Btn>{wh && <Btn icon="mic" kind="solid" onClick={() => void runCmd('captions', { style: st }, 'Transcrever legendas')}>Transcrever a fala</Btn>}</div>
      <p className="note in">{wh ? 'A transcrição roda neste computador, com faster-whisper.' : 'A transcrição automática precisa do faster-whisper instalado neste computador. O passo a passo está no README.'}</p>
    </Section></div></div>
}

// ---------- elementos ----------
const ICONS: [string, string][] = [['Coração', 'M50 88C20 64 8 48 8 32a22 22 0 0 1 42-9 22 22 0 0 1 42 9c0 16-12 32-42 56z'], ['Confirmar', 'M14 54 38 78 88 24 76 13 38 54 26 42z'], ['Reproduzir', 'M24 12v76l64-38z'], ['Raio', 'M56 6 18 56h26l-6 38 42-54H52z'], ['Local', 'M50 6a32 32 0 0 0-32 32c0 24 32 56 32 56s32-32 32-56A32 32 0 0 0 50 6zM50 52a14 14 0 1 1 0-28 14 14 0 0 1 0 28z'], ['Balão', 'M12 16h76v52H46L26 88V68H12z'], ['Mais', 'M40 12h20v28h28v20H60v28H40V60H12V40h28z'], ['Gota', 'M50 6C32 34 22 48 22 64a28 28 0 0 0 56 0C78 48 68 34 50 6z']]
const Shape = ({ d, stroke }: { d: string; stroke?: boolean }) => <svg viewBox="0 0 100 100" width="46" height="46" fill={stroke ? 'none' : '#ff7a45'} fillRule="evenodd" stroke={stroke ? '#ff7a45' : 'none'} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
const DATA = [{ label: 'A', value: 40 }, { label: 'B', value: 65 }, { label: 'C', value: 90 }]
function Elements() {
  const S: { n: string; s: Partial<ShapeStyle> & { kind: ShapeStyle['kind'] }; d: string; st?: boolean }[] = [{ n: 'Retângulo', s: { kind: 'rect', w: 560, h: 320 }, d: 'M10 25h80v50H10z' }, { n: 'Cartão', s: { kind: 'rect', w: 640, h: 360, radius: 36, fill: '#1c1e23' }, d: 'M22 25h56a12 12 0 0 1 12 12v26a12 12 0 0 1-12 12H22a12 12 0 0 1-12-12V37a12 12 0 0 1 12-12z' }, { n: 'Círculo', s: { kind: 'ellipse' }, d: 'M50 12a38 38 0 1 1 0 76 38 38 0 0 1 0-76z' }, { n: 'Anel', s: { kind: 'ellipse', noFill: true, strokeW: 14, strokeColor: '#ff7a45' }, d: 'M50 14a36 36 0 1 1 0 72 36 36 0 0 1 0-72z', st: true }, { n: 'Triângulo', s: { kind: 'triangle' }, d: 'M50 14 90 84H10z' }, { n: 'Polígono', s: { kind: 'polygon' }, d: 'M50 10 85 30v40L50 90 15 70V30z' }, { n: 'Estrela', s: { kind: 'star' }, d: 'M50 8l11 30 32 1-25 20 9 31-27-18-27 18 9-31L7 39l32-1z' }, { n: 'Linha', s: { kind: 'line', w: 700, strokeColor: '#ff7a45' }, d: 'M10 50h80', st: true }, { n: 'Seta', s: { kind: 'arrow', w: 500, h: 90, strokeColor: '#ff7a45' }, d: 'M10 50h78M66 28l22 22-22 22', st: true }]
  const C: { n: string; kind: ShapeStyle['kind']; d: string; st?: boolean }[] = [{ n: 'Barras', kind: 'bar', d: 'M14 86V54h16v32zM42 86V34h16v52zM70 86V14h16v72z' }, { n: 'Linhas', kind: 'linechart', d: 'M12 76 36 50l20 12 32-42', st: true }, { n: 'Pizza', kind: 'pie', d: 'M50 12a38 38 0 1 0 38 38H50zM58 6v36h36A37 37 0 0 0 58 6z' }]
  const B = ({ n, it, d, st }: { n: string; it: Item; d: string; st?: boolean }) => <button type="button" className="card" title={n} {...drag(it)} onClick={() => makeItem(it)}><span className="th"><Shape d={d} stroke={st} /></span><span className="cap">{n}</span></button>
  return <div style={{ display: 'contents' }}><div className="ph"><h3>Elementos</h3></div><div className="scroll">
    <div className="cat">Formas</div><div className="grid">{S.map((x) => <B key={x.n} n={x.n} it={{ shape: x.s, dur: 4 }} d={x.d} st={x.st} />)}</div>
    <div className="cat">Gráficos</div><div className="grid">{C.map((x) => <B key={x.n} n={x.n} it={{ shape: { kind: x.kind, w: 800, h: 480, data: DATA }, dur: 5 }} d={x.d} st={x.st} />)}</div>
    <div className="cat">Ícones</div><div className="grid">{ICONS.map(([n, d]) => <B key={n} n={n} it={{ shape: { kind: 'path', path: d, viewBox: 100, w: 300, h: 300 }, dur: 4 }} d={d} />)}</div>
    <div className="cat">Camadas</div><div className="grid"><B n="Camada de ajuste" it={{ layer: 'adjustment', dur: 5 }} d="M50 14 92 36 50 58 8 36zM12 52l38 20 38-20v10L50 84 12 62z" /><B n="Câmera" it={{ layer: 'camera', dur: 5 }} d="M8 28h56v44H8zM68 44l24-14v40L68 56z" /></div>
    <p className="note">Seus vetores SVG, Lottie (.json) e modelos 3D (.glb) entram pela aba Mídia.</p></div></div>
}

// ---------- efeitos ----------
let hov = 0
const peek = (fn: ((p: Project) => void) | null) => { clearTimeout(hov); if (!fn) { usePrev.setState({ p: null }); return } hov = window.setTimeout(() => { const p = get().p; if (p && !get().playing) usePrev.setState({ p: produce(p, (d) => void fn(d as Project)) }) }, 140) }
const targetIds = () => { const s = selected().filter((c) => c.type !== 'audio' && c.type !== 'camera'); if (s.length) return s.map((c) => c.id); const f = frame(), p = get().p!, c = p.clips.filter((x) => x.type !== 'audio' && x.type !== 'camera' && x.start <= f && clipEnd(x) > f).sort((a, b) => p.tracks.findIndex((t) => t.id === b.trackId) - p.tracks.findIndex((t) => t.id === a.trackId))[0]; return c ? [c.id] : [] }
const applyPreset = (x: Preset) => (p: Project) => { const ids = targetIds(); for (const c of p.clips) if (ids.includes(c.id)) { for (const e of x.fx) c.fx.push({ ...structuredClone(JSON.parse(JSON.stringify(e))), id: 'e' + Math.random().toString(36).slice(2) }); if (x.grade) c.grade = JSON.parse(JSON.stringify(x.grade)) } }
function Effects() {
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), presets = useP((p) => p.presets); useEffect(() => () => peek(null), [])
  const cats = [...new Set(EFFECTS.map((e) => e.cat))], list = search(EFFECTS.filter((e) => !cat || e.cat === cat), q, (e) => `${e.name} ${e.kw} ${e.cat}`)
  return <div style={{ display: 'contents' }}><div className="ph"><h3>Efeitos</h3></div><Search v={q} on={setQ} ph="Buscar efeito" />
    <div className="fil"><button type="button" className={'chip' + (cat ? '' : ' on')} onClick={() => setCat('')}>Todos</button>{cats.map((c) => <button key={c} type="button" className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(cat === c ? '' : c)}>{c}</button>)}</div>
    <div className="scroll"><p className="note">Passe o mouse para ver o efeito no monitor. Clique para aplicar ao clipe selecionado.</p>
      {presets.length > 0 && !q && !cat && <><div className="cat">Suas predefinições</div><div className="prs" style={{ padding: '0 12px 8px' }}>{presets.map((x) => <button key={x.id} type="button" className="pr" onMouseEnter={() => peek(applyPreset(x))} onMouseLeave={() => peek(null)} onClick={() => { peek(null); if (!targetIds().length) return toast('Selecione um clipe de imagem.'); edit(x.name, applyPreset(x)) }} onContextMenu={(e) => menuAt(e, [{ label: 'Excluir predefinição', danger: true, run: () => edit('Excluir predefinição', (p) => { p.presets = p.presets.filter((y) => y.id !== x.id) }) }])}>{x.name}</button>)}</div></>}
      {list.length ? <div className="grid">{list.map((e) => <Card key={e.id} n={e.name} it={{ effect: e.id }} thumb={() => fxThumb(e.id)} onHover={(v) => peek(v ? (p) => { const ids = targetIds(); for (const c of p.clips) if (ids.includes(c.id)) c.fx.push(newEffect(e.id)) } : null)} act={() => { const ids = targetIds(); if (!ids.length) return toast('Selecione um clipe de imagem, ou posicione o cursor sobre um.'); set({ sel: ids }); makeItem({ effect: e.id }) }} />)}</div> : <Empty icon="search">Nenhum efeito com esse nome.</Empty>}</div></div>
}
function Transitions() {
  const p = useS((s) => s.p)!, sel = useS((s) => s.sel), cur = p.clips.find((c) => sel.length === 1 && c.id === sel[0])?.transIn?.type; useEffect(() => () => peek(null), [])
  return <div style={{ display: 'contents' }}><div className="ph"><h3>Transições</h3></div><div className="scroll"><p className="note">Selecione o clipe que entra, ou os dois vizinhos, e clique. Também dá para arrastar até o clipe na timeline.</p>
    <div className="grid">{TRANSITIONS.map((t) => <Card key={t.id} n={t.name} it={{ transition: t.id }} on={cur === t.id} thumb={() => transThumb(t.id)} />)}</div>
    <Section t="Aplicar em vários cortes"><div className="prs">{TRANSITIONS.map((t) => <button key={t.id} type="button" className="pr" onClick={() => void runCmd('addTransitions', { type: t.id, where: 'todas' }, `${t.name} em todos os cortes`)}>{t.name}</button>)}</div><p className="note in" style={{ paddingTop: 6 }}>Substitui as transições de todos os cortes da montagem principal.</p></Section></div></div>
}

// ---------- sons ----------
let audio: HTMLAudioElement | null = null
interface OpenSound { id: string; title: string; creator: string; license: string; url: string; duration: number; source: string }
/** busca no Openverse: nada é baixado até o usuário clicar em ouvir ou inserir */
function OpenSounds() {
  const [q, setQ] = useState(''), [l, setL] = useState<OpenSound[] | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [on, setOn] = useState('')
  useEffect(() => () => { audio?.pause() }, [])
  const go = async () => { if (!q.trim()) return; setBusy('q'); setErr(''); try { setL(await api('openverse?q=' + encodeURIComponent(q))) } catch (e) { setErr((e as Error).message); setL(null) } setBusy('') }
  const take = async (s: OpenSound) => { setBusy(s.id); try { const m: Media = await api(`openverse/${s.id}/use`, { method: 'POST' }); onMedia(m); return m } finally { setBusy('') } }
  const play = (s: OpenSound) => attempt(async () => { audio?.pause(); if (on === s.id) { setOn(''); return } const m = await take(s); audio = new Audio(`/api/media/${m.id}/file`); audio.onended = () => setOn(''); await audio.play(); setOn(s.id) })
  const put = (s: OpenSound) => attempt(async () => { const m = await take(s); addToProject([m]); edit('Inserir som', (p) => { const c = O.placeMedia(p, m.id, Math.floor(frame()), undefined, { tag: 'sfx' }); if (c) c.audio.gain = -8 }) })
  return <><form onSubmit={(e) => { e.preventDefault(); void go() }} style={{ display: 'flex', gap: 6, paddingRight: 12 }}><div style={{ flex: 1 }}><Search v={q} on={setQ} ph="Em inglês, ex.: soft wood tap" /></div><button type="submit" className="btn solid" disabled={!q.trim() || busy === 'q'}>Buscar</button></form>
    <div className="scroll"><div className="lst" style={{ paddingTop: 8 }}>{err && <p className="note warn">{err}</p>}{l?.map((s) => <div key={s.id} className="snd" style={{ cursor: 'default' }}><Btn icon={on === s.id ? 'pause' : 'play'} tip={'Baixar e ouvir ' + s.title} disabled={busy === s.id} onClick={() => void play(s)} /><span className="n"><b title={s.title}>{s.title}</b><small>{s.license} · {s.creator} · {s.duration.toFixed(1).replace('.', ',')} s</small></span><Btn icon="plus" tip="Baixar e inserir no cursor" disabled={busy === s.id} onClick={() => void put(s)} /></div>)}{l && !l.length && <p className="note">Nenhum áudio com licença livre para esta busca. Tente palavras mais simples, em inglês.</p>}
      <p className="note">Acervo aberto Openverse. Aparecem só áudios CC0, domínio público e CC BY. Um arquivo só é baixado quando você ouve ou insere, e a origem fica registrada nos créditos do projeto.</p></div></div></>
}
/** Earshot: descreve o som em inglês e ele é criado em código */
function MakeSounds() {
  const [ready, setReady] = useState<boolean | null>(null), [q, setQ] = useState(''), [n, setN] = useState(0), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [r, setR] = useState<{ media: Media; design: string; exact: boolean; notes: string[] } | null>(null)
  useEffect(() => { void api('earshot').then((x) => setReady(x.ready)).catch(() => setReady(false)); return () => { audio?.pause() } }, [])
  const go = async (k: number) => { if (!q.trim() || busy) return; setBusy(true); setErr(''); setN(k); audio?.pause(); try { const x = await api('earshot', { body: { q, n: k } }); onMedia(x.media); setR(x); audio = new Audio(`/api/media/${x.media.id}/file`); void audio.play().catch(() => {}) } catch (e) { setErr((e as Error).message) } setBusy(false) }
  const put = () => { addToProject([r!.media]); edit('Inserir som', (p) => { const c = O.placeMedia(p, r!.media.id, Math.floor(frame()), undefined, { tag: 'sfx' }); if (c) c.audio.gain = -8 }) }
  if (ready === false) return <div className="scroll"><p className="note">O Earshot cria sons em código a partir de uma descrição. É gratuito (MIT) e ainda não está instalado. Feche o estúdio, rode <code>npm run instalar-earshot</code> na pasta dele e abra de novo.</p></div>
  return <><form onSubmit={(e) => { e.preventDefault(); void go(0) }} style={{ display: 'flex', gap: 6, paddingRight: 12 }}><div style={{ flex: 1 }}><Search v={q} on={setQ} ph="Em inglês, ex.: soft wood tap" /></div><button type="submit" className="btn solid" disabled={!q.trim() || busy || !ready}>{busy ? 'Criando…' : 'Criar'}</button></form>
    <div className="scroll"><div className="lst" style={{ paddingTop: 8 }}>{err && <p className="note warn">{err}</p>}{r && <><div className="snd" style={{ cursor: 'default' }}><Btn icon="play" tip="Ouvir" onClick={() => { audio?.pause(); audio = new Audio(`/api/media/${r.media.id}/file`); void audio.play().catch(fail) }} /><span className="n"><b>{r.media.name.replace(/\.wav$/, '')}</b><small>{r.design} · {r.media.duration.toFixed(1).replace('.', ',')} s</small></span><Btn icon="plus" tip="Inserir no cursor" onClick={put} /></div>
      {!r.exact && <p className="note warn">O Earshot não tem exatamente este som; este é o mais próximo. {r.notes.join('. ')}</p>}<p className="note"><button type="button" className="btn" disabled={busy} onClick={() => void go(n + 1)}>Criar outra variação</button></p></>}
      <p className="note">Diga o objeto, a ação e o clima: "a heavy book closing", "soft cloth rustle". O som é seu para usar, inclusive em vídeos comerciais.</p></div></div></>
}
function Sounds() {
  const [src, setSrc] = useState('estudio'), [ov, setOv] = useState('estudio')
  const run = (density: string) => void runCmd('soundDesign', { density, source: ov }, 'Sound design')
  return <div style={{ display: 'contents' }}><div className="ph"><h3>Sons</h3><Btn icon="sound" kind="solid" tip="Analisa a timeline e posiciona um som em cada momento que pede" onClick={(e) => menuUnder(e.currentTarget, [{ label: 'Discreto', run: () => run('discreto') }, { label: 'Equilibrado', run: () => run('equilibrado') }, { label: 'Marcante', run: () => run('marcante') }, { label: '', sep: true }, { label: 'Usar sons do estúdio', on: ov === 'estudio', run: () => setOv('estudio') }, { label: 'Buscar no Openverse e criar o que faltar', on: ov === 'openverse', run: () => setOv('openverse') }, { label: 'Criar tudo com o Earshot', on: ov === 'earshot', run: () => setOv('earshot') }])}>Sonorizar</Btn></div>
    <div style={{ padding: '0 12px 8px' }}><Seg label="Origem dos sons" v={src} opts={[{ v: 'estudio', n: 'Estúdio' }, { v: 'openverse', n: 'Openverse' }, { v: 'criar', n: 'Criar' }]} on={setSrc} /></div>{src === 'estudio' ? <OwnSounds /> : src === 'criar' ? <MakeSounds /> : <OpenSounds />}</div>
}
function OwnSounds() {
  const lib = useS((s) => s.library), [q, setQ] = useState(''), [cat, setCat] = useState(''), [on, setOn] = useState(''), cats = useMemo(() => [...new Set(lib.map((l) => l.cat))], [lib]); useEffect(() => () => { audio?.pause() }, [])
  const list = search(lib.filter((l) => !cat || l.cat === cat), q, (l) => `${l.name} ${l.cat} ${l.kw}`)
  const play = (id: string) => { audio?.pause(); if (on === id) { setOn(''); return } audio = new Audio(`/api/library/${id}.wav`); audio.onended = () => setOn(''); audio.play().then(() => setOn(id)).catch(fail) }
  return <div style={{ display: 'contents' }}><Search v={q} on={setQ} ph="Ex.: impacto cinematográfico profundo" />
    <div style={{ padding: '6px 12px 4px' }}><select aria-label="Categoria" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></div>
    <div className="scroll"><div className="lst">{list.map((l) => <div key={l.id} className="snd" {...drag({ sound: l.id, dur: l.dur })} onDoubleClick={() => void attempt(() => placeSound(l.id, Math.floor(frame())))}><Btn icon={on === l.id ? 'pause' : 'play'} tip={on === l.id ? 'Parar' : 'Ouvir ' + l.name} on={on === l.id} onClick={() => play(l.id)} /><span className="n"><b>{l.name}</b><small>{l.cat} · {l.dur < 10 ? l.dur.toFixed(1) + ' s' : clock(l.dur)}{l.bpm ? ` · ${l.bpm} BPM` : ''}</small></span><Btn icon="plus" tip="Inserir no cursor" onClick={() => void attempt(() => placeSound(l.id, Math.floor(frame())))} /></div>)}</div>{!list.length && <Empty icon="search">Nenhum som encontrado. Tente uma sensação ou um material: “grave”, “metal”, “vento”.</Empty>}
      <p className="note">Biblioteca original do Estúdio Felps, sintetizada por código. Licença CC0: uso livre, inclusive comercial. Gravações próprias entram pela aba Mídia.</p></div></div>
}

