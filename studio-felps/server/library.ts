import { copyFileSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { DIR, HttpError } from './store.ts'
import { LICENSE, SOUNDS, renderSound } from './synth.ts'
import { ingest, mdir, meta, type Meta } from './media.ts'
import { enqueue } from './jobs.ts'

const f = (id: string) => join(DIR.library, id + '.wav')
export const catalog = () => SOUNDS.map(({ make: _m, ...s }) => ({ ...s, ready: existsSync(f(s.id)), ...LICENSE }))
function ensure(id: string) {
  const d = SOUNDS.find((s) => s.id === id)
  if (!d) throw new HttpError(404, 'Som não encontrado')
  if (!existsSync(f(id))) { writeFileSync(f(id) + '.part', renderSound(d)); renameSync(f(id) + '.part', f(id)) }
  return { d, file: f(id) }
}
export const soundFile = (id: string) => ensure(id).file
export async function useSound(id: string): Promise<Meta> {
  const { d, file } = ensure(id), mid = 'lib_' + id
  if (existsSync(join(mdir(mid), 'meta.json'))) return meta(mid)
  const t = join(DIR.tmp, mid + Date.now() + '.wav')
  copyFileSync(file, t)
  return ingest(t, d.name + '.wav', { id: mid, license: LICENSE, tags: [d.kind === 'trilha' ? 'trilha' : 'sfx', d.cat] })
}
/** gera a biblioteca em segundo plano na primeira execução */
export function warm() {
  const miss = SOUNDS.filter((s) => !existsSync(f(s.id)))
  if (miss.length) enqueue('biblioteca', 'Sintetizando biblioteca de sons', async (rep) => { for (let i = 0; i < miss.length; i++) { ensure(miss[i].id); rep((i + 1) / miss.length, miss[i].name); await new Promise((r) => setTimeout(r, 5)) } })
}
