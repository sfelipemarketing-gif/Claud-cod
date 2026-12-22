/** Camada FFmpeg: sempre spawn com lista de argumentos (sem shell), protocolos restritos a arquivos locais. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { availableParallelism } from 'node:os'

const FF = process.env.FFMPEG_PATH || 'ffmpeg', FP = process.env.FFPROBE_PATH || 'ffprobe'
export const SAFE_IN = ['-protocol_whitelist', 'file,pipe,fd']
const live = new Set<ChildProcess>()
process.on('exit', () => { for (const p of live) p.kill('SIGKILL') })

export function ff(args: string[], bin = FF) {
  const p = spawn(bin, ['-hide_banner', '-nostdin', ...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  live.add(p); p.on('close', () => live.delete(p))
  return p
}
export function ffIn(args: string[]) {
  const p = spawn(FF, ['-hide_banner', ...args], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  live.add(p); p.on('close', () => live.delete(p))
  return p
}
export interface RunOpts { duration?: number; onProgress?: (p: number) => void; signal?: AbortSignal; onData?: (b: Buffer) => void }
/** Executa ffmpeg até o fim. `onData` recebe stdout com contrapressão natural (processamento síncrono). */
export function run(args: string[], o: RunOpts = {}): Promise<string> {
  return new Promise((res, rej) => {
    const p = ff([...(o.onProgress ? ['-progress', 'pipe:2', '-nostats'] : []), '-loglevel', 'error', '-y', ...args])
    let err = ''
    const kill = () => p.kill('SIGKILL')
    o.signal?.addEventListener('abort', kill, { once: true })
    p.stdout!.on('data', (b: Buffer) => o.onData?.(b))
    p.stderr!.on('data', (b: Buffer) => {
      const s = String(b), m = [...s.matchAll(/out_time_us=(\d+)/g)].pop()
      if (m && o.duration) o.onProgress?.(Math.min(1, +m[1] / 1e6 / o.duration))
      err = (err + s.replace(/^\w+=.*\n?/gm, '')).slice(-4000)
    })
    p.on('error', (e) => rej(new Error((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'FFmpeg não encontrado. Instale o FFmpeg e reinicie o estúdio.' : e.message)))
    p.on('close', (c) => {
      o.signal?.removeEventListener('abort', kill)
      if (o.signal?.aborted) rej(new Error('Cancelado'))
      else if (c) rej(new Error(err.trim() || `ffmpeg saiu com código ${c}`))
      else res(err)
    })
  })
}
export async function collect(args: string[], signal?: AbortSignal): Promise<Buffer> {
  const b: Buffer[] = []
  await run(args, { onData: (x) => b.push(x), signal })
  return Buffer.concat(b)
}

export interface Probe { format: string; duration: number; video?: { codec: string; width: number; height: number; fps: number; alpha: boolean; hdr: boolean; matrix?: string; frames?: number }; audio?: { codec: string; channels: number; rate: number }; size: number }
export function probe(file: string): Promise<Probe> {
  return new Promise((res, rej) => {
    const p = spawn(FP, ['-v', 'error', ...SAFE_IN, '-print_format', 'json', '-show_format', '-show_streams', file], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let o = '', e = ''
    p.stdout.on('data', (b) => (o += b)); p.stderr.on('data', (b) => (e += b))
    p.on('error', () => rej(new Error('FFprobe não encontrado. Instale o FFmpeg e reinicie o estúdio.')))
    p.on('close', (c) => {
      if (c) return rej(new Error('Arquivo de mídia inválido ou corrompido. ' + e.trim().split('\n')[0]))
      const j = JSON.parse(o), v = j.streams.find((s: any) => s.codec_type === 'video' && !s.disposition?.attached_pic), a = j.streams.find((s: any) => s.codec_type === 'audio')
      const rate = (s?: string) => { const [x, y] = (s ?? '0/1').split('/').map(Number); return y ? x / y : 0 }
      let fps = v ? rate(v.avg_frame_rate) || rate(v.r_frame_rate) : 0
      if (fps > 240 || !Number.isFinite(fps)) fps = 30
      const rot = Math.abs(v?.side_data_list?.find((s: any) => s.rotation != null)?.rotation ?? 0) % 180 === 90
      res({
        format: j.format.format_name, duration: +(j.format.duration ?? v?.duration ?? a?.duration ?? 0), size: +j.format.size,
        video: v && { codec: v.codec_name, width: rot ? v.height : v.width, height: rot ? v.width : v.height, fps, alpha: /^(yuva|rgba|bgra|argb|abgr|gbrap|ya)/.test(v.pix_fmt ?? '') || v.codec_name === 'gif' || v.tags?.alpha_mode === '1' || v.tags?.ALPHA_MODE === '1', hdr: ['smpte2084', 'arib-std-b67'].includes(v.color_transfer), matrix: v.color_space, frames: +v.nb_frames || undefined },
        audio: a && { codec: a.codec_name, channels: a.channels, rate: +a.sample_rate },
      })
    })
  })
}

const list = (f: string) => { const r = spawnSync(FF, ['-hide_banner', f], { encoding: 'utf8', windowsHide: true }); return r.stdout ?? '' }
export interface Caps { ok: boolean; version: string; encoders: string[]; hw: string[]; zscale: boolean; cpus: number }
let caps: Caps | undefined
export function ffCaps(): Caps {
  if (caps) return caps
  const v = spawnSync(FF, ['-version'], { encoding: 'utf8', windowsHide: true })
  if (v.error || v.status) return { ok: false, version: '', encoders: [], hw: [], zscale: false, cpus: availableParallelism() }
  const enc = list('-encoders'), has = (n: string) => new RegExp(`\\s${n}\\s`).test(enc)
  const encoders = ['libx264', 'libx265', 'libopenh264', 'prores_ks', 'libvpx-vp9', 'libvpx', 'aac', 'libmp3lame', 'libopus', 'libsvtav1'].filter(has)
  // codificadores de GPU só são oferecidos se realmente codificarem um quadro nesta máquina
  const hw = ['h264_nvenc', 'hevc_nvenc', 'h264_videotoolbox', 'hevc_videotoolbox', 'h264_qsv', 'hevc_qsv', 'h264_amf', 'hevc_amf'].filter((n) => has(n) &&
    spawnSync(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:d=0.1', '-c:v', n, '-f', 'null', '-'], { timeout: 6000, windowsHide: true }).status === 0)
  caps = { ok: true, version: v.stdout.split('\n')[0].split(' ')[2], encoders, hw, zscale: /\szscale\s/.test(list('-filters')), cpus: availableParallelism() }
  return caps
}

/** entrada de cor correta: HDR → SDR quando possível; HD sem tag tratado como BT.709 */
export function colorIn(p: Probe): string[] {
  const v = p.video
  if (v?.hdr && ffCaps().zscale) return ['zscale=t=linear:npl=203', 'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=hable:desat=0', 'zscale=t=bt709:m=bt709:r=tv', 'format=yuv420p']
  return []
}
export const inMatrix = (p: Probe) => (p.video && (!p.video.matrix || p.video.matrix === 'unknown') && p.video.height >= 720 ? ':in_color_matrix=bt709' : '')
