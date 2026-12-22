/**
 * Earshot (MIT, github.com/Leonxlnx/earshot): cria um som em código a partir de uma descrição.
 * Opcional e isolado: roda como processo separado, sem shell, no ambiente Python criado por `npm run instalar-earshot`.
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DIR, HttpError, safeName } from './store.ts'
import { ingest, mdir, meta, type Meta } from './media.ts'

export const COMMIT = '613c86743cc912c1dbbbf7a8c54ac472184b5b05', HOME = join(dirname(DIR.library), 'ferramentas', 'earshot')
const bin = () => process.env.FELPS_EARSHOT || join(HOME, ...(process.platform === 'win32' ? ['Scripts', 'earshot.exe'] : ['bin', 'earshot']))
export const hasEarshot = () => existsSync(bin())
export interface Made { media: Meta; design: string; exact: boolean; notes: string[] }

/** `variation` escolhe outra tomada do mesmo som. `exact` é falso quando o catálogo só tem algo parecido. */
export async function makeSound(want: string, variation = 0): Promise<Made> {
  if (!hasEarshot()) throw new HttpError(409, 'O Earshot não está instalado. Rode "npm run instalar-earshot" na pasta do estúdio.')
  // só letras, números e pontuação simples, começando por letra: o texto nunca vira opção do programa
  const q = want.normalize('NFC').replace(/[^\p{L}\p{N} ,.'-]/gu, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').trim().slice(0, 160), seed = Math.max(0, Math.min(99, Math.round(variation) || 0))
  if (!q) throw new HttpError(400, 'Descreva o som')
  const id = 'es_' + createHash('sha256').update(`${COMMIT}|${q.toLowerCase()}|${seed}`).digest('hex').slice(0, 24), tmp = join(DIR.tmp, id + '.wav')
  const read = (m: Meta): Made => { const [design, ok, ...notes] = m.tags?.find((t) => t.startsWith('earshot='))?.slice(8).split('|') ?? ['']; return { media: m, design, exact: ok === '1', notes } }
  if (existsSync(join(mdir(id), 'meta.json'))) return read(meta(id))
  try {
    const out = await new Promise<string>((ok, no) => execFile(bin(), ['make', q, '-o', tmp, '--seed', String(seed)], { timeout: 90000, maxBuffer: 1e6, windowsHide: true, env: { PATH: process.env.PATH, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, SYSTEMROOT: process.env.SYSTEMROOT, EARSHOT_OFFLINE: '1', PYTHONIOENCODING: 'utf-8' } }, (e, so, se) => (e ? no(new HttpError(502, 'O Earshot não conseguiu criar este som: ' + (se || e.message).trim().split('\n').pop()!.slice(0, 200))) : ok(so))))
    const line = out.split('\n').find((l) => l.includes('.wav: ')) ?? '', design = /\.wav: ([\w/-]+)/.exec(line)?.[1] ?? ''
    if (!existsSync(tmp) || !/, clean\)/.test(line)) throw new HttpError(422, 'O som criado não passou na verificação de qualidade. Tente outra descrição.')
    const notes = out.split('\n').map((l) => l.trim()).filter((l) => /^(not understood|not followed|not in this sound)|makes no /.test(l)).map((l) => l.replace(/\|/g, ' ').slice(0, 160)), exact = !notes.some((n) => /makes no |not understood/.test(n))
    return read(await ingest(tmp, safeName(q) + '.wav', { id, license: { license: 'Criado em código (Earshot, MIT)', source: `Earshot, desenho ${design}`, url: 'https://github.com/Leonxlnx/earshot', attribution: '' }, tags: ['sfx', 'earshot', `earshot=${[design, exact ? 1 : 0, ...notes].join('|')}`] }))
  } finally { rmSync(tmp, { force: true }) }
}
/** para o sound design automático: sem Earshot, ou sem um som que corresponda ao pedido, devolve undefined */
export async function tryMake(q: string, max: number, variation = 0): Promise<Meta | undefined> {
  if (!hasEarshot()) return
  const r = await makeSound(q, variation); return r.exact && r.media.duration <= max ? r.media : undefined
}
