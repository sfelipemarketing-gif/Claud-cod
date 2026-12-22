/** Sonoriza um vídeo pronto: npm run sonorizar -- video.mp4 [saida.mp4] [--openverse|--earshot] [--discreto|--marcante] [--musica trilha.wav] */
import { copyFileSync, existsSync } from 'node:fs'
import { basename, extname, resolve } from 'node:path'
import { newProject, projectDuration } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { COMMANDS, mainClips, type Services } from '../core/commands.ts'
import { SD, peakOf } from '../core/sound.ts'
import { defRender } from '../core/render.ts'
import { startServer } from './app.ts'
import { getJob } from './jobs.ts'
import * as L from './library.ts'
import * as M from './media.ts'
import { pickOpen } from './openverse.ts'
import { tryMake } from './earshot.ts'
import { saveProject } from './projects.ts'
import { startRender } from './render.ts'

const args = process.argv.slice(2), mi = args.indexOf('--musica'), music = mi >= 0 ? args.splice(mi, 2)[1] : undefined, flag = (k: string) => args.includes('--' + k), [src, dst] = args.filter((a) => !a.startsWith('--'))
if (!src || !existsSync(src) || (music && !existsSync(music))) { console.error('Uso: npm run sonorizar -- video.mp4 [saida.mp4] [--openverse|--earshot] [--discreto|--marcante] [--musica trilha.wav]'); process.exit(2) }
const out = dst ?? src.slice(0, -extname(src).length) + '-sonorizado.mp4'
if (resolve(out) === resolve(src)) { console.error('A saída precisa ter outro nome: o original nunca é substituído.'); process.exit(2) }
const load = async (f: string) => { const m = await M.importPath(resolve(f)); await M.settled(m.id); return M.publicRef(m) }, ready = async (m: M.Meta) => { await M.settled(m.id); return M.publicRef(m) }
const { port, close } = await startServer({ port: 0 })
try {
  const v = await load(src), p = newProject(basename(src, extname(src))); if (v.kind !== 'video') throw new Error('O arquivo não é um vídeo')
  p.settings = { ...p.settings, width: Math.round(v.width / 2) * 2, height: Math.round(v.height / 2) * 2, fps: [24, 25, 30, 50, 60].find((f) => Math.abs(f - v.fps) < 0.1) ?? Math.max(1, Math.round(v.fps)) }
  p.media.push(v); O.placeMedia(p, v.id, 0, p.tracks.filter((t) => t.kind === 'video').pop()!.id)
  if (music) { const m = await load(music); p.media.push(m); const c = O.placeMedia(p, m.id, 0, p.tracks.find((t) => t.name === 'Trilha')?.id, { tag: 'trilha' })!; c.dur = Math.min(c.dur, projectDuration({ ...p, clips: mainClips(p) })); c.audio.gain = -14; c.audio.fadeOut = Math.min(c.dur / 3, p.settings.fps * 2) }
  const svc: Services = { analyze: M.analysis, library: L.catalog(), useSound: async (i) => ready(await L.useSound(i)), openSound: async (q, x) => { const m = await pickOpen(q, x); return m && ready(m) }, makeSound: async (q, x, n) => { const m = await tryMake(q, x, n); return m && ready(m) }, matchCut: M.matchCut, derive: async (i, o, from, dur) => M.publicRef(await M.derive(i, o, { from, dur })) }
  const x = { p, svc, sel: [], selMedia: [], playhead: 0, warn: (m: string) => console.log('Aviso: ' + m) }, run = (n: string, a = {}) => COMMANDS.find((c) => c.name === n)!.run(a, x)
  if (music) console.log(await run('duckMusic'))
  console.log(await run('soundDesign', { source: flag('openverse') ? 'openverse' : flag('earshot') ? 'earshot' : 'estudio', density: flag('discreto') ? 'discreto' : flag('marcante') ? 'marcante' : 'equilibrado' }))
  saveProject(p)
  for (const c of p.clips.filter((q) => q.name.startsWith(SD))) { const m = p.media.find((q) => q.id === c.mediaId)!, k = peakOf((await M.analysis(m.id)).audio!); if (process.env.FELPS_DEBUG) console.log('pico', ((c.start / p.settings.fps) + k.t - c.in).toFixed(3)); if (m.license?.attribution) console.log('Crédito obrigatório: ' + m.license.attribution) }
  const j = startRender(p, { ...defRender(p, projectDuration(p)), loudness: -14 }, port)
  while (['fila', 'rodando'].includes(getJob(j.id)!.status)) { await new Promise((r) => setTimeout(r, 300)); const q = getJob(j.id)!; process.stdout.write(`\r${Math.floor(q.progress * 100)}% ${q.detail ?? ''}        `) }
  const r = getJob(j.id)!; if (r.status !== 'pronto') throw new Error(r.error)
  copyFileSync((r.result as { path: string }).path, out); console.log(`\nPronto: ${out}\nO projeto "${p.name}" ficou salvo no estúdio, com cada som editável.`)
  await close(); process.exit(0)
} catch (e) { console.error('\nErro: ' + (e as Error).message); await close(); process.exit(1) }
