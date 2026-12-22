import { useEffect, useState } from 'react'
import { getMedia, uid, type Project } from '../core/model.ts'
import skills from '../skills/catalog.json'
import licenses from '../skills/licenses.json'
import { search } from '../core/search.ts'
import { Btn, Dialog, Empty, Select, bytes, clock } from './kit.tsx'
import { JobCard } from './export.tsx'
import { api } from './api.ts'
import { addToProject, attempt, edit, get, onMedia, jump, replace, saveNow, set, toast, useS, type Status } from './store.ts'
import { useChat } from './assistant.tsx'
import { setPref } from './store.ts'

const close = () => set({ dialog: null })
/** janela de um campo de texto */
function Ask({ title, label, init = '', ok, on, ph, note }: { title: string; label: string; init?: string; ok: string; on: (v: string) => void | Promise<unknown>; ph?: string; note?: string }) {
  const [v, setV] = useState(init), [b, setB] = useState(false), go = async () => { if (!v.trim()) return; setB(true); await on(v.trim()); setB(false) }
  return <Dialog title={title} foot={<><Btn onClick={close}>Cancelar</Btn><Btn kind="pri" disabled={!v.trim() || b} onClick={() => void go()}>{ok}</Btn></>}><label>{label}<input type="text" autoFocus value={v} placeholder={ph} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void go()} style={{ marginTop: 6 }} /></label>{note && <p className="note in">{note}</p>}</Dialog>
}
export function Dialogs() {
  const d = useS((s) => s.dialog), p = useS((s) => s.p)
  if (!d) return null
  const a = d.a
  switch (d.k) {
    case 'trilha': return <Ask title="Renomear trilha" label="Nome da trilha" init={p!.tracks.find((t) => t.id === a)?.name} ok="Renomear" on={(v) => { edit('Renomear trilha', (q) => { q.tracks.find((t) => t.id === a)!.name = v }); close() }} />
    case 'marcador': return <Ask title="Renomear marcador" label="Nome do marcador" init={p!.markers.find((m) => m.id === a)?.label} ok="Renomear" on={(v) => { edit('Renomear marcador', (q) => { q.markers.find((m) => m.id === a)!.label = v }); close() }} />
    case 'pasta': return <Ask title="Nova pasta" label="Nome da pasta" ok="Criar pasta" on={(v) => { addToProject((a as string[]).map((i) => get().media[i]).filter(Boolean)); edit('Nova pasta', (q) => { if (!q.folders.includes(v)) q.folders.push(v); for (const m of q.media) if (a.includes(m.id)) m.folder = v }); close() }} />
    case 'caminho': return <Ask title="Importar pelo caminho" label="Caminho completo do arquivo neste computador" ph="/Videos/entrevista.mov" ok="Importar" note="Útil para arquivos muito grandes. O estúdio lê o original no lugar e não o altera; não mova o arquivo depois." on={(v) => attempt(async () => { const m = await api('media/path', { body: { path: v } }); onMedia(m); addToProject([m]); close() })} />
    case 'preset': return <Ask title="Salvar predefinição" label="Nome" init="Minha combinação" ok="Salvar" note="Guarda os efeitos e a cor deste clipe no projeto, na aba Efeitos." on={(v) => { const c = p!.clips.find((x) => x.id === a)!; edit('Salvar predefinição', (q) => { q.presets.push(JSON.parse(JSON.stringify({ id: uid('x'), name: v, fx: c.fx, ...(c.grade ? { grade: c.grade } : {}) }))) }); close(); toast('Predefinição salva na aba Efeitos', 'ok') }} />
    case 'lixeira': return <Dialog title="Enviar mídia para a lixeira" foot={<><Btn onClick={close}>Cancelar</Btn><Btn kind="pri" onClick={() => void attempt(async () => { await api('media/' + a, { method: 'DELETE' }); edit('Remover mídia', (q) => { q.media = q.media.filter((m) => m.id !== a) }); set((s) => { const { [a]: _, ...media } = s.media; return { media, selMedia: [] } }); close() })}>Enviar para a lixeira</Btn></>}><p>“{get().media[a]?.name}” sai da biblioteca do estúdio e deixa de estar disponível em todos os projetos que a usam. A cópia fica na pasta lixeira dos dados do estúdio.</p></Dialog>
    case 'midia': return <MediaInfo id={a} />
    case 'versoes': return <Versions p={p!} />
    case 'claude': return <Claude />
    case 'atalhos': return <Shortcuts />
    case 'sobre': return <About />
    case 'tarefas': return <Tasks />
    case 'historico': return <HistoryD />
  }
  return null
}
function MediaInfo({ id }: { id: string }) {
  const m = useS((s) => s.media[id]), [n, setN] = useState(m?.name ?? ''), [l, setL] = useState(m?.license ?? { license: '', source: '', url: '', attribution: '' })
  if (!m) return <Dialog title="Mídia ausente"><p>Este arquivo não está na biblioteca deste computador. Importe-o de novo para continuar usando.</p></Dialog>
  const save = () => attempt(async () => { const r = await api('media/' + id, { method: 'PATCH', body: { name: n, license: l.license ? l : undefined } }); onMedia({ ...m, ...r }); if (getMedia(get().p!, id)) edit('Dados da mídia', (p) => { const q = getMedia(p, id)!; q.name = r.name; if (l.license) q.license = l }); close() })
  const f = (k: 'license' | 'source' | 'url' | 'attribution', t: string, ph: string) => <label>{t}<input type="text" value={l[k] ?? ''} placeholder={ph} onChange={(e) => setL({ ...l, [k]: e.target.value })} style={{ marginTop: 4 }} /></label>
  return <Dialog title="Detalhes e licença" foot={<><Btn onClick={close}>Cancelar</Btn><Btn kind="pri" onClick={() => void save()}>Salvar</Btn></>}><label>Nome<input type="text" value={n} onChange={(e) => setN(e.target.value)} style={{ marginTop: 4 }} /></label><p className="note in">{[m.codec, m.width ? `${m.width}×${m.height}` : '', m.fps ? `${+m.fps.toFixed(2)} fps` : '', m.duration ? clock(m.duration) : '', bytes(m.size), `ID ${m.id}`].filter(Boolean).join(' · ')}</p>{f('license', 'Licença', 'Ex.: CC0, CC BY 4.0, material próprio')}{f('source', 'Origem', 'Ex.: gravação própria, nome do site')}{f('url', 'Endereço', 'https://')}{f('attribution', 'Crédito exigido', 'Nome do autor, se a licença pedir')}</Dialog>
}
function Versions({ p }: { p: Project }) {
  const [l, setL] = useState<{ file: string; at: number; auto: boolean; name: string }[] | null>(null), [n, setN] = useState(''), load = () => attempt(async () => setL(await api(`projects/${p.id}/versions`))); useEffect(() => { void load() }, [])
  return <Dialog title="Versões e backup"><div style={{ display: 'flex', gap: 8 }}><input type="text" aria-label="Nome da versão" placeholder="Nome da versão, ex.: aprovada pelo cliente" value={n} onChange={(e) => setN(e.target.value)} /><Btn kind="pri" disabled={!n.trim()} onClick={() => void saveNow(n.trim()).then((ok) => { if (ok) { setN(''); void load() } })}>Salvar versão</Btn></div>
    <div><Btn icon="save" kind="solid" onClick={() => void attempt(async () => { await saveNow(); const r = await api(`projects/${p.id}/backup`, { method: 'POST' }); toast(`Backup criado em ${r.path} (${bytes(r.bytes)})`, 'ok') })}>Criar backup com as mídias originais</Btn></div>
    {l?.map((v) => <div key={v.file} className="row"><span style={{ flex: 1 }}>{v.name}<small style={{ color: 'var(--t3)', marginLeft: 8 }}>{new Date(v.at).toLocaleString('pt-BR')}</small></span><Btn kind="solid" onClick={() => void attempt(async () => { const q: Project = await api(`projects/${p.id}/versions/${encodeURIComponent(v.file)}`); replace({ ...q, id: p.id, name: p.name }, 'Restaurar versão'); close(); toast('Versão restaurada. Ctrl Z volta ao estado anterior.', 'ok') })}>Restaurar</Btn></div>)}{l && !l.length && <p className="note in">Ainda não há versões. Uma cópia automática é guardada a cada 5 minutos de trabalho.</p>}</Dialog>
}
function Claude() {
  const ai = useS((s) => s.status?.ai), [k, setK] = useState(''), put = (b: object) => attempt(async () => { const r = await api<Status['ai']>('ai/config', { body: b }); set((s) => ({ status: { ...s.status!, ai: r } })); return r })
  return <Dialog title="Conexão com a Claude" foot={<>{ai?.configured && ai.source !== 'ambiente' && <Btn kind="danger" onClick={() => void put({ apiKey: null }).then(() => useChat.setState({ engine: 'local' }))}>Remover chave</Btn>}<Btn onClick={close}>Fechar</Btn><Btn kind="pri" disabled={!k.trim()} onClick={() => void put({ apiKey: k.trim() }).then((r) => { if (r?.configured) { setK(''); useChat.setState({ engine: 'claude' }); setPref('engine', 'claude'); close(); toast('Claude conectada ao assistente', 'ok') } })}>Salvar chave</Btn></>}>
    <p>O assistente local funciona sem isto. Com uma chave da API da Anthropic, a Claude analisa as cenas, vê quadros da edição e toma decisões de montagem mais livres.</p><p className="note in">Estado: {ai?.configured ? `conectada (${ai.source}), modelo ${ai.model}` : 'sem chave'}. O uso da API é cobrado na sua conta da Anthropic.</p>
    <label>Chave da API<input type="password" autoComplete="off" value={k} onChange={(e) => setK(e.target.value)} placeholder="sk-ant-…" style={{ marginTop: 6 }} /></label><p className="note in">A chave fica só neste computador, no servidor local do estúdio, e nunca volta para a tela. A Claude recebe a estrutura do projeto, os textos e os quadros que pedir. Seus arquivos de vídeo não são enviados. O modelo padrão exige retenção de 30 dias pela Anthropic.</p></Dialog>
}
const KEYS: [string, string][] = [['Reproduzir ou pausar', 'Espaço'], ['Voltar, parar, avançar', 'J K L'], ['Quadro anterior e próximo', '← →'], ['Pular 10 quadros', 'Shift ← →'], ['Corte anterior e próximo', '↑ ↓'], ['Início e fim', 'Home End'], ['Selecionar', 'V'], ['Lâmina', 'C'], ['Deslizar conteúdo', 'Y'], ['Dividir no cursor', 'S'], ['Aparar início até o cursor', 'Q'], ['Aparar fim até o cursor', 'W'], ['Excluir', 'Del'], ['Excluir e fechar espaço', 'Shift Del'], ['Copiar, recortar, colar', 'Ctrl C X V'], ['Duplicar', 'Ctrl D'], ['Agrupar, desagrupar', 'Ctrl G, Ctrl Shift G'], ['Ativar ou desativar clipe', 'E'], ['Marcador', 'M'], ['Encaixe magnético', 'N'], ['Desfazer', 'Ctrl Z'], ['Refazer', 'Ctrl Shift Z'], ['Salvar', 'Ctrl S'], ['Selecionar tudo', 'Ctrl A'], ['Aproximar, afastar', '+ −'], ['Ver tudo', 'Shift Z'], ['Tela cheia', 'F'], ['Mover clipe 1 quadro', 'Alt ← →'], ['Pedir ao assistente', 'Ctrl K'], ['Atalhos', '?']]
function Shortcuts() { return <Dialog title="Atalhos de teclado" wide><div className="keys">{KEYS.map(([n, k]) => <div key={n}><span>{n}</span><kbd>{k}</kbd></div>)}</div><p className="note in">No Mac, use Cmd no lugar de Ctrl. Ao arrastar: Alt duplica, Ctrl ignora o encaixe, Alt nas bordas faz ripple. Ctrl com a roda do mouse aproxima a timeline.</p></Dialog> }
function About() {
  const [t, setT] = useState('skills'), [q, setQ] = useState(''), p = useS((s) => s.p), st = useS((s) => s.status), cred = p?.media.filter((m) => m.license && p.clips.some((c) => c.mediaId === m.id)) ?? [], S = skills as any[]
  return <Dialog title="Ferramentas e licenças" wide><Select label="Seção" v={t} opts={[['skills', 'Ferramentas do estúdio'], ['deps', 'Bibliotecas e licenças'], ['creditos', 'Créditos das mídias deste projeto']]} on={setT} />
    {t === 'skills' && <><input type="search" aria-label="Buscar ferramenta" placeholder="Descreva o que você precisa fazer" value={q} onChange={(e) => setQ(e.target.value)} /><table><thead><tr><th>Ferramenta</th><th>Como usar</th><th>Limites</th></tr></thead><tbody>{search(S, q, (s) => `${s.name} ${s.kw} ${s.fn}`).map((s) => <tr key={s.id}><td style={{ minWidth: 130 }}>{s.name}</td><td>{s.use}</td><td style={{ color: 'var(--t2)' }}>{s.limits}</td></tr>)}</tbody></table></>}
    {t === 'deps' && <><table><thead><tr><th>Pacote</th><th>Versão</th><th>Licença</th><th>Uso</th></tr></thead><tbody><tr><td>FFmpeg (instalado por você)</td><td>{st?.ffmpeg.version || 'não encontrado'}</td><td>LGPL ou GPL, conforme a compilação</td><td>uso</td></tr>{licenses.map((l) => <tr key={l.name}><td>{l.name}</td><td>{l.version}</td><td>{l.license}</td><td>{l.use}</td></tr>)}</tbody></table><p className="note in">Os efeitos sonoros e trilhas da biblioteca são originais, com licença CC0.</p></>}
    {t === 'creditos' && (cred.length ? <table><thead><tr><th>Mídia</th><th>Licença</th><th>Origem</th><th>Crédito</th></tr></thead><tbody>{cred.map((m) => <tr key={m.id}><td>{m.name}</td><td>{m.license!.license}</td><td>{m.license!.source}</td><td>{m.license!.attribution}</td></tr>)}</tbody></table> : <Empty icon="info">Nenhuma mídia usada tem licença registrada. Registre em Mídia, menu do arquivo, Detalhes e licença.</Empty>)}</Dialog>
}
function Tasks() { const j = Object.values(useS((s) => s.jobs)).sort((a, b) => b.at - a.at); return <Dialog title="Tarefas em segundo plano">{j.length ? j.slice(0, 30).map((x) => <JobCard key={x.id} j={x} />) : <Empty icon="clock">Nenhuma tarefa nesta sessão.</Empty>}</Dialog> }
function HistoryD() { const past = useS((s) => s.past), fut = useS((s) => s.future), l = useS((s) => s.label), n = [...past.map((h) => h.label), l, ...fut.map((h) => h.label)]; return <Dialog title="Histórico de ações"><p className="note in">Clique em um ponto para voltar ou avançar até ele.</p><div style={{ display: 'flex', flexDirection: 'column' }}>{n.map((x, i) => <button key={i} type="button" className={'btn' + (i === past.length ? ' on' : '')} style={{ justifyContent: 'flex-start', opacity: i > past.length ? 0.55 : 1 }} onClick={() => jump(i)}>{x}</button>).reverse()}</div></Dialog> }

