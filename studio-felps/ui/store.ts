/** Estado da interface. O projeto é imutável (immer): desfazer/refazer guarda referências, não cópias. */
import { create } from 'zustand'
import { freeze, produce } from 'immer'
import { clipEnd, getMedia, loadProject, newProject, projectDuration, type Clip, type MediaRef, type Project, type Settings } from '../core/model.ts'
import { value, setStatic } from '../core/anim.ts'
import * as O from '../core/ops.ts'
import type { LibSound, Services } from '../core/commands.ts'
import type { Player } from '../engine/player.ts'
import { api, upload } from './api.ts'

export interface Media extends MediaRef { ready: { proxy?: string; audio?: boolean; strip?: number; peaks?: boolean }; offline?: boolean; importedAt: string }
export interface Job { id: string; kind: string; label: string; status: 'fila' | 'rodando' | 'pronto' | 'erro' | 'cancelado'; progress: number; eta?: number; detail?: string; error?: string; ref?: string; result?: any; at: number }
export type Workspace = 'edicao' | 'motion' | 'cor' | 'audio' | 'exportar'
export type LeftTab = 'midia' | 'texto' | 'elementos' | 'efeitos' | 'transicoes' | 'sons' | 'assistente'
export interface Toast { id: number; text: string; kind: 'info' | 'erro' | 'ok'; action?: { label: string; run: () => void } }
interface Hist { p: Project; label: string }
export interface Status { ffmpeg: { ok: boolean; version: string; encoders: string[]; hw: string[] }; ai: { configured: boolean; source: string; model: string }; whisper: boolean; exports: string }
export interface MenuItem { label: string; run?: () => void; off?: boolean; key?: string; danger?: boolean; sep?: boolean; on?: boolean }

const pref = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem('felps:' + k); return v == null ? d : JSON.parse(v) } catch { return d } }
export const setPref = (k: string, v: unknown) => { try { localStorage.setItem('felps:' + k, JSON.stringify(v)) } catch { /* sem espaço: preferências são opcionais */ } }

interface St {
  p: Project | null; past: Hist[]; future: Hist[]; label: string
  sel: string[]; selMedia: string[]; clip: Clip[]
  media: Record<string, Media>; library: (LibSound & { license: string })[]; jobs: Record<string, Job>; uploads: { id: number; name: string; p: number; error?: string }[]
  status?: Status; online: boolean
  mode: 'inteligente' | 'manual'; ws: Workspace; left: LeftTab; tool: 'selecao' | 'lamina' | 'deslizar'
  ppf: number; snap: boolean; loop: boolean; playing: boolean
  save: 'salvo' | 'salvando' | 'pendente' | 'erro'
  busy: string | null; toasts: Toast[]; dialog: { k: string; a?: any } | null; menu: { x: number; y: number; items: MenuItem[] } | null
  size: { left: number; right: number; bottom: number; dock: number }
  view: { guides: boolean; safe: boolean; split: number | null; mask: boolean; res: number; handles: boolean }
}
export const useS = create<St>(() => ({
  p: null, past: [], future: [], label: '', sel: [], selMedia: [], clip: [], media: {}, library: [], jobs: {}, uploads: [], online: true,
  mode: pref('mode', 'manual'), ws: 'edicao', left: 'midia', tool: 'selecao', ppf: 3, snap: pref('snap', true), loop: false, playing: false, save: 'salvo', busy: null, toasts: [], dialog: null, menu: null,
  size: pref('size', { left: 320, right: 344, bottom: 340, dock: 460 }), view: { guides: false, safe: false, split: null, mask: false, res: 0, handles: true },
}))
export const get = useS.getState, set = useS.setState
export const useP = <T,>(f: (p: Project) => T) => useS((s) => f(s.p!))
export const useFrame = create<{ f: number }>(() => ({ f: 0 }))
export const frame = () => useFrame.getState().f
export const player: { cur: Player | null } = { cur: null }
export const seek = (f: number) => { const m = Math.max(0, Math.round(f)); useFrame.setState({ f: m }); player.cur?.seek(m) }

let tid = 0
export function toast(text: string, kind: Toast['kind'] = 'info', action?: Toast['action']) {
  const id = ++tid; set((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text), { id, text, kind, action }].slice(-4) }))
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'erro' ? 9000 : action ? 7000 : 3500)
}
export const fail = (e: unknown) => toast((e as Error).message || 'Algo deu errado.', 'erro')
export const attempt = <T,>(f: () => Promise<T>) => f().catch((e) => { fail(e); return undefined })

// ---------- edição e histórico ----------
let gesture = 0, down = false, lastKey = '', lastAt = 0, base: Project | null = null
addEventListener('pointerdown', () => { gesture++; down = true }, true); addEventListener('pointerup', () => { gesture++; down = false }, true); addEventListener('pointercancel', () => { gesture++; down = false }, true)
function push(prev: Project, p: Project, label: string, key?: string) {
  const s = get(), k = key ? key + gesture : '', merge = !!k && k === lastKey && (down || Date.now() - lastAt < 900)
  lastKey = k; lastAt = Date.now()
  set({ p, label, past: merge ? s.past : [...s.past, { p: prev, label: s.label }].slice(-300), future: [], sel: s.sel.filter((i) => p.clips.some((c) => c.id === i)) })
  dirty()
}
/** altera o projeto e registra no histórico; `key` agrupa um gesto contínuo (arrastar um controle) em uma etapa */
export function edit(label: string, fn: (p: Project) => void, key?: string) {
  const s = get(); if (!s.p) return
  if (s.busy) return toast('Aguarde o Assistente terminar esta edição.')
  if (base) commitLive(label)
  const cur = get().p!; let n: Project
  try { n = produce(cur, (d) => void fn(d as Project)) } catch (e) { return fail(e) }
  if (n !== cur) push(cur, n, label, key)
}
/** pré-visualização durante um arraste: sempre recalculada a partir do estado inicial */
export function live(fn: (p: Project) => void) { const s = get(); if (!s.p || s.busy) return; base ??= s.p; try { set({ p: produce(base, (d) => void fn(d as Project)) }) } catch (e) { fail(e) } }
export function commitLive(label: string) { const b = base, p = get().p; base = null; if (b && p && b !== p) { set({ p: b }); push(b, p, label) } }
export function cancelLive() { if (base) set({ p: base }); base = null }
export const liveBase = () => base ?? get().p!
/** aplica um projeto pronto (resultado do Assistente, versão restaurada) como UMA etapa */
export function replace(p: Project, label: string) { const c = get().p!; push(c, freeze(p, true), label) }
export function undo() { const s = get(); if (s.busy || !s.p || !s.past.length) return; cancelLive(); const h = s.past[s.past.length - 1]; lastKey = ''; set({ p: h.p, label: h.label, past: s.past.slice(0, -1), future: [{ p: s.p, label: s.label }, ...s.future], sel: s.sel.filter((i) => h.p.clips.some((c) => c.id === i)) }); dirty() }
export function redo() { const s = get(); if (s.busy || !s.p || !s.future.length) return; const h = s.future[0]; lastKey = ''; set({ p: h.p, label: h.label, past: [...s.past, { p: s.p, label: s.label }], future: s.future.slice(1), sel: s.sel.filter((i) => h.p.clips.some((c) => c.id === i)) }); dirty() }
/** volta a um ponto do histórico: índice em [...past, atual, ...future] */
export function jump(i: number) { let n = i - get().past.length; while (n < 0) { undo(); n++ } while (n > 0) { redo(); n-- } }

export const localFrame = (c: Clip) => Math.max(0, Math.min(c.dur - 1, Math.floor(frame()) - c.start))
/** propriedade com keyframes grava no cursor; sem keyframes altera o valor base */
export function setProp(ids: string[], path: string, v: number, label: string) {
  edit(label, (p) => { for (const c of p.clips) if (ids.includes(c.id)) { if (c.anim[path]?.length) O.setKeyframe(c, path, localFrame(c), v); else setStatic(c, path, v) } }, ids.join() + path)
}
export const valueNow = (c: Clip, path: string) => value(c, path, frame() - c.start)
export const upd = (id: string, label: string, fn: (c: Clip, p: Project) => void, key?: string) => edit(label, (p) => { const c = p.clips.find((q) => q.id === id); if (c) fn(c, p) }, key && id + key)
export const selected = (s = get()) => s.p?.clips.filter((c) => s.sel.includes(c.id)) ?? []

// ---------- salvamento ----------
let timer = 0, saving = false, again = false
const stash = (id: string) => 'felps:stash:' + id
function dirty() { set({ save: 'pendente' }); clearTimeout(timer); timer = window.setTimeout(() => void saveNow(), 700) }
export async function saveNow(version?: string): Promise<boolean> {
  const p = get().p; if (!p) return true
  clearTimeout(timer)
  if (saving && !version) { again = true; return true }
  saving = true; set({ save: 'salvando' })
  try {
    await api('projects' + (version ? '?versao=' + encodeURIComponent(version) : ''), { method: 'PUT', body: base ?? p }); localStorage.removeItem(stash(p.id))
    set({ save: get().p === p ? 'salvo' : 'pendente' }); return true
  } catch (e) {
    // sem servidor: guarda no navegador e tenta de novo
    try { localStorage.setItem(stash(p.id), JSON.stringify({ ...p, updatedAt: new Date().toISOString() })) } catch { /* projeto maior que a cota local */ }
    set({ save: 'erro' }); timer = window.setTimeout(() => void saveNow(), 4000); if (version) fail(e); return false
  } finally { saving = false; if (again) { again = false; void saveNow() } }
}
addEventListener('pagehide', () => { const s = get(); if (s.p && s.save !== 'salvo') try { localStorage.setItem(stash(s.p.id), JSON.stringify({ ...s.p, updatedAt: new Date().toISOString() })) } catch { /* cota */ } })

export async function openProject(id: string) {
  let p: Project = await api('projects/' + id), recovered = false
  const raw = localStorage.getItem(stash(id))
  if (raw) { try { const q = loadProject(JSON.parse(raw)); if (q.updatedAt > p.updatedAt) { p = q; recovered = true } } catch { /* cópia local inválida */ } localStorage.removeItem(stash(id)) }
  show(p); if (recovered) { dirty(); toast('Recuperei alterações que não tinham sido salvas na última sessão.', 'ok') }
}
export async function createProject(name: string, s: Partial<Settings>) { const p = newProject(name, s); await api('projects', { method: 'PUT', body: p }); show(p) }
function show(p: Project) { base = null; lastKey = ''; set({ p: freeze(p, true), past: [], future: [], label: 'Projeto aberto', sel: [], selMedia: [], save: 'salvo', ws: 'edicao', dialog: null, left: get().mode === 'inteligente' ? 'assistente' : 'midia' }); useFrame.setState({ f: 0 }); history.replaceState(null, '', '#' + p.id); setPref('last', p.id); refreshRefs() }
export async function closeProject() { player.cur?.pause(); await saveNow(); set({ p: null, past: [], future: [], sel: [] }); setPref('last', null); history.replaceState(null, '', location.pathname) }

// ---------- mídia ----------
export const api2 = (path: string, body: object) => api(path, { body })
export const publicRef = (m: Media): MediaRef => { const { ready: _r, offline: _o, importedAt: _i, ...r } = m; return r }
/** o motor precisa saber se o proxy já existe; esse dado não vai para o histórico */
function refreshRefs() { const s = get(); if (s.p) set({ p: { ...s.p, media: s.p.media.map((m) => (s.media[m.id] ? { ...m, ready: s.media[m.id].ready } : m)) } as Project }) }
export function onMedia(m: Media) { set((s) => ({ media: { ...s.media, [m.id]: m } })); if (get().p?.media.some((q) => q.id === m.id)) refreshRefs() }
export const addToProject = (ms: Media[]) => { const p = get().p; if (p && ms.some((m) => !getMedia(p, m.id))) edit(ms.length > 1 ? `Importar ${ms.length} mídias` : 'Importar mídia', (d) => { for (const m of ms) if (!getMedia(d, m.id)) d.media.push(structuredClone({ ...publicRef(m), ready: m.ready }) as MediaRef) }) }
let up = 0
export async function importFiles(files: File[], folder?: string) {
  const got: Media[] = []
  await Promise.all(files.map(async (f) => {
    const id = ++up, st = (q: object) => set((s) => ({ uploads: s.uploads.map((u) => (u.id === id ? { ...u, ...q } : u)) }))
    set((s) => ({ uploads: [...s.uploads, { id, name: f.name, p: 0 }] }))
    try { const m = await upload(f, folder ? { pasta: folder } : {}, (p) => st({ p })); if (folder) m.folder = folder; onMedia(m); got.push(m); set((s) => ({ uploads: s.uploads.filter((u) => u.id !== id) })) } catch (e) { st({ error: (e as Error).message }) }
  }))
  if (got.length) { addToProject(got.sort((a, b) => files.findIndex((f) => f.name === a.name) - files.findIndex((f) => f.name === b.name))); set({ selMedia: got.map((m) => m.id) }) }
  return got
}
export async function useLibrary(id: string): Promise<Media> { const m: Media = await api(`library/${id}/use`, { method: 'POST' }); onMedia(m); return m }
export async function placeSound(id: string, f: number, trackId?: string) {
  const l = get().library.find((s) => s.id === id)!, m = await useLibrary(id)
  edit('Inserir som', (p) => { if (!getMedia(p, m.id)) p.media.push(structuredClone(publicRef(m))); const t = trackId ?? (l.kind === 'trilha' ? p.tracks.find((q) => q.name === 'Trilha' && !q.locked)?.id : undefined), c = O.placeMedia(p, m.id, f, t, { tag: l.kind === 'trilha' ? 'trilha' : 'sfx', name: l.name }); if (c) c.audio.gain = l.kind === 'trilha' ? -12 : -6 })
}
export const services = (): Services => ({
  analyze: (id) => api(`media/${id}/analysis`), library: get().library, useSound: async (id) => publicRef(await useLibrary(id)),
  makeSound: async (q, max, n) => { const m = await api('earshot/pick', { body: { q, max, n } }); if (m) { onMedia(m); return publicRef(m) } },
  openSound: async (q, max) => { const m = await api('openverse/pick', { body: { q, max } }); if (m) { onMedia(m); return publicRef(m) } },
  matchCut: (a, ta, b, from, to) => api('matchcut', { body: { a, ta, b, from, to } }),
  derive: async (id, op, from, dur) => { const m = await api(`media/${id}/derive`, { body: { op, from, dur } }); onMedia(m); return publicRef(m) },
  ...(get().status?.whisper ? { transcribe: (id: string) => api(`media/${id}/transcribe`, { body: {} }) } : {}),
})

// ---------- conexão ----------
export async function boot() {
  const h264 = MediaSource.isTypeSupported('video/mp4; codecs="avc1.640028"')
  await api('client', { body: { h264 } })
  const [status, media, library] = await Promise.all([api<Status>('status'), api<Media[]>('media'), api('library')])
  set({ status, library, media: Object.fromEntries(media.map((m) => [m.id, m])) })
  const es = new EventSource('/api/events')
  es.onmessage = (e) => { const d = JSON.parse(e.data); if (d.type === 'jobs') set({ jobs: Object.fromEntries(d.jobs.map((j: Job) => [j.id, j])) }); else if (d.type === 'job') { set((s) => ({ jobs: { ...s.jobs, [d.job.id]: d.job } })); if (d.job.status === 'erro' && d.job.kind !== 'render') toast(`${d.job.label}: ${d.job.error}`, 'erro') } else if (d.type === 'media') onMedia(d.media) }
  es.onopen = () => { if (!get().online) { set({ online: true }); if (get().save === 'erro') void saveNow() } }; es.onerror = () => set({ online: false })
  const id = location.hash.slice(1) || pref<string | null>('last', null)
  if (id) await openProject(id).catch(() => { history.replaceState(null, '', location.pathname); setPref('last', null) })
}

// ---------- ações compartilhadas ----------
export const targetsAt = () => { const s = get(); return s.sel.length ? s.sel : (s.p?.clips.filter((c) => c.start < frame() && clipEnd(c) > frame()).map((c) => c.id) ?? []) }
export const act = {
  split() { const f = Math.floor(frame()), t = targetsAt(); if (!get().p!.clips.some((c) => t.includes(c.id) && c.start < f && clipEnd(c) > f)) return toast('Posicione o cursor sobre um clipe para dividir.'); edit('Dividir', (p) => void O.splitAll(p, f, t)) },
  remove(ripple = false) { const s = get().sel; if (s.length) edit(ripple ? 'Excluir e fechar espaço' : 'Excluir', (p) => O.removeClips(p, s, ripple)) },
  duplicate() { const s = get().sel; if (!s.length) return; let n: string[] = []; edit('Duplicar', (p) => { n = O.duplicate(p, s) }); set({ sel: n }) },
  copy() { const c = selected(); if (c.length) { set({ clip: c }); toast(c.length > 1 ? `${c.length} clipes copiados` : 'Clipe copiado') } },
  paste() { const c = get().clip; if (!c.length) return; let n: string[] = []; edit('Colar', (p) => { n = O.pasteClips(p, c, Math.floor(frame())) }); set({ sel: n }) },
  group() { const s = get().sel; if (s.length > 1) edit('Agrupar', (p) => O.group(p, s)) },
  ungroup() { const s = get().sel; edit('Desagrupar', (p) => O.ungroup(p, s)) },
  marker() { const f = Math.floor(frame()); edit('Marcador', (p) => { const i = p.markers.findIndex((m) => m.f === f); if (i >= 0) p.markers.splice(i, 1); else p.markers.push({ id: 'k' + Date.now(), f, label: `Marcador ${p.markers.length + 1}`, color: '#ffc857' }) }) },
  edge(d: -1 | 1) { const p = get().p!, f = Math.floor(frame()), e = [...new Set(p.clips.flatMap((c) => [c.start, clipEnd(c)]).concat(0, projectDuration(p)))].sort((a, b) => a - b); const t = d > 0 ? e.find((x) => x > f) : e.filter((x) => x < f).pop(); if (t != null) seek(t) },
  all() { set({ sel: get().p!.clips.map((c) => c.id) }) },
}
if (import.meta.env.DEV || location.hostname === 'localhost' || location.hostname === '127.0.0.1') (window as any).__felps = { get, set, edit, seek, player, frame }
