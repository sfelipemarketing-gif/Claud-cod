import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { loadProject, uid, type Project } from '../core/model.ts'
import { DIR, HttpError, readJson, safeId, writeJson } from './store.ts'

const dir = (id: string) => join(DIR.projects, safeId(id)), file = (id: string) => join(dir(id), 'projeto.felps')
const KEEP = 40, AUTO_EVERY = 5 * 60_000

export function listProjects() {
  return readdirSync(DIR.projects).flatMap((d) => {
    const p = readJson<Project>(join(DIR.projects, d, 'projeto.felps'))
    return p ? [{ id: p.id, name: p.name, updatedAt: p.updatedAt, settings: p.settings, clips: p.clips.length, dur: p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0) / p.settings.fps, cover: p.clips.map((c) => p.media.find((m) => m.id === c.mediaId && (m.kind === 'video' || m.kind === 'image'))?.id).find(Boolean) }] : []
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
export function readProject(id: string): Project {
  if (existsSync(file(id))) { const r = readJson(file(id)); if (r) return loadProject(r) }
  // arquivo principal ilegível: recupera a versão íntegra mais recente
  for (const v of listVersions(id)) { const r = readJson(join(dir(id), 'versoes', v.file)); if (r) return loadProject(r) }
  throw new HttpError(404, 'Projeto não encontrado')
}
export function saveProject(raw: unknown, version?: string): { updatedAt: string } {
  let p: Project
  try { p = loadProject(raw) } catch (e) { throw new HttpError(400, (e as Error).message) }
  const d = dir(p.id), vd = join(d, 'versoes')
  mkdirSync(vd, { recursive: true })
  p.updatedAt = new Date().toISOString()
  const vs = listVersions(p.id)
  // cópia de segurança automática a cada 5 min de trabalho, além das versões nomeadas
  if (version || !vs.length || Date.now() - vs[0].at > AUTO_EVERY) writeJson(join(vd, `${Date.now()}_${version ? 'v_' + encodeURIComponent(version.slice(0, 60)) : 'auto'}.felps`), p)
  writeJson(file(p.id), p)
  for (const o of listVersions(p.id).filter((v) => v.auto).slice(KEEP)) rmSync(join(vd, o.file))
  return { updatedAt: p.updatedAt }
}
export function listVersions(id: string) {
  const d = join(dir(id), 'versoes')
  return !existsSync(d) ? [] : readdirSync(d).filter((f) => f.endsWith('.felps')).map((f) => { const [t, k, ...n] = f.replace('.felps', '').split('_'); return { file: f, at: +t, auto: k === 'auto', name: k === 'auto' ? 'Automática' : decodeURIComponent(n.join('_')) } }).sort((a, b) => b.at - a.at)
}
export function readVersion(id: string, f: string): Project {
  if (!listVersions(id).some((v) => v.file === f)) throw new HttpError(404, 'Versão não encontrada')
  return loadProject(readJson(join(dir(id), 'versoes', f)))
}
export function duplicateProject(id: string) { const p = readProject(id), n = { ...p, id: uid('p'), name: p.name + ' (cópia)', createdAt: new Date().toISOString() }; saveProject(n); return n }
export function trashProject(id: string) { if (!existsSync(dir(id))) throw new HttpError(404, 'Projeto não encontrado'); renameSync(dir(id), join(DIR.trash, `projeto_${id}_${Date.now()}`)) }
/** Backup completo: projeto + originais das mídias usadas, em uma pasta autocontida. */
export async function packageProject(id: string, resolveMedia: (id: string) => { path: string; name: string } | undefined) {
  const p = readProject(id), out = join(DIR.exports, `Backup ${p.name.replace(/[\\/:*?"<>|]/g, '-')} ${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}`)
  mkdirSync(join(out, 'midia'), { recursive: true })
  let bytes = 0
  const used = new Set(p.clips.flatMap((c) => [c.mediaId, c.grade?.lutId]))
  for (const m of p.media) { if (!used.has(m.id)) continue; const r = resolveMedia(m.id); if (r && existsSync(r.path)) { cpSync(r.path, join(out, 'midia', `${m.id}__${r.name}`)); bytes += statSync(r.path).size } }
  writeJson(join(out, 'projeto.felps'), p)
  return { path: out, bytes }
}
