import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { execute, interpret, type Plan, type Step, type StepResult } from '../core/director.ts'
import { agent, type Msg } from '../core/agent.ts'
import { cmd, type Ctx } from '../core/commands.ts'
import { search } from '../core/search.ts'
import { projectDuration, type Project } from '../core/model.ts'
import skills from '../skills/catalog.json'
import { Btn, Icon, Seg, menuAt } from './kit.tsx'
import { api } from './api.ts'
import { fail, frame, get, player, replace, services, set, setPref, toast, undo, useS } from './store.ts'
import { usePrev } from './monitor.tsx'

interface Item { id: number; ask: string; plan?: Plan; steps: (Step & { state: 'espera' | 'fazendo' | 'ok' | 'erro' | 'fora'; msg?: string })[]; text?: string; warn: string[]; questions: string[]; state: 'plano' | 'fazendo' | 'pronto' | 'erro'; error?: string; before?: Project; after?: Project }
interface Chat { list: Item[]; msgs: Msg[]; pid?: string; review: boolean; engine: 'local' | 'claude'; abort?: AbortController }
export const useChat = create<Chat>(() => ({ list: [], msgs: [], review: localStorage.getItem('felps:review') === 'true', engine: (localStorage.getItem('felps:engine') as string) === '"claude"' ? 'claude' : 'local' }))
let nid = 0
const patch = (id: number, q: Partial<Item> | ((i: Item) => Partial<Item>)) => useChat.setState((s) => ({ list: s.list.map((i) => (i.id === id ? { ...i, ...(typeof q === 'function' ? q(i) : q) } : i)) }))

/** quadros reais da composição para a Claude ver; usa o próprio monitor */
async function frames(p: Project, secs: number[]) {
  const pl = player.cur!, keep = frame(), out: { t: number; jpeg: string }[] = []
  usePrev.setState({ p }); const o = pl.opts; pl.opts = {}
  try { for (const t of secs) { pl.seek(Math.min(Math.max(0, projectDuration(p) - 1), Math.round(t * p.settings.fps))); await pl.settle(); const c = document.createElement('canvas'), k = Math.min(1, 640 / Math.max(p.settings.width, p.settings.height)); c.width = p.settings.width * k; c.height = p.settings.height * k; pl.comp.present(p, Math.floor(pl.frame), pl.pool, {}); c.getContext('2d')!.drawImage(pl.comp.canvas, 0, 0, c.width, c.height); out.push({ t, jpeg: c.toDataURL('image/jpeg', 0.8).split(',')[1] }) } } finally { pl.opts = o; usePrev.setState({ p: null }); pl.seek(keep) }
  return out
}
function openExport(res?: number) { set({ ws: 'exportar' }); dispatchEvent(new CustomEvent('felps:exportar', { detail: { res } })) }

export async function ask(text: string) {
  const s = get(), p = s.p; if (!p || s.busy || !text.trim()) return
  const id = ++nid, { engine, review } = useChat.getState(); if (useChat.getState().pid !== p.id) useChat.setState({ list: [], msgs: [], pid: p.id })
  player.cur?.pause()
  if (engine === 'claude') {
    useChat.setState((c) => ({ list: [...c.list, { id, ask: text, steps: [], warn: [], questions: [], state: 'fazendo' }] }))
    const ab = new AbortController(); useChat.setState({ abort: ab }); set({ busy: 'Claude editando' })
    const warn: string[] = [], x: Ctx = { p: structuredClone(p), svc: services(), sel: [...s.sel], selMedia: s.selMedia, playhead: Math.floor(frame()), warn: (m) => { if (!warn.includes(m)) warn.push(m) } }
    try {
      const r = await agent(useChat.getState().msgs, text, x, { turn: (b) => api('ai/turn', { body: b, signal: ab.signal }), frames, aborted: () => ab.signal.aborted, onText: (t) => patch(id, { text: t }), onStep: (r) => patch(id, (i) => ({ steps: [...i.steps, { ...r, state: 'ok' }] })) })
      set({ busy: null }); if (r.results.length) replace(x.p, 'Claude: ' + text.slice(0, 40))
      useChat.setState({ msgs: r.messages }); patch(id, { state: 'pronto', text: r.text, warn, before: p, after: r.results.length ? get().p! : undefined })
    } catch (e) { set({ busy: null }); patch(id, { state: 'erro', error: ab.signal.aborted ? 'Interrompido. Nada foi alterado.' : (e as Error).message }) } finally { set({ busy: null }); useChat.setState({ abort: undefined }) }
    return
  }
  const plan = interpret(text, { p, sel: s.sel, playhead: Math.floor(frame()) })
  useChat.setState((c) => ({ list: [...c.list, { id, ask: text, plan, steps: plan.steps.map((q) => ({ ...q, state: 'espera' })), warn: plan.notes, questions: plan.ask, state: plan.steps.length && review ? 'plano' : plan.steps.length ? 'fazendo' : 'pronto' }] }))
  if (!plan.steps.length) { if (plan.exporting) openExport(plan.exporting.res); return }
  if (!review) await run(id)
}
async function run(id: number) {
  const it = useChat.getState().list.find((i) => i.id === id)!, s = get(), p = s.p!, ab = new AbortController(), steps = it.steps.filter((q) => q.state !== 'fora'), idx = it.steps.map((q, i) => (q.state !== 'fora' ? i : -1)).filter((i) => i >= 0)
  patch(id, { state: 'fazendo' }); useChat.setState({ abort: ab }); set({ busy: 'Assistente editando' })
  try {
    const r = await execute(p, steps, { svc: services(), sel: s.sel, selMedia: s.selMedia, playhead: Math.floor(frame()), signal: ab.signal, onStep: (i, q) => patch(id, (t) => ({ steps: t.steps.map((z, k) => (k === idx[i] ? { ...z, state: q ? (q.ok ? 'ok' : 'erro') : 'fazendo', msg: q?.msg } : z)) })) })
    set({ busy: null }); if (r.changed) { replace(r.project, 'Assistente: ' + it.ask.slice(0, 40)); set({ sel: r.sel }) }
    patch(id, (t) => ({ state: 'pronto', warn: [...new Set([...t.warn, ...r.warnings, ...r.review])], questions: [...new Set([...t.questions, ...r.questions])], before: p, after: r.changed ? get().p! : undefined }))
    if (it.plan?.exporting) openExport(it.plan.exporting.res)
  } catch (e) { set({ busy: null }); patch(id, { state: 'erro', error: ab.signal.aborted ? 'Interrompido. Nada foi alterado.' : (e as Error).message }) } finally { set({ busy: null }); useChat.setState({ abort: undefined }) }
}
const SUG = ['Monte um Reels de 30 segundos com cortes rápidos, música e transições', 'Transforme em vertical mantendo o assunto no centro', 'Aplique um look cinematográfico em tudo e uma trilha ambiente', 'Adicione o título “…” com animação de cinema no começo']
const hint = (u: string) => search(skills as { name: string; kw: string; use: string }[], u, (s) => s.name + ' ' + s.kw)[0]

export function Assistant() {
  const { list, engine, review, pid } = useChat(), p = useS((s) => s.p)!, busy = useS((s) => s.busy), ai = useS((s) => s.status?.ai), [t, setT] = useState(''), end = useRef<HTMLDivElement>(null), items = pid === p.id ? list : [], eng = engine === 'claude' && ai?.configured ? 'claude' : 'local'
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [items])
  useEffect(() => { if (engine === 'claude' && ai && !ai.configured) useChat.setState({ engine: 'local' }) }, [ai, engine])
  const go = () => { if (!t.trim() || busy) return; void ask(t.trim()).catch(fail); setT('') }
  return <div style={{ display: 'contents' }}>
    <div className="ph"><h3>Assistente</h3><Seg label="Motor do assistente" v={eng} opts={[{ v: 'local', n: 'Local', tip: 'Interpreta o pedido neste computador, sem internet' }, { v: 'claude', n: 'Claude', tip: 'Usa a API da Claude para decisões de edição mais livres' }]} on={(v) => { if (v === 'claude' && !ai?.configured) set({ dialog: { k: 'claude' } }); else { useChat.setState({ engine: v as 'local' }); setPref('engine', v) } }} /><Btn icon="gear" tip="Opções do assistente" onClick={(e) => menuAt(e, [{ label: 'Revisar o plano antes de executar', on: review, run: () => { useChat.setState({ review: !review }); setPref('review', !review) } }, { label: 'Conexão com a Claude…', run: () => set({ dialog: { k: 'claude' } }) }, { label: 'Limpar conversa', off: !items.length || !!busy, run: () => useChat.setState({ list: [], msgs: [] }) }])} /></div>
    <div className="chat">
      {!items.length && <><p style={{ color: 'var(--t2)' }}>Descreva o resultado que você quer. A edição aparece na timeline e continua toda ajustável à mão.</p><div className="sug">{SUG.map((s) => <button key={s} type="button" onClick={() => setT(s)}>{s}</button>)}</div></>}
      {items.map((i) => <div key={i.id} style={{ display: 'contents' }}><div className="me">{i.ask}</div><div className="ai">
        {i.steps.length > 0 && <div className="steps">{i.steps.map((s, k) => <div key={k} title={s.why}>{s.state === 'fazendo' ? <span className="spin" /> : s.state === 'ok' ? <span className="ok"><Icon n="check" s={15} /></span> : s.state === 'erro' ? <span className="no"><Icon n="x" s={15} /></span> : i.state === 'plano' ? <input type="checkbox" aria-label={'Incluir ' + cmd(s.cmd).title} checked={s.state !== 'fora'} onChange={(e) => patch(i.id, (z) => ({ steps: z.steps.map((q, n) => (n === k ? { ...q, state: e.target.checked ? 'espera' : 'fora' } : q)) }))} /> : <span />}<span>{cmd(s.cmd).title}</span><small>{(skills as { id: string; name: string }[]).find((x) => x.id === cmd(s.cmd).skill)?.name}</small>{(s.msg || i.state === 'plano') && <span className="m">{(s.msg ?? s.why)?.replace(/ ?\(id [^)]*\)/g, '')}</span>}</div>)}</div>}
        {i.state === 'plano' && <div style={{ display: 'flex', gap: 6 }}><Btn kind="pri" disabled={!!busy || !i.steps.some((s) => s.state !== 'fora')} onClick={() => void run(i.id)}>Executar plano</Btn><Btn onClick={() => patch(i.id, { state: 'pronto', steps: i.steps.map((s) => ({ ...s, state: 'fora' })) })}>Descartar</Btn></div>}
        {i.state === 'fazendo' && !i.steps.some((s) => s.state === 'fazendo') && <div style={{ display: 'flex', gap: 8, color: 'var(--t2)' }}><span className="spin" />Pensando na edição</div>}
        {i.text && <p>{i.text}</p>}
        {i.error && <p style={{ color: 'var(--er)' }}>{i.error}</p>}
        {i.questions.map((q) => <p key={q} className="asks">{q}</p>)}
        {i.plan?.unknown.map((u) => { const h = hint(u); return <p key={u} style={{ color: 'var(--t2)' }}>Não entendi “{u}”.{h ? ` Pode estar em ${h.name}: ${h.use.charAt(0).toLowerCase() + h.use.slice(1)}` : ' Tente dizer a ação e o alvo, ou use a edição manual.'}</p> })}
        {i.warn.length > 0 && <div className="warns">{i.warn.map((w) => <span key={w}>{w}</span>)}</div>}
        {i.state === 'pronto' && !i.steps.length && !i.questions.length && !i.plan?.unknown.length && !i.text && <p>{i.plan?.exporting ? 'Abri a área de exportação.' : 'Não encontrei nenhuma ação nesse pedido. Diga o que mudar, por exemplo “corte os silêncios”.'}</p>}
        {i.after && p === i.after && <div><Btn icon="undo" kind="solid" onClick={() => { undo(); toast('Edição do assistente desfeita') }}>Desfazer esta edição</Btn></div>}
      </div></div>)}
      <div ref={end} />
    </div>
    <div className="compose"><textarea aria-label="Pedido ao assistente" placeholder="Ex.: corte os silêncios, coloque uma trilha calma e um título na abertura" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go() } }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="note in" style={{ flex: 1 }}>{eng === 'claude' ? 'A Claude recebe o projeto e quadros da edição.' : 'Funciona sem internet.'}</span>{busy ? <Btn kind="solid" onClick={() => useChat.getState().abort?.abort()} disabled={!useChat.getState().abort}>Interromper</Btn> : <Btn icon="send" kind="pri" disabled={!t.trim()} onClick={go}>Enviar</Btn>}</div></div>
  </div>
}
