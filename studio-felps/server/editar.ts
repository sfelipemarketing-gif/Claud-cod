/**
 * Edição sem interface, com os mesmos comandos do assistente. O projeto fica salvo e pode ser ajustado depois ou aberto no estúdio.
 * npm run editar -- [arquivos...] [--projeto id] [--nome "Nome"] [--pedido "texto"] [--passos passos.json] [--saida video.mp4] [--res 1080]
 * npm run editar -- --comandos   lista os comandos aceitos em passos.json: [{ "cmd": "addTitle", "args": { ... } }]
 */
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { check, snapshot } from '../core/agent.ts'
import { COMMANDS } from '../core/commands.ts'
import { describe, execute, interpret, type Step } from '../core/director.ts'
import { newProject, projectDuration, type Project } from '../core/model.ts'
import { defRender, type RenderSettings } from '../core/render.ts'
import { startServer } from './app.ts'
import { buildUi } from './build.ts'
import { getJob } from './jobs.ts'
import * as M from './media.ts'
import { readProject, saveProject } from './projects.ts'
import { startRender } from './render.ts'
import { services } from './services.ts'

const s = { type: 'string' } as const, { values: o, positionals: files } = parseArgs({ allowPositionals: true, options: { projeto: s, nome: s, pedido: s, passos: s, saida: s, res: s, comandos: { type: 'boolean' } } })
if (o.comandos) { for (const c of COMMANDS) console.log(`${c.name}: ${c.desc}\n  ${JSON.stringify(c.props)}${c.req?.length ? `\n  obrigatórios: ${c.req.join(', ')}` : ''}`); process.exit(0) }
const bad = (m: string): never => { console.error('Erro: ' + m); process.exit(2) }
if (!files.length && !o.projeto) bad('informe os arquivos ou --projeto id')
for (const f of files) if (!existsSync(f)) bad('arquivo não encontrado: ' + f)
if (o.saida && (!['.mp4', '.mov', '.webm'].includes(extname(o.saida).toLowerCase()) || files.some((f) => resolve(f) === resolve(o.saida!)))) bad('a saída precisa ser .mp4, .mov ou .webm e nunca pode ser um dos originais')
const steps: Step[] = o.passos ? (JSON.parse(readFileSync(o.passos, 'utf8')) as Step[]).map((x) => ({ cmd: x.cmd, args: x.args ?? {}, why: x.why ?? '' })) : []
for (const x of steps) { if (!COMMANDS.some((c) => c.name === x.cmd)) bad('comando desconhecido: ' + x.cmd); try { check(x.cmd, x.args) } catch (e) { bad(`${x.cmd}: ${(e as Error).message} (veja --comandos)`) } }

const { port, close } = await startServer({ port: 0 }); let code = 0
try {
  let p: Project = o.projeto ? readProject(o.projeto) : newProject(o.nome ?? 'Edição ' + new Date().toISOString().slice(0, 10)); if (o.projeto && o.nome) p.name = o.nome
  const added: string[] = []
  for (const f of files) { const m = await M.importPath(resolve(f)); await M.settled(m.id); const r = M.publicRef(M.meta(m.id)); p.media.push(r); added.push(r.id); console.log(`Mídia ${r.id}: ${r.name} (${r.kind}${r.duration ? `, ${r.duration.toFixed(1)}s` : ''}${r.width ? `, ${r.width}×${r.height}` : ''})`) }
  const run = async (l: Step[]) => {
    const r = await execute(p, l, { svc: services(), sel: [], selMedia: added, playhead: 0 }); p = r.project
    for (const x of r.results) { console.log(`${x.ok ? 'OK' : 'FALHOU'} ${x.cmd}: ${x.msg}`); if (!x.ok) code = 1 }
    for (const w of r.warnings) console.log('Aviso: ' + w); for (const w of r.review) console.log('Revisar: ' + w)
  }
  if (o.pedido) { const q = interpret(o.pedido, { p, sel: [], playhead: 0 }); for (const u of q.unknown) { console.log('NÃO ENTENDIDO: ' + u); code = 1 } for (const u of [...q.ask, ...q.notes]) console.log('Observação: ' + u); await run(q.steps) }
  if (steps.length) await run(steps)
  saveProject(p, o.projeto ? 'Antes do ajuste' : undefined)
  console.log(`Projeto: ${p.id}\n${describe(p)}\n${JSON.stringify(snapshot(p))}`)
  if (o.saida) {
    await buildUi()
    const q: RenderSettings = { ...defRender(p, projectDuration(p)), format: extname(o.saida).slice(1).toLowerCase() as RenderSettings['format'] }
    if (q.format === 'mov') { q.vcodec = 'prores'; q.acodec = 'pcm' } else if (q.format === 'webm') q.vcodec = 'vp9'
    if (o.res) { const k = +o.res / Math.min(q.width, q.height); if (!(k > 0)) throw new Error('--res inválido'); q.width *= k; q.height *= k }
    const j = startRender(p, q, port); let last = -1
    while (['fila', 'rodando'].includes(getJob(j.id)!.status)) { await new Promise((r) => setTimeout(r, 300)); const n = Math.floor(getJob(j.id)!.progress * 10) * 10; if (n !== last) console.log(`${(last = n)}%`) }
    const r = getJob(j.id)!; if (r.status !== 'pronto') throw new Error(r.error)
    copyFileSync((r.result as { path: string }).path, o.saida); console.log('Pronto: ' + resolve(o.saida))
  }
} catch (e) { console.error('Erro: ' + (e as Error).message); code = 1 }
await close(); process.exit(code)
