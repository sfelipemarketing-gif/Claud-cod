/** Mídias de teste geradas localmente (sem arquivos de terceiros). */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderSound, SOUNDS } from '../server/synth.ts'

const ff = (a: string[], input?: Buffer) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { input, maxBuffer: 1 << 30 }); if (r.status) throw new Error(String(r.stderr)); return r.stdout }
/** quadro n: 12 blocos = bits de n; o restante é um degradê */
export function coded(file: string, n: number, w: number, h: number, fps: number) {
  const b = Buffer.alloc(w * h * 3 * n), bw = w / 12
  for (let f = 0; f < n; f++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (f * w * h + y * w + x) * 3, v = y < h / 2 ? ((f >> Math.floor(x / bw)) & 1 ? 235 : 20) : Math.round((x / w) * 255); b[i] = b[i + 1] = b[i + 2] = v }
  ff(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-r', String(fps), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '12', '-g', '48', '-pix_fmt', 'yuv420p', file], b)
}
export function decodeIndex(px: Uint8Array, w: number, h: number) { let n = 0; for (let b = 0; b < 12; b++) { const x = Math.floor((b + 0.5) * (w / 12)), y = Math.floor(h / 4); if (px[(y * w + x) * 4] > 128) n |= 1 << b } return n }
export const frames = (file: string, w: number, h: number) => { const o = ff(['-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']), s = w * h * 4; return Array.from({ length: o.length / s }, (_, i) => new Uint8Array(o.buffer, o.byteOffset + i * s, s)) }

export function fixtures(dir: string) {
  mkdirSync(dir, { recursive: true })
  const p = (f: string) => join(dir, f), mk = (f: string, a: string[]) => { if (!existsSync(p(f))) ff([...a, p(f)]); return p(f) }
  if (!existsSync(p('codigo.mp4'))) coded(p('codigo.mp4'), 240, 480, 270, 30)
  const V = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac']
  return {
    codigo: p('codigo.mp4'),
    // três cenas distintas + "fala" simulada com pausas
    cenas: mk('entrevista.mp4', ['-f', 'lavfi', '-i', 'mandelbrot=s=1280x720:r=30:start_scale=2:end_scale=.4', '-f', 'lavfi', '-i', 'gradients=s=1280x720:r=30:c0=0x203050:c1=0xe08040:c2=0x40a090:n=3:speed=.03:seed=4', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30', '-f', 'lavfi', '-i', "aevalsrc='.4*sin(2*PI*(180+60*sin(t*5))*t)*(gt(sin(t*14),-.3))*(lt(mod(t,4),2.8))':s=48000", '-filter_complex', '[0]trim=0:4,setpts=PTS-STARTPTS,format=yuv420p[a];[1]trim=0:4,setpts=PTS-STARTPTS,format=yuv420p[b];[2]trim=0:4,setpts=PTS-STARTPTS,format=yuv420p[c];[a][b][c]concat=n=3[v]', '-map', '[v]', '-map', '3:a', '-t', '12', ...V]),
    // assunto que se move da esquerda para a direita
    movel: mk('carro.mp4', ['-f', 'lavfi', '-i', 'color=0x35404a:s=1280x720:r=30', '-f', 'lavfi', '-i', 'color=0xe0452f:s=150x150:r=30', '-filter_complex', "[0]noise=alls=8:allf=t[n];[1]drawbox=x=30:y=40:w=40:h=70:c=white:t=fill,drawbox=x=90:y=20:w=30:h=30:c=black:t=fill[q];[n][q]overlay=x='120+t*150':y='280+40*sin(t*2)'", '-t', '6', ...V]),
    logo: (() => { writeFileSync(p('logo-felps.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect x="10" y="10" width="380" height="180" rx="30" fill="#ff7a45"/><circle cx="100" cy="100" r="50" fill="#fff"/><rect x="180" y="70" width="170" height="60" rx="10" fill="#16171b"/></svg>'); return p('logo-felps.svg') })(),
    foto: mk('foto.png', ['-f', 'lavfi', '-i', 'gradients=s=1600x1200:c0=0x0a2a4a:c1=0xf0c080:x0=0:y0=0:x1=1600:y1=1200:d=1', '-frames:v', '1', '-update', '1']),
    batida: (() => { if (!existsSync(p('batida.wav'))) writeFileSync(p('batida.wav'), renderSound(SOUNDS.find((s) => s.id === 'trilha-pulso')!)); return p('batida.wav') })(),
  }
}
