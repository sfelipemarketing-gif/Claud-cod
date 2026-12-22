import '../engine/fonts.ts'
import './style.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { clipEnd, projectDuration } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { Btn, Menu, Seg, Split, Toasts, menuUnder } from './kit.tsx'
import { act, boot, closeProject, edit, fail, frame, get, player, redo, saveNow, seek, selected, set, setPref, undo, useP, useS, type Workspace } from './store.ts'
import { Home } from './home.tsx'
import { Monitor } from './monitor.tsx'
import { Timeline, zoomRef } from './timeline.tsx'
import { LeftPanel, Rail } from './library.tsx'
import { Inspector, useTab, type Tab } from './inspector.tsx'
import { KeyframeDock } from './keyframes.tsx'
import { MixerDock } from './mixer.tsx'
import { ExportPanel } from './export.tsx'
import { Dialogs } from './dialogs.tsx'

const WS: { v: Workspace; n: string; tab?: Tab }[] = [{ v: 'edicao', n: 'Edição', tab: 'props' }, { v: 'motion', n: 'Motion', tab: 'anim' }, { v: 'cor', n: 'Cor', tab: 'cor' }, { v: 'audio', n: 'Áudio', tab: 'audio' }, { v: 'exportar', n: 'Exportar' }]
function goWs(v: Workspace) { set({ ws: v }); const t = WS.find((w) => w.v === v)!.tab; if (t) useTab.setState({ tab: t }); if (v === 'cor' || v === 'audio') { const s = get(), au = v === 'audio'; if (!s.sel.length) { const f = frame(), c = s.p!.clips.find((x) => x.start <= f && clipEnd(x) > f && (x.type === 'audio') === au && (au || x.type === 'video' || x.type === 'image')); if (c) set({ sel: [c.id] }) } } }
function mode(m: 'inteligente' | 'manual') { set({ mode: m, left: m === 'inteligente' ? 'assistente' : get().left === 'assistente' ? 'midia' : get().left, ...(m === 'inteligente' ? { size: { ...get().size, left: Math.max(400, get().size.left) } } : {}) }); setPref('mode', m) }
function Top() {
  const name = useP((p) => p.name), save = useS((s) => s.save), ws = useS((s) => s.ws), md = useS((s) => s.mode), u = useS((s) => s.past.length), r = useS((s) => s.future.length), last = useS((s) => s.label), next = useS((s) => s.future[0]?.label), jobs = useS((s) => s.jobs), run = Object.values(jobs).filter((j) => j.status === 'rodando' || j.status === 'fila')
  return <header className="top"><button type="button" className="brand" title="Todos os projetos" onClick={() => void closeProject()}><img src="/icone.svg" alt="" />ESTÚDIO FELPS</button><input type="text" className="pname" aria-label="Nome do projeto" key={name} defaultValue={name} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== name) edit('Renomear projeto', (p) => { p.name = v }); else e.target.value = name }} />
    <span className={'save ' + save} role="status">{{ salvo: 'Salvo', salvando: 'Salvando', pendente: 'Salvando', erro: 'Sem salvar' }[save]}</span><Btn icon="undo" tip={u ? `Desfazer: ${last} (Ctrl Z)` : 'Desfazer'} disabled={!u} onClick={undo} /><Btn icon="redo" tip={r ? `Refazer: ${next} (Ctrl Shift Z)` : 'Refazer'} disabled={!r} onClick={redo} />
    <span className="sp" /><Seg label="Área de trabalho" v={ws} opts={WS} on={goWs} /><span className="sp" />
    {run.length > 0 && <Btn onClick={() => set({ dialog: { k: 'tarefas' } })} tip="Ver tarefas"><span className="spin" style={{ margin: 0 }} />{run.length} tarefa{run.length > 1 ? 's' : ''}, {Math.round((run.reduce((a, j) => a + j.progress, 0) / run.length) * 100)}%</Btn>}
    <span className="opt"><Seg label="Modo de edição" v={md} opts={[{ v: 'inteligente', n: 'Inteligente', tip: 'Converse com o assistente' }, { v: 'manual', n: 'Manual', tip: 'Bibliotecas e ferramentas' }]} on={mode} /></span>
    <Btn icon="more" tip="Projeto e ajuda" onClick={(e) => menuUnder(e.currentTarget, [{ label: 'Salvar agora', key: 'Ctrl S', run: () => void saveNow() }, { label: 'Versões e backup…', run: () => set({ dialog: { k: 'versoes' } }) }, { label: 'Histórico de ações…', run: () => set({ dialog: { k: 'historico' } }) }, { label: 'Tarefas em segundo plano…', run: () => set({ dialog: { k: 'tarefas' } }) }, { label: '', sep: true }, { label: 'Atalhos de teclado', key: '?', run: () => set({ dialog: { k: 'atalhos' } }) }, { label: 'Ferramentas e licenças…', run: () => set({ dialog: { k: 'sobre' } }) }, { label: 'Fechar projeto', run: () => void closeProject() }])} /></header>
}
/** atalhos: ignorados em campos de texto */
let jk = 0
function keys(e: KeyboardEvent) {
  const s = get(), t = e.target as HTMLElement; if (!s.p || s.dialog || s.menu) return
  if (t.matches('textarea,select,input:not([type=range]):not([type=checkbox]):not([readonly])')) return
  const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), f = Math.floor(frame()), pl = player.cur, ok = () => e.preventDefault()
  if (c) {
    const m: Record<string, () => void> = { z: () => (e.shiftKey ? redo() : undo()), y: redo, s: () => void saveNow(), c: act.copy, x: () => { act.copy(); act.remove() }, v: act.paste, d: act.duplicate, a: act.all, g: () => (e.shiftKey ? act.ungroup() : act.group()), k: () => { set({ left: 'assistente' }); setTimeout(() => (document.querySelector('.compose textarea') as HTMLElement)?.focus(), 30) } }
    if (m[k]) { ok(); m[k]() } return
  }
  if (t.matches('button') && (k === ' ' || k === 'enter')) { if (k === 'enter' || !t.closest('.trs,.tlb,.top,.rail')) return; t.blur() }
  if (t.matches('input[type=range]') && k.startsWith('arrow')) return
  const nudge = (d: number) => { if (e.altKey && s.sel.length) edit('Mover', (p) => O.moveClips(p, s.sel, d), 'nudge'); else { pl?.pause(); seek(f + d * (e.shiftKey ? 10 : 1)) } }
  const cut = (side: 'l' | 'r') => { const cs = (s.sel.length ? selected(s) : s.p!.clips).filter((x) => x.start < f && clipEnd(x) > f); if (cs.length) edit(side === 'l' ? 'Aparar início' : 'Aparar fim', (p) => { for (const x of cs) O.trim(p, x.id, side, side === 'l' ? f - x.start : f - clipEnd(x)) }) }
  const m: Record<string, () => void> = {
    ' ': () => { if (pl?.playing) pl.pause(); else void pl?.play().catch(fail); jk = 0 }, k: () => { pl?.pause(); jk = 0 }, l: () => { jk = pl?.playing ? Math.min(4, jk * 2 || 2) : 1; pl?.pause(); void pl?.play(jk).catch(fail) }, j: () => { pl?.pause(); jk = 0; seek(f - Math.round(s.p!.settings.fps / 2)) },
    arrowleft: () => nudge(-1), arrowright: () => nudge(1), arrowup: () => act.edge(-1), arrowdown: () => act.edge(1), home: () => seek(0), end: () => seek(projectDuration(s.p!) - 1), delete: () => act.remove(e.shiftKey), backspace: () => act.remove(e.shiftKey),
    v: () => set({ tool: 'selecao' }), c: () => set({ tool: 'lamina' }), y: () => set({ tool: 'deslizar' }), s: act.split, q: () => cut('l'), w: () => cut('r'), m: act.marker, n: () => { set({ snap: !s.snap }); setPref('snap', !s.snap) }, e: () => { if (s.sel.length) edit('Ativar ou desativar', (p) => { const v = !selected(s)[0].enabled; for (const x of p.clips) if (s.sel.includes(x.id)) x.enabled = v }) },
    '+': () => zoomRef.by(1.3), '=': () => zoomRef.by(1.3), '-': () => zoomRef.by(1 / 1.3), z: () => { if (e.shiftKey) zoomRef.fit() }, f: () => { document.fullscreenElement ? void document.exitFullscreen() : void document.getElementById('monitor')?.requestFullscreen().catch(fail) }, '?': () => set({ dialog: { k: 'atalhos' } }), escape: () => set({ sel: [], tool: 'selecao' }),
  }
  if (m[k]) { ok(); m[k]() }
}
function Editor() {
  const ws = useS((s) => s.ws), h = useS((s) => s.size.bottom), online = useS((s) => s.online)
  useEffect(() => { addEventListener('keydown', keys); return () => removeEventListener('keydown', keys) }, [])
  return <div className="app">{!online && <div className="off-bar" role="alert">Sem conexão com o servidor do estúdio. Suas alterações ficam guardadas neste navegador até ele voltar.</div>}<Top />
    <div className="main"><Rail /><LeftPanel /><Split k="left" dir="x" min={230} max={620} /><div className="right-col"><div className="upper"><div className="center"><Monitor /></div><Split k="right" dir="x" min={260} max={560} flip />{ws === 'exportar' ? <ExportPanel /> : <Inspector />}</div>
      <Split k="bottom" dir="y" min={140} max={700} flip /><div className="lower" style={{ height: `min(${h}px, 62vh)` }}><Timeline />{(ws === 'motion' || ws === 'audio') && <><Split k="dock" dir="x" min={320} max={900} flip />{ws === 'motion' ? <KeyframeDock /> : <MixerDock />}</>}</div></div></div></div>
}
function App() {
  const open = useS((s) => !!s.p), id = useS((s) => s.p?.id), [st, setSt] = useState<'carregando' | 'ok' | string>('carregando'), go = () => { setSt('carregando'); boot().then(() => setSt('ok'), (e) => setSt(e.message)) }
  useEffect(go, [])
  if (st !== 'ok') return <div className="empty" style={{ height: '100%' }}><img src="/icone.svg" width={52} alt="Estúdio Felps" />{st === 'carregando' ? <p>Abrindo o estúdio</p> : <><p>{st}</p><Btn kind="solid" onClick={go}>Tentar de novo</Btn></>}</div>
  return <>{open ? <Editor key={id} /> : <Home />}<Dialogs /><Menu /><Toasts /></>
}

createRoot(document.getElementById('root')!).render(<App />)
