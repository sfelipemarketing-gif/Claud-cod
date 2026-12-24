import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const DATA = resolve(process.env.FELPS_DIR || join(APP, 'dados'))
export const DIR = { media: join(DATA, 'midia'), projects: join(DATA, 'projetos'), exports: join(DATA, 'exportacoes'), tmp: join(DATA, 'tmp'), library: join(DATA, 'biblioteca'), trash: join(DATA, 'lixeira') }
for (const d of Object.values(DIR)) mkdirSync(d, { recursive: true })

export class HttpError extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status } }
/** impede path traversal: ids só podem ter letras, números, _ e - */
export const safeId = (s: string) => { if (!/^[\w-]{1,80}$/.test(s)) throw new HttpError(400, 'Identificador inválido'); return s }
export const safeName = (s: string) => s.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+/, '').trim().slice(0, 120).replace(/[. ]+$/, '').replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '$1-') || 'sem-nome'
export const readJson = <T>(f: string): T | undefined => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return undefined } }
/** no Windows, antivírus e indexador seguram arquivos por instantes: tenta de novo por até 2 s antes de desistir */
export function moveSync(a: string, b: string, move = renameSync) {
  for (let i = 0; ; i++) try { return move(a, b) } catch (e) { if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100) }
}
/** gravação atômica: um corte de energia nunca deixa o projeto pela metade */
export function writeJson(f: string, d: unknown, mode = 0o644) {
  const t = `${f}.${process.pid}.tmp`
  writeFileSync(t, JSON.stringify(d), { mode }); moveSync(t, f)
}
export function uniquePath(dir: string, base: string, ext: string) {
  let f = join(dir, base + ext)
  for (let i = 2; existsSync(f); i++) f = join(dir, `${base} (${i})${ext}`)
  return f
}
