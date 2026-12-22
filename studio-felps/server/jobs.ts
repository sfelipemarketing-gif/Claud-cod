/** Fila de processos em segundo plano com progresso (SSE), cancelamento e limite de simultaneidade. */
import type { ServerResponse } from 'node:http'
import { availableParallelism } from 'node:os'
import { uid } from '../core/model.ts'

export interface Job { id: string; kind: string; label: string; status: 'fila' | 'rodando' | 'pronto' | 'erro' | 'cancelado'; progress: number; eta?: number; detail?: string; error?: string; ref?: string; result?: unknown; at: number }
type Work = (r: (p: number, detail?: string) => void, signal: AbortSignal) => Promise<unknown>

const jobs = new Map<string, Job>(), ctl = new Map<string, AbortController>(), wait: { job: Job; work: Work; heavy: boolean; done: (v: unknown) => void; fail: (e: Error) => void }[] = []
const clients = new Set<ServerResponse>()
let running = 0, renders = 0
const MAX = Math.max(2, Math.floor(availableParallelism() / 2))

export function events(res: ServerResponse) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
  res.write(`data: ${JSON.stringify({ type: 'jobs', jobs: list() })}\n\n`)
  clients.add(res)
  const t = setInterval(() => res.write(': ping\n\n'), 20000)
  res.on('close', () => { clients.delete(res); clearInterval(t) })
}
export function emit(e: object) { const s = `data: ${JSON.stringify(e)}\n\n`; for (const c of clients) c.write(s) }
export const list = () => [...jobs.values()].slice(-60)
export const getJob = (id: string) => jobs.get(id)
export function cancel(id: string) {
  ctl.get(id)?.abort()
  const i = wait.findIndex((w) => w.job.id === id)
  if (i >= 0) { const [w] = wait.splice(i, 1); w.job.status = 'cancelado'; emit({ type: 'job', job: w.job }); w.fail(new Error('Cancelado')) }
}
export function enqueue<T>(kind: string, label: string, work: (r: (p: number, detail?: string) => void, s: AbortSignal) => Promise<T>, ref?: string, id = uid('j')): { job: Job; promise: Promise<T> } {
  const job: Job = { id, kind, label, status: 'fila', progress: 0, ref, at: Date.now() }
  jobs.set(job.id, job)
  if (jobs.size > 300) for (const [k, j] of jobs) { if (jobs.size <= 200) break; if (!['fila', 'rodando'].includes(j.status)) jobs.delete(k) }
  const promise = new Promise<T>((done, fail) => wait.push({ job, work, heavy: kind === 'render', done: done as (v: unknown) => void, fail }))
  promise.catch(() => {})
  emit({ type: 'job', job }); pump()
  return { job, promise }
}
function pump() {
  for (let i = 0; i < wait.length && running < MAX; ) {
    const w = wait[i]
    if (w.heavy && renders) { i++; continue } // um render por vez
    wait.splice(i, 1); start(w)
  }
}
async function start({ job, work, heavy, done, fail }: (typeof wait)[number]) {
  running++; if (heavy) renders++
  const c = new AbortController(), t0 = Date.now()
  let last = 0
  ctl.set(job.id, c); job.status = 'rodando'; emit({ type: 'job', job })
  try {
    job.result = await work((p, d) => {
      job.progress = p; if (d) job.detail = d
      job.eta = p > 0.03 ? ((Date.now() - t0) / 1000) * (1 / p - 1) : undefined
      if (Date.now() - last > 200) { last = Date.now(); emit({ type: 'job', job }) }
    }, c.signal)
    if (c.signal.aborted) throw new Error('Cancelado')
    job.status = 'pronto'; job.progress = 1; done(job.result)
  } catch (e) {
    job.status = c.signal.aborted ? 'cancelado' : 'erro'; job.error = (e as Error).message; fail(e as Error)
  } finally {
    running--; if (heavy) renders--
    ctl.delete(job.id); emit({ type: 'job', job }); pump()
  }
}
