/** Render final: um navegador headless executa o mesmo compositor do monitor (render.html) lendo quadros dos ORIGINAIS e envia RGBA ao FFmpeg. Independe da interface. */
import { appendFileSync, existsSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ChildProcess } from 'node:child_process'
import type { IncomingMessage } from 'node:http'
import { chromium, type Browser } from 'playwright-core'
import { loadProject, uid, type Project } from '../core/model.ts'
import { isAudioOnly, type RenderSettings } from '../core/render.ts'
import { collect, ffCaps, ffIn, probe, run } from './ff.ts'
import { enqueue } from './jobs.ts'
import { settled, meta, filePath } from './media.ts'
import { DIR, HttpError, safeName, uniquePath } from './store.ts'

interface Session { project: Project; s: RenderSettings; out: string; audio: string; audioOk: boolean; enc?: ChildProcess; encErr: string; frames: number; total: number; rep: (p: number, d?: string) => void; end: (e?: Error) => void }
const sessions = new Map<string, Session>()
const get = (id: string) => { const s = sessions.get(id); if (!s) throw new HttpError(404, 'Render não encontrado ou encerrado'); return s }

export async function launchBrowser(): Promise<Browser> {
  const args = ['--ignore-gpu-blocklist', '--enable-gpu', '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required']
  const chromiumSandbox = !(process.getuid && process.getuid() === 0) // o sandbox do Chrome não roda como root
  const tries = [...(process.env.FELPS_CHROME ? [{ executablePath: process.env.FELPS_CHROME }] : []), { channel: 'chrome' }, { channel: 'msedge' }, {}, ...(existsSync('/opt/pw-browsers/chromium') ? [{ executablePath: '/opt/pw-browsers/chromium' }] : []), ...['/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(existsSync).map((executablePath) => ({ executablePath }))]
  for (const t of tries) try { return await chromium.launch({ ...t, headless: true, args, chromiumSandbox }) } catch { /* tenta o próximo */ }
  throw new Error('Nenhum navegador Chrome, Edge ou Chromium foi encontrado para renderizar. Instale o Chrome ou defina FELPS_CHROME.')
}

export function startRender(rawProject: unknown, s: RenderSettings, port: number) {
  const project = loadProject(rawProject), even = (n: number) => Math.max(16, Math.min(7680, Math.round(n / 2) * 2))
  s = { ...s, width: even(s.width), height: even(s.height) }
  if (!(s.to > s.from)) throw new HttpError(400, 'A timeline está vazia: não há nada para exportar.')
  if (!(s.fps >= 1 && s.fps <= 120)) throw new HttpError(400, 'FPS inválido')
  for (const c of project.clips) if (c.mediaId && c.enabled) { const m = meta(c.mediaId); if (!existsSync(filePath(m))) throw new HttpError(409, `Mídia offline: "${m.name}". Reimporte o arquivo antes de exportar.`) }
  const ext = s.format === 'png' ? '.png' : '.' + s.format
  const id = uid('r'), out = uniquePath(DIR.exports, safeName(s.name), ext), only = isAudioOnly(s.format)
  const total = only ? 0 : s.format === 'png' ? 1 : Math.max(1, Math.round(((s.to - s.from) / project.settings.fps) * s.fps))
  return enqueue('render', `Exportando ${out.split(/[\\/]/).pop()}`, async (rep, signal) => {
    rep(0, 'Preparando mídias')
    await Promise.all([...new Set(project.clips.flatMap((c) => (c.mediaId ? [c.mediaId] : [])))].map(settled))
    const t0 = Date.now()
    let end!: (e?: Error) => void
    const finished = new Promise<void>((ok, no) => (end = (e) => (e ? no(e) : ok())))
    const ses: Session = { project, s, out, audio: join(DIR.tmp, id + '.f32'), audioOk: false, encErr: '', frames: 0, total, rep, end }
    sessions.set(id, ses)
    signal.addEventListener('abort', () => end(new Error('Cancelado')), { once: true })
    let b: Browser | undefined
    try {
      b = await launchBrowser()
      b.on('disconnected', () => end(new Error('O processo de renderização foi encerrado inesperadamente.')))
      const pg = await b.newPage()
      pg.on('pageerror', (e) => end(new Error('Erro no compositor: ' + e.message)))
      pg.on('crash', () => end(new Error('Memória insuficiente durante a renderização. Tente uma resolução menor.')))
      await Promise.race([pg.goto(`http://127.0.0.1:${port}/render.html?job=${id}`).then((r) => { if (!r?.ok()) throw new Error(`A página de render não abriu (${r?.status()}). Execute: npm run build`) }), finished])
      await finished
      if (only) await encodeAudio(ses)
      rep(0.995, 'Validando arquivo')
      return { ...(await verify(ses)), file: out.split(/[\\/]/).pop(), path: out, seconds: (Date.now() - t0) / 1000 }
    } catch (e) {
      ses.enc?.kill('SIGKILL')
      await new Promise((r) => setTimeout(r, 50))
      rmSync(out, { force: true }); throw e
    } finally { sessions.delete(id); await b?.close().catch(() => {}); rmSync(ses.audio, { force: true }) }
  }, undefined, id).job
}
export const spec = (id: string) => { const s = get(id); return { project: s.project, settings: s.s, total: s.total } }

const body = async (req: IncomingMessage, max: number) => { const b: Buffer[] = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw new HttpError(413, 'Grande demais'); b.push(c as Buffer) } return Buffer.concat(b) }
export async function audioChunk(id: string, req: IncomingMessage, first: boolean) {
  const s = get(id), d = await body(req, 1 << 30)
  if (first) writeFileSync(s.audio, d); else appendFileSync(s.audio, d)
  s.audioOk = true
}
const A_IN = (s: Session) => ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', s.audio]

/** normalização de loudness em duas passagens (EBU R128, linear) */
async function loud(s: Session): Promise<string[]> {
  if (!s.s.loudness || !s.audioOk) return []
  const T = `loudnorm=I=${s.s.loudness}:TP=-1.5:LRA=11`, e = await run([...A_IN(s), '-af', `${T}:print_format=json`, '-loglevel', 'info', '-f', 'null', '-'])
  const j = e.match(/\{[^{}]*"input_i"[^{}]*\}/)
  if (!j) return []
  const m = JSON.parse(j[0])
  if (!Number.isFinite(+m.input_i) || +m.input_i < -70) return [] // silêncio
  return ['-af', `${T}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`]
}
async function encodeAudio(s: Session) {
  const c = s.s.format === 'wav' ? ['-c:a', 'pcm_s24le'] : s.s.format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', `${s.s.abitrate}k`] : ['-c:a', 'aac', '-b:a', `${s.s.abitrate}k`]
  await run([...A_IN(s), ...(await loud(s)), ...c, s.out])
}
const CRF = { rascunho: 28, boa: 22, alta: 18, maxima: 14 }
function videoArgs(s: RenderSettings): string[] {
  const c = ffCaps(), br = Math.max(0.2, Math.min(400, s.bitrate)), rate = ['-b:v', `${br}M`, '-maxrate', `${br * 1.4}M`, '-bufsize', `${br * 2}M`]
  const need = (e: string, n: string) => { if (!c.encoders.includes(e)) throw new HttpError(422, `${n} não está disponível nesta instalação do FFmpeg.`) }
  if (s.vcodec === 'prores' || s.vcodec === 'prores4444') { need('prores_ks', 'ProRes'); return ['-c:v', 'prores_ks', '-vendor', 'apl0', ...(s.vcodec === 'prores' ? ['-profile:v', '3', '-pix_fmt', 'yuv422p10le'] : ['-profile:v', '4', '-pix_fmt', 'yuva444p10le'])] }
  if (s.vcodec === 'vp9') { need('libvpx-vp9', 'VP9'); return ['-c:v', 'libvpx-vp9', '-row-mt', '1', '-cpu-used', '4', '-pix_fmt', 'yuva420p', ...(s.mode === 'bitrate' ? rate : ['-b:v', '0', '-crf', String(CRF[s.quality] + 12)])] }
  const h5 = s.vcodec === 'h265', hw = c.hw.find((x) => x.startsWith(h5 ? 'hevc' : 'h264')), tag = h5 ? ['-tag:v', 'hvc1'] : []
  if (s.hw && hw) { const q = CRF[s.quality] + 2; return ['-c:v', hw, '-pix_fmt', 'yuv420p', ...tag, ...(s.mode === 'bitrate' ? rate : hw.includes('nvenc') ? ['-rc', 'vbr', '-cq', String(q), '-b:v', '0', '-preset', 'p5'] : hw.includes('videotoolbox') ? ['-q:v', String(100 - q * 1.8)] : ['-global_quality', String(q)])] }
  const sw = h5 ? 'libx265' : c.encoders.includes('libx264') ? 'libx264' : 'libopenh264'
  need(sw, h5 ? 'H.265' : 'H.264')
  if (sw === 'libopenh264') return ['-c:v', sw, '-pix_fmt', 'yuv420p', ...rate]
  return ['-c:v', sw, '-pix_fmt', 'yuv420p', '-preset', s.quality === 'rascunho' ? 'veryfast' : s.quality === 'maxima' ? 'slow' : 'medium', ...tag, ...(h5 ? ['-x265-params', 'log-level=error'] : ['-profile:v', 'high']), ...(s.mode === 'bitrate' ? rate : ['-crf', String(CRF[s.quality] + (h5 ? 3 : 0))])]
}
async function encoder(s: Session): Promise<ChildProcess> {
  const q = s.s, W = `${q.width}x${q.height}`, aud = q.audio && s.audioOk && q.format !== 'gif' && q.format !== 'png'
  const a = ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', W, '-r', String(q.fps), '-i', 'pipe:0', ...(aud ? A_IN(s) : [])]
  if (q.format === 'png') a.push('-frames:v', '1', '-update', '1', s.out)
  else if (q.format === 'gif') a.push('-filter_complex', `fps=${Math.min(25, q.fps)},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`, s.out)
  else {
    a.push('-map', '0:v', ...(aud ? ['-map', '1:a'] : []), '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int', ...videoArgs(q), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv')
    if (aud) a.push(...(await loud(s)), ...(q.format === 'webm' ? ['-c:a', 'libopus', '-b:a', `${Math.min(256, q.abitrate)}k`] : q.acodec === 'pcm' && q.format === 'mov' ? ['-c:a', 'pcm_s24le'] : ['-c:a', 'aac', '-b:a', `${q.abitrate}k`]), '-shortest')
    if (q.format !== 'webm') a.push('-movflags', '+faststart')
    a.push(s.out)
  }
  const p = ffIn(a)
  p.stderr!.on('data', (b) => (s.encErr = (s.encErr + b).slice(-3000)))
  p.stdin!.on('error', () => {})
  p.on('error', (e) => s.end(e))
  p.on('close', (c) => (c || s.frames < s.total ? s.end(new Error('Falha no codificador: ' + (s.encErr.trim() || 'encerrado antes do fim'))) : s.end()))
  return p
}
export async function frame(id: string, req: IncomingMessage) {
  const s = get(id), size = s.s.width * s.s.height * 4
  const d = await body(req, size + 1)
  if (d.length !== size) throw new HttpError(400, 'Quadro com tamanho inesperado')
  try { s.enc ??= await encoder(s) } catch (e) { s.end(e as Error); throw e }
  if (!s.enc.stdin!.write(d)) await new Promise<void>((r) => { const p = s.enc!, ok = () => { p.stdin!.off('drain', ok); p.off('close', ok); r() }; p.stdin!.once('drain', ok); p.once('close', ok) })
  s.frames++
  s.rep((s.frames / s.total) * 0.98, `Quadro ${s.frames} de ${s.total}`)
  if (s.frames === s.total) s.enc.stdin!.end()
}
export function finish(id: string, err?: string) { const s = get(id); if (err) s.end(new Error(err)); else if (!s.total) s.end() }

/** confere o arquivo gerado: abre, decodifica e compara duração/dimensões com o pedido */
async function verify(s: Session) {
  const p = await probe(s.out), want = (s.s.to - s.s.from) / s.project.settings.fps
  if (s.s.format !== 'png') {
    if (Math.abs(p.duration - want) > Math.max(0.15, 2 / s.s.fps)) throw new Error(`Validação falhou: duração ${p.duration.toFixed(2)}s, esperado ${want.toFixed(2)}s.`)
    if (s.total && (p.video?.width !== s.s.width || p.video?.height !== s.s.height)) throw new Error('Validação falhou: dimensões incorretas.')
    await collect(['-xerror', '-sseof', '-1', '-i', s.out, '-f', 'null', '-']) // o fim do arquivo decodifica sem erros
  }
  return { duration: p.duration, size: statSync(s.out).size, video: p.video && `${p.video.codec} ${p.video.width}×${p.video.height} ${p.video.fps} fps`, audio: p.audio?.codec }
}
