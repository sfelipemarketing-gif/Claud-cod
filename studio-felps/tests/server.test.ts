/** Segurança e recuperação do servidor, por HTTP real. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { fixtures } from './fixtures.ts'
import { newProject } from '../core/model.ts'
import * as O from '../core/ops.ts'

const data = mkdtempSync(join(tmpdir(), 'felps-h-')); process.env.FELPS_DIR = data
let port = 0, close: () => Promise<void>, fx: ReturnType<typeof fixtures>
const raw = (method: string, path: string, headers: Record<string, string> = {}, body?: string | Buffer) => new Promise<{ s: number; t: string; h: any }>((ok, no) => { const r = request({ host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (x) => { const b: Buffer[] = []; x.on('data', (c) => b.push(c)); x.on('end', () => ok({ s: x.statusCode!, t: Buffer.concat(b).toString(), h: x.headers })) }); r.on('error', no); r.end(body) })
const up = (name: string, b: string | Buffer) => raw('PUT', '/api/media?nome=' + encodeURIComponent(name), {}, b)
beforeAll(async () => { fx = fixtures(join(tmpdir(), 'felps-fixtures')); ({ port, close } = await (await import('../server/app.ts')).startServer({ port: 0 })) }, 90000)
afterAll(async () => { await close(); rmSync(data, { recursive: true, force: true }) })

describe('acesso', () => {
  it('recusa outro host (DNS rebinding) e outra origem', async () => {
    expect((await raw('GET', '/api/projects', { host: 'site.com' })).s).toBe(403); expect((await raw('GET', '/api/projects', { origin: 'https://site.com' })).s).toBe(403)
    expect((await raw('POST', '/api/render', { 'sec-fetch-site': 'cross-site' }, '{}')).s).toBe(403); expect((await raw('GET', '/api/projects')).s).toBe(200)
  })
  it('não sai das pastas do estúdio', async () => {
    for (const p of ['/..%2f..%2fetc%2fpasswd', '/api/media/..%2f..%2fx/file', '/api/projects/..%2f..%2f..%2fetc', '/api/exports/..%2f..%2fpackage.json', '/api/exports/.oculto', '/api/library/..%2fx.wav']) { const r = await raw('GET', p); expect(r.s, p).toBeGreaterThanOrEqual(400); expect(r.t).not.toContain('root:') }
  })
  it('a chave da API nunca volta', async () => {
    const r = await raw('POST', '/api/ai/config', {}, JSON.stringify({ apiKey: 'sk-ant-segredo-de-teste-123456' })), s = await raw('GET', '/api/status')
    expect(r.t + s.t).not.toContain('segredo'); await raw('POST', '/api/ai/config', {}, JSON.stringify({ apiKey: null }))
  })
})
describe('arquivos', () => {
  it('recusa conteúdo disfarçado, listas de reprodução e tipos executáveis', async () => {
    expect((await up('v.mp4', '#!/bin/sh\nrm -rf /')).s).toBe(415); expect((await up('x.sh', 'echo')).s).toBe(415); expect((await up('a.html', '<script>')).s).toBe(415)
    expect((await up('l.mp4', '#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n')).s).toBe(415); expect((await up('c.mp4', "ffconcat version 1.0\nfile '/etc/passwd'\n")).s).toBe(415)
  })
  it('SVG com script é servido em sandbox', async () => { const r = JSON.parse((await up('x.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><script>alert(1)</script></svg>')).t), f = await raw('GET', `/api/media/${r.id}/file`); expect(f.h['content-security-policy']).toContain('sandbox') })
  it('original fica intacto, byte a byte', async () => {
    const h = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex'), a = h(fx.movel), r = JSON.parse((await raw('POST', '/api/media/path', {}, JSON.stringify({ path: fx.movel }))).t)
    await raw('GET', `/api/media/${r.id}/analysis`); await raw('POST', `/api/media/${r.id}/derive`, {}, JSON.stringify({ op: 'reverse', from: 0, dur: 1 })); await raw('DELETE', `/api/media/${r.id}`)
    expect(existsSync(fx.movel)).toBe(true); expect(h(fx.movel)).toBe(a)
  }, 40000)
})
describe('projetos', () => {
  it('salva, versiona, duplica, faz backup, recupera e recusa arquivo corrompido', async () => {
    const m = JSON.parse((await up('foto.png', readFileSync(fx.foto))).t), p = newProject('Cliente'); p.media.push(m); O.placeMedia(p, m.id, 0)
    expect((await raw('PUT', '/api/projects?versao=Aprovada', {}, JSON.stringify(p))).s).toBe(200)
    const v = JSON.parse((await raw('GET', `/api/projects/${p.id}/versions`)).t); expect(v[0].name).toBe('Aprovada'); expect(JSON.parse((await raw('GET', `/api/projects/${p.id}/versions/${encodeURIComponent(v[0].file)}`)).t).clips.length).toBe(1)
    const d = JSON.parse((await raw('POST', `/api/projects/${p.id}/duplicate`)).t); expect(d.id).not.toBe(p.id)
    const b = JSON.parse((await raw('POST', `/api/projects/${p.id}/backup`)).t); expect(b.bytes).toBeGreaterThanOrEqual(readFileSync(fx.foto).length)
    expect((await raw('PUT', '/api/projects', {}, '{"id":"x"}')).s).toBe(400); expect((await raw('PUT', '/api/projects', {}, '{ruim')).s).toBe(400)
    await raw('DELETE', `/api/projects/${d.id}`); expect((await raw('GET', `/api/projects/${d.id}`)).s).toBe(404); expect((await raw('GET', `/api/projects/${p.id}`)).s).toBe(200)
  })
  it('exportar vazio ou inválido dá erro claro', async () => { const p = newProject('v'), r = await raw('POST', '/api/render', {}, JSON.stringify({ project: p, settings: { from: 0, to: 0, fps: 30, width: 100, height: 100, name: 'x', format: 'mp4' } })); expect(r.s).toBe(400); expect(r.t).toContain('vazia') })
})

it('Windows: arquivo travado por instantes não perde a gravação; nomes reservados são ajustados', async () => {
  const { moveSync, safeName } = await import('../server/store.ts'); let n = 0
  moveSync('a', 'b', () => { if (++n < 3) throw Object.assign(new Error('x'), { code: 'EPERM' }) }); expect(n).toBe(3)
  n = 0; expect(() => moveSync('a', 'b', () => { n++; throw Object.assign(new Error('x'), { code: 'ENOENT' }) })).toThrow(); expect(n).toBe(1)
  expect(safeName('con.mp4')).toBe('con-.mp4'); expect(safeName('Contato.mp4')).toBe('Contato.mp4'); expect(safeName('fim...')).toBe('fim')
})

it('a compilação não herda configuração de PostCSS da pasta de cima (no Windows a busca do Vite sobe até o outro projeto)', async () => {
  const { resolveConfig } = await import('vite'), c = await resolveConfig({ root: join(import.meta.dirname, '..'), logLevel: 'silent' }, 'build'); expect(c.css.postcss).toEqual({ plugins: [] })
})

it('editar: monta por texto, ajusta o mesmo projeto e recusa comando inválido ou saída sobre o original', async () => {
  const { spawnSync } = await import('node:child_process'), { mkdtempSync, writeFileSync, readFileSync: rd } = await import('node:fs'), { tmpdir } = await import('node:os')
  const d = mkdtempSync(join(tmpdir(), 'editar-')), app = join(import.meta.dirname, '..'), v = join(d, 'a.mp4'), st = join(d, 'p.json')
  spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=3', v]); const orig = rd(v)
  const run = (...a: string[]) => { const r = spawnSync(process.execPath, ['server/editar.ts', ...a], { cwd: app, encoding: 'utf8', env: { ...process.env, FELPS_DIR: join(d, 'dados') } }); return { code: r.status, out: r.stdout + r.stderr } }
  const a = run(v, '--pedido', 'Monte um Reels de 2 segundos com o título "Olá"'); expect(a.code, a.out).toBe(0); expect(a.out).toContain('1080×1920')
  const id = /Projeto: (\S+)/.exec(a.out)![1]
  // o logo mantém o tamanho próprio ao virar vertical, em vez de ser cortado pelas bordas
  const logo = join(d, 'logo.png'); spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=400x200', '-frames:v', '1', logo])
  const g = run(v, logo, '--pedido', 'Monte um Reels de 4 segundos com o logo no final'); expect(g.code, g.out).toBe(0)
  const pj = JSON.parse(rd(join(d, 'dados', 'projetos', /Projeto: (\S+)/.exec(g.out)![1], 'projeto.felps'), 'utf8')), lc = pj.clips.find((c: { tag?: string }) => c.tag === 'logo-fim'); expect(lc.fit).not.toBe('cover'); expect(pj.clips.find((c: { type: string }) => c.type === 'video').fit).toBe('cover')
  writeFileSync(st, JSON.stringify([{ cmd: 'addMarker', args: { at: 1, label: 'x' } }])); const b = run('--projeto', id, '--passos', st); expect(b.code, b.out).toBe(0)
  writeFileSync(st, '[{"cmd":"nada"}]'); expect(run('--projeto', id, '--passos', st).code).toBe(2)
  expect(run(v, '--saida', v).code).toBe(2); expect(rd(v).equals(orig)).toBe(true)
})
