/** Render sem interface: npm run render -- projeto.felps saida.mp4 [--res 1080] [--codec h265] */
import { copyFileSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { loadProject, projectDuration } from '../core/model.ts'
import { defRender, type RenderSettings } from '../core/render.ts'
import { startServer } from './app.ts'
import { buildUi } from './build.ts'
import { getJob } from './jobs.ts'
import { startRender } from './render.ts'
const [src, out, ...o] = process.argv.slice(2), opt = (k: string) => { const i = o.indexOf('--' + k); return i < 0 ? undefined : o[i + 1] }
if (!src || !out) { console.error('Uso: npm run render -- projeto.felps saida.mp4 [--res 1080] [--codec h264|h265|prores|vp9]'); process.exit(2) }
const p = loadProject(JSON.parse(readFileSync(src, 'utf8'))), s: RenderSettings = { ...defRender(p, projectDuration(p)), format: extname(out).slice(1).toLowerCase() as RenderSettings['format'] }
if (s.format === 'mov') { s.vcodec = 'prores'; s.acodec = 'pcm' } else if (s.format === 'webm') s.vcodec = 'vp9'
if (opt('codec')) s.vcodec = opt('codec') as RenderSettings['vcodec']
if (opt('res')) { const k = +opt('res')! / Math.min(s.width, s.height); s.width *= k; s.height *= k }
await buildUi()
const { port, close } = await startServer({ port: 0 }), j = startRender(p, s, port)
let last = -1
const t = setInterval(() => {
  const x = getJob(j.id)!, q = Math.floor(x.progress * 100)
  if (q !== last) { last = q; process.stdout.write(`\r${q}% ${x.detail ?? ''}        `) }
  if (['fila', 'rodando'].includes(x.status)) return
  clearInterval(t)
  if (x.status === 'pronto') { const r = x.result as { path: string; seconds: number }; copyFileSync(r.path, out); console.log(`\nPronto: ${out} (${r.seconds.toFixed(1)}s)`) } else console.error('\nErro: ' + x.error)
  close().then(() => process.exit(x.status === 'pronto' ? 0 : 1))
}, 100)
