/**
 * Openverse (WordPress Foundation): busca de áudio aberto. Só CC0, domínio público e CC BY entram, com origem e crédito gravados.
 * O navegador nunca informa um endereço: envia o id, e o servidor consulta a API e baixa com limites.
 */
import { lookup } from 'node:dns/promises'
import { rmSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { DIR, HttpError, readJson, safeName, writeJson } from './store.ts'
import { ingest, mdir, meta, type Meta } from './media.ts'
import { score } from '../core/search.ts'
import { existsSync } from 'node:fs'

const BASE = process.env.FELPS_OPENVERSE || 'https://api.openverse.org', TEST = !!process.env.FELPS_OPENVERSE, MAX = 30e6
const OK = new Set(['cc0', 'pdm', 'by']), EXT: Record<string, string> = { mp3: '.mp3', mp32: '.mp3', mpeg: '.mp3', ogg: '.ogg', oga: '.ogg', wav: '.wav', 'x-wav': '.wav', wave: '.wav', flac: '.flac', 'x-flac': '.flac', mp4: '.m4a', m4a: '.m4a', 'x-m4a': '.m4a' }
/** clichês que o sound design não deve escolher sozinho */
const CLICHE = /\b(boing|cartoon|ding|whoosh|swoosh|meme|vine|airhorn|laser|8.?bit|game|comic|funny)\b/i
export interface OpenSound { id: string; title: string; creator: string; license: string; url: string; duration: number; source: string; attribution: string; tags: string }

/** chave gratuita opcional (OPENVERSE_CLIENT_ID e OPENVERSE_CLIENT_SECRET): sem ela, o Openverse permite poucas buscas por dia */
let token: { v: string; until: number } | undefined
async function auth(): Promise<Record<string, string>> {
  const id = process.env.OPENVERSE_CLIENT_ID, secret = process.env.OPENVERSE_CLIENT_SECRET
  if (!id || !secret) return {}
  if (!token || token.until < Date.now()) {
    const r = await fetch(BASE + '/v1/auth_tokens/token/', { method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }), signal: AbortSignal.timeout(15000) }).catch(() => undefined), j: any = r?.ok ? await r.json() : undefined
    if (!j?.access_token) throw new HttpError(502, 'O Openverse não aceitou a chave configurada')
    token = { v: j.access_token, until: Date.now() + (+j.expires_in - 60) * 1000 }
  }
  return { authorization: 'Bearer ' + token.v }
}
async function get(path: string): Promise<any> {
  const h = await auth()
  const r = await fetch(BASE + path, { headers: { ...h, accept: 'application/json', 'user-agent': 'video-editor/1.0' }, signal: AbortSignal.timeout(15000) }).catch(() => { throw new HttpError(502, 'Não foi possível acessar o Openverse. Verifique a internet.') })
  if (r.status === 429) throw new HttpError(429, h.authorization ? 'O limite de buscas do Openverse foi atingido. Tente de novo mais tarde.' : 'O limite de buscas do Openverse sem chave foi atingido por hoje. Uma chave gratuita aumenta esse limite (veja o README).')
  if (r.status === 404) throw new HttpError(404, 'Este áudio não existe mais no Openverse')
  if (!r.ok) throw new HttpError(502, `O Openverse respondeu com erro ${r.status}`)
  return r.json()
}
const conv = (a: any): OpenSound => ({ id: String(a.id), title: String(a.title ?? 'Sem título').slice(0, 120), creator: String(a.creator ?? 'Autor não informado').slice(0, 120), license: a.license === 'cc0' ? 'CC0 1.0' : a.license === 'pdm' ? 'Domínio público' : `CC BY ${a.license_version ?? ''}`.trim(), url: /^https?:/.test(a.foreign_landing_url ?? '') ? a.foreign_landing_url : '', duration: (+a.duration || 0) / 1000, source: String(a.source ?? ''), attribution: a.license === 'by' ? String(a.attribution ?? `${a.title}, ${a.creator}, CC BY`) : '', tags: (a.tags ?? []).map((t: any) => t.name).join(' ') })
/** resultados guardados por 30 dias em disco: repetir uma busca não gasta o limite */
export async function searchOpen(q: string, short = false): Promise<OpenSound[]> {
  q = q.trim().toLowerCase().slice(0, 120); if (!q) throw new HttpError(400, 'Digite o que procurar')
  const f = join(DIR.library, 'openverse-buscas.json'), key = q + (short ? '|curto' : ''), all = readJson<Record<string, { at: number; r: OpenSound[] }>>(f) ?? {}
  if (all[key] && Date.now() - all[key].at < 30 * 864e5) return all[key].r
  const j = await get(`/v1/audio/?${new URLSearchParams({ q, license: 'cc0,pdm,by', page_size: '20', ...(short ? { length: 'shortest' } : {}) })}`)
  const r: OpenSound[] = (j.results ?? []).filter((a: any) => OK.has(a.license) && /^[0-9a-f-]{36}$/i.test(a.id) && a.url).map(conv)
  writeJson(f, Object.fromEntries([...Object.entries({ ...(readJson<typeof all>(f) ?? {}), [key]: { at: Date.now(), r } })].slice(-300)))
  return r
}
/** só endereços públicos: impede que um resultado aponte para a rede local */
export const isPublic = (ip: string) => !/^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.|::1?$|f[cd]|fe[89ab]|ff|::ffff:)/i.test(ip)
async function download(url: string, out: string): Promise<string> {
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url)
    if (!TEST) {
      if (u.protocol !== 'https:' || u.port) throw new HttpError(400, 'Endereço de áudio não permitido')
      // com proxy corporativo a resolução local pode falhar; nesse caso quem resolve é o proxy
      const ips = await lookup(u.hostname, { all: true }).catch(() => { if (/^[\d.:[\]]+$|localhost|\.local$|\.internal$/.test(u.hostname)) throw new HttpError(400, 'Endereço de áudio não permitido'); return [] })
      if (ips.some((i) => !isPublic(i.address))) throw new HttpError(400, 'Endereço de áudio não permitido')
    }
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'video-editor/1.0' } }).catch(() => { throw new HttpError(502, `Não foi possível baixar de ${u.hostname}`) })
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location')!, u).href; continue }
    if (!r.ok || !r.body) throw new HttpError(502, `O áudio não está disponível em ${u.hostname} (${r.status})`)
    const type = (r.headers.get('content-type') ?? '').split(';')[0].toLowerCase(), ext = EXT[type.split('/')[1] ?? ''] ?? ('.' + u.pathname.split('.').pop()!.toLowerCase())
    if (!Object.values(EXT).includes(ext) || !/^(audio\/|application\/(octet-stream|ogg)|video\/(ogg|mp4)|binary\/)/.test(type)) throw new HttpError(415, 'O endereço não entregou um arquivo de áudio')
    const f = await open(out, 'w'); let n = 0
    try { for await (const b of r.body as any) { n += b.length; if (n > MAX) throw new HttpError(413, 'Áudio maior que 30 MB'); await f.write(b) } } finally { await f.close() }
    return ext
  }
  throw new HttpError(502, 'Redirecionamentos demais')
}
export async function useOpen(id: string): Promise<Meta> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Identificador inválido')
  const mid = 'ov_' + id; if (existsSync(join(mdir(mid), 'meta.json'))) return meta(mid)
  const a = await get(`/v1/audio/${id}/`); if (!OK.has(a.license)) throw new HttpError(403, 'A licença deste áudio não permite uso no estúdio')
  const s = conv(a), tmp = join(DIR.tmp, mid + '.part')
  try { const ext = await download(String(a.url), tmp); return await ingest(tmp, safeName(s.title) + ext, { id: mid, license: { license: s.license, source: `Openverse (${s.source}), por ${s.creator}`, url: s.url, attribution: s.attribution }, tags: ['sfx', 'openverse'] }) } finally { rmSync(tmp, { force: true }) }
}
/** escolha automática para o sound design: título compatível, duração adequada e sem clichês; senão, nada */
export async function pickOpen(q: string, max: number): Promise<Meta | undefined> {
  const w = q.split(' ').length, l = (await searchOpen(q, true)).filter((s) => s.duration > 0.05 && s.duration <= max && !CLICHE.test(s.title + ' ' + s.tags)).map((s) => ({ s, n: score(q, s.title) * 2 + score(q, s.tags) })).filter((r) => r.n >= w * 3).sort((a, b) => b.n - a.n)
  for (const { s } of l.slice(0, 3)) try { return await useOpen(s.id) } catch (e) { if (e instanceof HttpError && e.status === 429) throw e }
}
