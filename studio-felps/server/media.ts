/** Mídia: importação validada, conformação de áudio, proxies, miniaturas e análise. Os originais nunca são modificados. */
import { createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readSync, closeSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { uid, type MediaKind, type MediaRef } from '../core/model.ts'
import { AF, AH, AW, Tracker, VideoAnalyzer, analyzeAudio, similarity, type AudioAnalysis, type VideoAnalysis } from '../core/analysis.ts'
import { parseCube } from '../core/lut.ts'
import { SAFE_IN, collect, colorIn, ff, ffCaps, inMatrix, probe, run, type Probe } from './ff.ts'
import { emit, enqueue } from './jobs.ts'
import { DIR, HttpError, readJson, safeId, safeName, writeJson } from './store.ts'

export interface Meta extends MediaRef { file: string; external?: boolean; probe?: Probe; ready: { proxy?: string; audio?: boolean; strip?: number; peaks?: boolean }; importedAt: string }

const EXT: Record<string, MediaKind> = {}
const reg = (k: MediaKind, s: string) => { for (const e of s.split(' ')) EXT['.' + e] = k }
reg('video', 'mp4 mov m4v mkv webm avi mts m2ts mpg mpeg wmv flv 3gp ogv mxf gif'); reg('audio', 'mp3 wav aac m4a flac ogg opus aif aiff wma')
reg('image', 'jpg jpeg png webp avif svg bmp tif tiff'); reg('font', 'ttf otf woff woff2'); reg('lottie', 'json'); reg('model3d', 'glb'); reg('lut', 'cube')
const BAD_FORMATS = /hls|concat|dash|sdp|rtsp|tty|lavfi/

export const mdir = (id: string) => join(DIR.media, safeId(id))
export function meta(id: string): Meta {
  const m = readJson<Meta>(join(mdir(id), 'meta.json'))
  if (!m) throw new HttpError(404, 'Mídia não encontrada: ' + id)
  return m
}
export const filePath = (m: Meta) => (m.external ? m.file : join(mdir(m.id), m.file))
const save = (m: Meta) => writeJson(join(mdir(m.id), 'meta.json'), m)
export const publicRef = (m: Meta) => { const { file: _f, probe: _p, ...r } = m; return { ...r, offline: !existsSync(filePath(m)) } }
export const listMedia = () => readdirSync(DIR.media).map((d) => readJson<Meta>(join(DIR.media, d, 'meta.json'))).filter((m): m is Meta => !!m).sort((a, b) => a.importedAt.localeCompare(b.importedAt)).map(publicRef)

async function validate(file: string, name: string): Promise<Partial<Meta> & { kind: MediaKind }> {
  const ext = extname(name).toLowerCase(), kind = EXT[ext]
  if (!kind) throw new HttpError(415, `Formato não suportado: ${ext || 'sem extensão'}`)
  const size = statSync(file).size
  if (!size) throw new HttpError(400, 'Arquivo vazio')
  const head = Buffer.alloc(16), fd = openSync(file, 'r'); readSync(fd, head, 0, 16, 0); closeSync(fd)
  const z = { kind, size, duration: 0, width: 0, height: 0, fps: 0, hasAudio: false }
  if (kind === 'font') {
    if (!['00010000', '4f54544f', '774f4646', '774f4632', '74727565'].includes(head.toString('hex', 0, 4))) throw new HttpError(415, 'Arquivo de fonte inválido')
    return z
  }
  if (kind === 'model3d') { if (head.toString('latin1', 0, 4) !== 'glTF') throw new HttpError(415, 'Arquivo GLB inválido'); return { ...z, width: 1000, height: 1000 } }
  if (kind === 'lut') { if (size > 5e7) throw new HttpError(413, 'LUT grande demais'); try { parseCube(readFileSync(file, 'utf8')) } catch (e) { throw new HttpError(415, (e as Error).message) } return z }
  if (kind === 'lottie') {
    if (size > 3e7) throw new HttpError(413, 'Animação grande demais')
    let j: any
    try { j = JSON.parse(readFileSync(file, 'utf8')) } catch { throw new HttpError(415, 'JSON inválido') }
    if (!Array.isArray(j?.layers) || !j.fr || !j.w) throw new HttpError(415, 'O JSON não é uma animação Lottie')
    return { ...z, width: j.w, height: j.h, fps: j.fr, duration: (j.op - j.ip) / j.fr, hasAlpha: true }
  }
  if (ext === '.svg') {
    const s = readFileSync(file, 'utf8')
    if (!/<svg[\s>]/i.test(s)) throw new HttpError(415, 'SVG inválido')
    const tag = s.match(/<svg[^>]*>/i)![0], vb = tag.match(/viewBox=["']([^"']+)/i)?.[1].trim().split(/[\s,]+/).map(Number), n = (a: string) => { const v = tag.match(new RegExp(`\\s${a}=["']([\\d.]+)(px)?["']`, 'i'))?.[1]; return v ? +v : 0 }
    return { ...z, width: Math.round(n('width') || vb?.[2] || 512), height: Math.round(n('height') || vb?.[3] || 512), hasAlpha: true, codec: 'svg' }
  }
  const p = await probe(file).catch((e) => { throw new HttpError(415, e.message) })
  if (BAD_FORMATS.test(p.format)) throw new HttpError(415, 'Listas de reprodução não são aceitas; importe o arquivo de mídia diretamente')
  if (kind !== 'audio' && !p.video) { if (p.audio && kind === 'video') return { ...z, kind: 'audio', duration: p.duration, hasAudio: true, codec: p.audio.codec, probe: p }; throw new HttpError(415, 'O arquivo não contém imagem') }
  if (kind === 'audio') { if (!p.audio) throw new HttpError(415, 'O arquivo não contém áudio'); return { ...z, duration: p.duration, hasAudio: true, codec: p.audio.codec, probe: p } }
  if (kind === 'video' && !(p.duration > 0)) throw new HttpError(415, 'Não foi possível determinar a duração do vídeo')
  return { ...z, duration: kind === 'image' ? 0 : p.duration, width: p.video!.width, height: p.video!.height, fps: kind === 'image' ? 0 : p.video!.fps, hasAudio: kind === 'video' && !!p.audio, hasAlpha: p.video!.alpha, codec: p.video!.codec, probe: p }
}

export async function ingest(file: string, name: string, o: { external?: boolean; id?: string; license?: MediaRef['license']; tags?: string[]; folder?: string } = {}): Promise<Meta> {
  const v = await validate(file, name), id = o.id ?? uid('m'), d = mdir(id)
  mkdirSync(d, { recursive: true })
  let stored = file
  if (!o.external) { stored = 'original' + extname(name).toLowerCase(); renameSync(file, join(d, stored)) }
  const m: Meta = { id, name: safeName(basename(name)), duration: 0, width: 0, height: 0, fps: 0, hasAudio: false, ...v, file: stored, external: o.external, license: o.license, tags: o.tags, folder: o.folder, ready: {}, importedAt: new Date().toISOString() }
  save(m)
  prepare(m)
  return m
}
export async function upload(req: IncomingMessage, name: string, o: { license?: MediaRef['license']; folder?: string }) {
  const tmp = join(DIR.tmp, uid('up') + extname(name).toLowerCase())
  try { await pipeline(req, createWriteStream(tmp)); return await ingest(tmp, name, o) } finally { rmSync(tmp, { force: true }) }
}
export async function importPath(path: string) {
  if (!isAbsolute(path)) throw new HttpError(400, 'Informe o caminho completo do arquivo')
  if (!existsSync(path) || !statSync(path).isFile()) throw new HttpError(404, 'Arquivo não encontrado')
  return ingest(path, basename(path), { external: true })
}

/** formato de proxy aceito pelo navegador do usuário; informado pela interface */
let proxyCodec: 'h264' | 'vp8' = 'h264'
export const setProxyCodec = (c: 'h264' | 'vp8') => { proxyCodec = c }
const busy = new Map<string, Promise<unknown>>()

export function prepare(m: Meta) {
  if (m.kind === 'image' && !['.jpg', '.jpeg', '.png', '.webp', '.avif', '.svg', '.bmp'].includes(extname(m.file))) {
    enqueue('preparo', `Convertendo ${m.name}`, async () => { await run([...SAFE_IN, '-i', filePath(m), '-frames:v', '1', '-update', '1', join(mdir(m.id), 'view.png')]); const n = meta(m.id); n.ready.proxy = 'view.png'; save(n); emit({ type: 'media', media: publicRef(n) }) }, m.id)
    return
  }
  if (m.kind !== 'video' && m.kind !== 'audio') return
  const p = enqueue('preparo', `Preparando ${m.name}`, async (rep, signal) => {
    const src = filePath(m), d = mdir(m.id), hasV = m.kind === 'video', share = hasV ? 0.35 : 1
    if (m.hasAudio) {
      await conform(m, (q) => rep(q * share, 'Extraindo áudio'), signal)
      const n = meta(m.id); n.ready.audio = true; n.ready.peaks = true; save(n); emit({ type: 'media', media: publicRef(n) })
    }
    if (hasV) {
      const N = Math.min(80, Math.max(4, Math.ceil(m.duration)))
      if (!m.ready.strip) {
        await run([...SAFE_IN, '-i', src, '-ss', String(Math.min(1, m.duration * 0.1)), '-frames:v', '1', '-vf', [...colorIn(m.probe!), 'scale=320:-2'].join(','), '-update', '1', join(d, 'thumb.jpg')], { signal })
      }
      const vp8 = proxyCodec === 'vp8' || m.hasAlpha, out = vp8 ? 'proxy.webm' : 'proxy.mp4'
      const vf = [...colorIn(m.probe!), `scale='if(gte(iw,ih),min(960,iw),-2)':'if(gte(iw,ih),-2,min(960,ih))':out_color_matrix=bt709${inMatrix(m.probe!)}`, 'scale=trunc(iw/2)*2:trunc(ih/2)*2', `format=${m.hasAlpha ? 'yuva420p' : 'yuv420p'}`]
      const enc = vp8 ? ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '4M', '-g', '12', '-auto-alt-ref', '0'] : [...h264Fast(), '-g', '12', '-movflags', '+faststart']
      await run([...SAFE_IN, '-i', src, '-an', '-sn', '-dn', '-map', '0:v:0', '-vf', vf.join(','), '-fps_mode', 'cfr', '-r', String(Math.min(60, m.fps || 30)), ...enc, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-f', vp8 ? 'webm' : 'mp4', join(d, out + '.part')], { duration: m.duration, onProgress: (q) => rep(share + q * (1 - share) * 0.9, 'Gerando proxy'), signal })
      renameSync(join(d, out + '.part'), join(d, out))
      await run([...SAFE_IN, '-i', join(d, out), '-frames:v', '1', '-vf', `fps=${N / m.duration},scale=-2:54,tile=${N}x1`, '-update', '1', join(d, 'strip.jpg')], { signal })
      const n = meta(m.id); n.ready.proxy = out; n.ready.strip = N; save(n); emit({ type: 'media', media: publicRef(n) })
    }
  }, m.id).promise
  busy.set(m.id, p); p.catch(() => {}).finally(() => busy.delete(m.id))
}
const h264Fast = () => { const e = ffCaps().encoders; return e.includes('libx264') ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22'] : ['-c:v', ffCaps().hw.find((h) => h.startsWith('h264')) ?? 'libopenh264', '-b:v', '5M'] }
/** aguarda o preparo em andamento; retoma se foi interrompido por fechamento do app */
export async function settled(id: string) {
  const m = meta(id)
  const missing = (m.kind === 'video' && !m.ready.proxy) || (m.hasAudio && !m.ready.audio)
  if (missing && !busy.has(id)) prepare(m)
  await busy.get(id)
}
export function resumePending() { for (const d of readdirSync(DIR.media)) { const m = readJson<Meta>(join(DIR.media, d, 'meta.json')); if (m && existsSync(filePath(m)) && ((m.kind === 'video' && !m.ready.proxy) || (m.hasAudio && !m.ready.audio))) prepare(m) } }

export const SR = 48000
/** PCM s16 estéreo 48 kHz contínuo + picos (100/s) para a waveform */
async function conform(m: Meta, onProgress: (p: number) => void, signal: AbortSignal) {
  const d = mdir(m.id), out = join(d, 'audio.pcm'), ws = createWriteStream(out + '.part'), pk: number[] = [], win = SR / 100
  let c = 0, mx = 0, rest = Buffer.alloc(0)
  await new Promise<void>((ok, no) => {
    const p = ff(['-loglevel', 'error', ...SAFE_IN, '-i', filePath(m), '-vn', '-map', '0:a:0', '-af', 'aresample=48000:async=1:first_pts=0', '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:1'])
    let err = '', bytes = 0
    signal.addEventListener('abort', () => p.kill('SIGKILL'), { once: true })
    p.stderr!.on('data', (b) => (err += b))
    p.stdout!.on('data', (b: Buffer) => {
      if (!ws.write(b)) { p.stdout!.pause(); ws.once('drain', () => p.stdout!.resume()) }
      bytes += b.length; onProgress(Math.min(1, bytes / 4 / SR / m.duration))
      const q = rest.length ? Buffer.concat([rest, b]) : b, n = q.length >> 2
      for (let i = 0; i < n; i++) { const v = Math.max(Math.abs(q.readInt16LE(i * 4)), Math.abs(q.readInt16LE(i * 4 + 2))); if (v > mx) mx = v; if (++c === win) { pk.push(Math.min(255, mx >> 7)); c = 0; mx = 0 } }
      rest = Buffer.from(q.subarray(n * 4))
    })
    p.on('error', no); p.on('close', (code) => (signal.aborted ? no(new Error('Cancelado')) : code ? no(new Error(err || 'Falha ao extrair áudio')) : ws.end(() => ok())))
  })
  renameSync(out + '.part', out); writeFileSync(join(d, 'peaks.bin'), Buffer.from(pk))
}

const deriving = new Map<string, Promise<string>>()
/** variante de áudio (velocidade com tom preservado e/ou redução de ruído), gerada uma vez e guardada em cache */
export async function pcmFile(id: string, speed = 1, denoise = 0): Promise<string> {
  await settled(id)
  const d = mdir(id), base = join(d, 'audio.pcm')
  if (speed === 1 && !denoise) { if (!existsSync(base)) throw new HttpError(404, 'Mídia sem áudio'); return base }
  const key = `a_${speed.toFixed(3)}_${denoise.toFixed(2)}.pcm`, out = join(d, key), k = id + key
  if (existsSync(out)) return out
  if (!deriving.has(k)) {
    const af: string[] = []
    if (denoise > 0) af.push('highpass=f=60', `afftdn=nr=${(6 + denoise * 30).toFixed(1)}:nf=${(-50 + denoise * 20).toFixed(1)}:tn=1`)
    for (let s = speed; Math.abs(s - 1) > 1e-6; ) { const q = Math.min(2, Math.max(0.5, s)); af.push(`atempo=${q.toFixed(6)}`); s /= q }
    deriving.set(k, enqueue('audio', `Tratando áudio de ${meta(id).name}`, async (rep, signal) => {
      await run(['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', base, '-af', af.join(','), '-f', 's16le', '-ar', '48000', '-ac', '2', out + '.part'], { signal, duration: meta(id).duration / speed, onProgress: rep })
      renameSync(out + '.part', out); return out
    }, id).promise.finally(() => deriving.delete(k)))
  }
  return deriving.get(k)!
}
export async function sendPcm(res: ServerResponse, id: string, from: number, dur: number, speed: number, denoise: number) {
  const f = await pcmFile(id, speed, denoise), size = statSync(f).size
  const a = Math.max(0, Math.round(from * SR)) * 4, z = Math.min(size, a + Math.round(Math.min(dur, 60) * SR) * 4)
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': Math.max(0, z - a), 'cache-control': 'max-age=3600' })
  if (z <= a) return void res.end()
  createReadStream(f, { start: a, end: z - 1 }).pipe(res)
}

/** Quadros RGBA brutos do ORIGINAL (não do proxy), já no fps/velocidade da timeline — usado pelo render. */
export function sendFrames(res: ServerResponse, id: string, q: { in: number; speed: number; fps: number; n: number; w: number; h: number }) {
  const m = meta(id)
  const vf = [...colorIn(m.probe!), `setpts=PTS/${q.speed}`, `fps=${q.fps}`, `scale=${q.w}:${q.h}:flags=bicubic${inMatrix(m.probe!)}`, 'format=rgba']
  // VP8/VP9 com alfa exigem o decodificador libvpx
  const dec = m.hasAlpha && m.codec === 'vp9' ? ['-c:v', 'libvpx-vp9'] : m.hasAlpha && m.codec === 'vp8' ? ['-c:v', 'libvpx'] : []
  const p = ff(['-loglevel', 'error', ...SAFE_IN, ...dec, '-ss', Math.max(0, q.in - 0.001).toFixed(6), '-i', filePath(m), '-map', '0:v:0', '-an', '-sn', '-vf', vf.join(','), '-frames:v', String(q.n), '-f', 'rawvideo', 'pipe:1'])
  let err = ''
  p.stderr!.on('data', (b) => (err = (err + b).slice(-2000)))
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' })
  p.stdout!.pipe(res)
  res.on('close', () => p.kill('SIGKILL'))
  p.on('close', (c) => { if (c && err) console.error('[quadros]', m.name, err.trim()) })
}

export interface Analysis { video?: VideoAnalysis; audio?: AudioAnalysis }
const analyzing = new Map<string, Promise<Analysis>>()
export async function analysis(id: string): Promise<Analysis> {
  await settled(id)
  const m = meta(id), f = join(mdir(id), 'analise.json'), c = readJson<Analysis>(f)
  if (c) return c
  if (!analyzing.has(id)) analyzing.set(id, enqueue('analise', `Analisando ${m.name}`, async (rep, signal) => {
    const o: Analysis = {}
    if (m.kind === 'video') {
      const fps = Math.min(60, m.fps || 30), a = new VideoAnalyzer(fps)
      let rest = Buffer.alloc(0)
      await run([...SAFE_IN, '-i', join(mdir(id), m.ready.proxy ?? meta(id).ready.proxy!), '-vf', `scale=${AW}:${AH}:flags=area,format=rgb24`, '-f', 'rawvideo', 'pipe:1'], {
        signal, onData: (b) => { let q = rest.length ? Buffer.concat([rest, b]) : b; while (q.length >= AF) { a.push(q.subarray(0, AF)); q = q.subarray(AF) } rest = Buffer.from(q); rep(Math.min(0.8, (a.n / fps / m.duration) * 0.8), 'Cenas e assunto') },
      })
      o.video = a.finish()
    }
    if (m.hasAudio) {
      rep(0.85, 'Ritmo e silêncios')
      const b = await collect(['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', await pcmFileReady(id), '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], signal)
      o.audio = analyzeAudio(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))), 16000)
    }
    writeJson(f, o); return o
  }, id).promise.finally(() => analyzing.delete(id)))
  return analyzing.get(id)!
}
const pcmFileReady = async (id: string) => join(mdir(id), 'audio.pcm')

export async function trackPoint(id: string, q: { from: number; dur: number; fps: number; x: number; y: number; w: number; h: number }) {
  await settled(id)
  const m = meta(id), W = 480, H = Math.max(2, Math.round((W * m.height) / m.width / 2) * 2), pts: { t: number; x: number; y: number; score: number }[] = []
  return enqueue('rastreio', `Rastreando em ${m.name}`, async (rep, signal) => {
    let tr: Tracker | undefined, rest = Buffer.alloc(0), n = 0
    await run([...SAFE_IN, '-ss', Math.max(0, q.from - 0.001).toFixed(4), '-t', q.dur.toFixed(4), '-i', join(mdir(id), meta(id).ready.proxy!), '-vf', `fps=${q.fps},scale=${W}:${H},format=gray`, '-f', 'rawvideo', 'pipe:1'], {
      signal, onData: (b) => {
        let z = rest.length ? Buffer.concat([rest, b]) : b
        while (z.length >= W * H) {
          const f = z.subarray(0, W * H); z = z.subarray(W * H)
          const s = tr ? tr.step(f) : ((tr = new Tracker(f, W, H, q.x * W, q.y * H, q.w * W, q.h * H)), { x: tr.x, y: tr.y, score: 1 })
          pts.push({ t: q.from + n++ / q.fps, x: s.x / W, y: s.y / H, score: s.score })
        }
        rest = Buffer.from(z); rep(Math.min(1, n / q.fps / q.dur))
      },
    })
    return pts
  }, id).promise
}

/** Match cut assistido: procura em B o instante visualmente mais parecido com o fim de A. */
export async function matchCut(a: string, ta: number, b: string, from: number, to: number) {
  await Promise.all([settled(a), settled(b)])
  const src = (id: string) => join(mdir(id), meta(id).ready.proxy!), vf = `scale=${AW}:${AH}:flags=area,format=rgb24`
  const A = await collect([...SAFE_IN, '-ss', String(Math.max(0, ta)), '-i', src(a), '-frames:v', '1', '-vf', vf, '-f', 'rawvideo', 'pipe:1'])
  const B = await collect([...SAFE_IN, '-ss', String(from), '-t', String(Math.max(0.1, to - from)), '-i', src(b), '-vf', `fps=12,${vf}`, '-f', 'rawvideo', 'pipe:1'])
  if (A.length < AF || B.length < AF) throw new HttpError(422, 'Não foi possível comparar as cenas')
  let best = 0, s = -1
  for (let i = 0; (i + 1) * AF <= B.length; i++) { const v = similarity(A, B.subarray(i * AF, (i + 1) * AF)); if (v > s) { s = v; best = i } }
  return { time: from + best / 12, score: s }
}

/** Processos que geram um NOVO arquivo derivado (reverso, estabilização, congelar quadro). */
export async function derive(id: string, op: string, o: { from: number; dur: number }) {
  const m = meta(id), src = filePath(m), stem = basename(m.name, extname(m.name)), from = String(Math.max(0, o.from)), dur = String(o.dur)
  const lic = m.license
  if (op === 'congelar') {
    const t = join(DIR.tmp, uid('f') + '.png')
    await run([...SAFE_IN, '-ss', from, '-i', src, '-frames:v', '1', '-vf', [...colorIn(m.probe!), `scale=iw:ih${inMatrix(m.probe!)}`].join(','), '-update', '1', t])
    return ingest(t, `${stem} (quadro).png`, { license: lic })
  }
  if (op !== 'reverso' && op !== 'estabilizar') throw new HttpError(400, 'Operação desconhecida')
  const mp = (m.width * m.height * m.fps * o.dur * 1.5) / 1e9
  if (op === 'reverso' && m.kind === 'video' && mp > 6) throw new HttpError(422, 'Trecho longo demais para reverter de uma vez. Divida o clipe em partes menores.')
  return enqueue('derivado', `${op === 'reverso' ? 'Revertendo' : 'Estabilizando'} ${m.name}`, async (rep, signal) => {
    const t = join(DIR.tmp, uid('d') + (m.kind === 'video' ? '.mov' : '.wav'))
    const args = [...SAFE_IN, '-ss', from, '-t', dur, '-i', src]
    if (m.kind === 'video') args.push('-vf', op === 'reverso' ? 'reverse' : 'deshake=rx=48:ry=48:edge=mirror', ...(ffCaps().encoders.includes('libx264') ? ['-c:v', 'libx264', '-crf', '12', '-preset', 'fast'] : ['-c:v', 'prores_ks', '-profile:v', '3']))
    if (m.hasAudio) args.push(...(op === 'reverso' ? ['-af', 'areverse'] : []), '-c:a', 'pcm_s16le')
    await run([...args, t], { duration: o.dur, onProgress: rep, signal })
    return ingest(t, `${stem} (${op === 'reverso' ? 'reverso' : 'estabilizado'})${extname(t)}`, { license: lic })
  }, id).promise
}
export async function frameJpeg(id: string, t: number, w = 480) {
  await settled(id)
  const m = meta(id)
  return collect([...SAFE_IN, ...(m.kind === 'video' ? ['-ss', String(Math.max(0, t))] : []), '-i', m.kind === 'video' ? join(mdir(id), meta(id).ready.proxy!) : filePath(m), '-frames:v', '1', '-vf', `scale=${w}:-2`, '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'])
}
export function setMeta(id: string, q: { name?: string; license?: MediaRef['license']; tags?: string[] }) { const m = meta(id); if (q.name) m.name = safeName(q.name); if (q.license) m.license = q.license; if (q.tags) m.tags = q.tags; save(m); return publicRef(m) }
export function trashMedia(id: string) { meta(id); renameSync(mdir(id), join(DIR.trash, `midia_${id}_${Date.now()}`)) }

/** Transcrição opcional: usa faster-whisper (MIT) se estiver instalado no Python do usuário. */
export { transcribe, whisperAvailable } from './whisper.ts'
