import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import type { Cue } from '../core/subs.ts'
import { APP, HttpError } from './store.ts'
import { enqueue } from './jobs.ts'
import { meta, pcmFile } from './media.ts'

const PY = process.env.FELPS_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
let ok: boolean | undefined
export const whisperAvailable = () => (ok ??= spawnSync(PY, ['-I', '-c', 'import faster_whisper'], { timeout: 20000, windowsHide: true }).status === 0)
export async function transcribe(id: string, model = 'small', lang = 'pt'): Promise<Cue[]> {
  if (!whisperAvailable()) throw new HttpError(501, 'Transcrição automática requer o faster-whisper. Instale com: pip install faster-whisper — ou importe um arquivo SRT/VTT.')
  if (!/^[\w.-]{1,40}$/.test(model) || !/^[a-z]{2}$/.test(lang)) throw new HttpError(400, 'Parâmetros inválidos')
  const f = await pcmFile(id)
  return enqueue('legendas', `Transcrevendo ${meta(id).name}`, (rep, signal) => new Promise<Cue[]>((res, rej) => {
    const p = spawn(PY, [join(APP, 'server/whisper.py'), f, model, lang], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }), cues: Cue[] = []
    let buf = '', err = ''
    signal.addEventListener('abort', () => p.kill('SIGKILL'), { once: true })
    p.stderr.on('data', (b) => (err = (err + b).slice(-1500)))
    p.stdout.on('data', (b) => { buf += b; const l = buf.split('\n'); buf = l.pop()!; for (const x of l) if (x.startsWith('{')) { const c = JSON.parse(x); cues.push(c); rep(Math.min(0.99, c.e / meta(id).duration), 'Reconhecendo fala') } })
    p.on('error', rej); p.on('close', (c) => (c ? rej(new Error('Falha na transcrição: ' + (err.trim().split('\n').pop() ?? ''))) : res(cues)))
  }), id).promise
}
