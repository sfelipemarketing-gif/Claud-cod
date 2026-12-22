/** Sound design: detecção de momentos, alinhamento medido no quadro, equilíbrio e acervo aberto (servidor simulado). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixtures } from './fixtures.ts'
import { getMedia, newProject, type Project } from '../core/model.ts'
import { execute, interpret } from '../core/director.ts'
import type { Services } from '../core/commands.ts'
import { SD, energy, findCues, peakOf } from '../core/sound.ts'
import { mainClips } from '../core/commands.ts'
import { defRender } from '../core/render.ts'

const data = mkdtempSync(join(tmpdir(), 'felps-s-')); process.env.FELPS_DIR = data
let svc: Services, M: typeof import('../server/media.ts'), OV: typeof import('../server/openverse.ts'), srv: Server, hits: string[] = [], mode = 'ok'
const ID: Record<string, string> = {}, U = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
beforeAll(async () => {
  const { renderSound, SOUNDS } = await import('../server/synth.ts'), wav = renderSound(SOUNDS.find((s) => s.id === 'sd-madeira')!)
  srv = createServer((q, r) => {
    hits.push(q.url!); const o = `http://127.0.0.1:${(srv.address() as any).port}`, item = (n: number, title: string, license: string, url: string, duration = 400) => ({ id: U(n), title, license, license_version: '4.0', creator: 'Ana', url: o + url, duration, source: 'freesound', foreign_landing_url: 'https://freesound.org/x', attribution: `"${title}" by Ana, CC BY 4.0`, tags: [] })
    const all = [item(1, 'Soft wood tap ding', 'cc0', '/a.wav'), item(2, 'Soft wood tap', 'by-nc', '/a.wav'), item(3, 'Soft wood tap close', 'by', '/r'), item(4, 'Tap falso', 'cc0', '/html')]
    if (mode === '429') { r.writeHead(429); return r.end() }
    if (q.url!.startsWith('/v1/audio/?')) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ results: mode === 'floresta' ? [item(5, 'calm forest April NL Kampina.wav', 'by', '/a.wav')] : /wood/.test(q.url!) ? all : [] })) }
    if (q.url!.startsWith('/v1/audio/')) { const a = all.find((x) => q.url!.includes(x.id)); r.writeHead(a ? 200 : 404); return r.end(JSON.stringify(a)) }
    if (q.url === '/r') { r.writeHead(302, { location: '/a.wav' }); return r.end() }
    if (q.url === '/html') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<script>') }
    r.writeHead(200, { 'content-type': 'audio/wav' }); r.end(wav)
  })
  await new Promise<void>((k) => srv.listen(0, '127.0.0.1', k)); process.env.FELPS_OPENVERSE = `http://127.0.0.1:${(srv.address() as any).port}`
  const fx = fixtures(join(tmpdir(), 'felps-fixtures')); M = await import('../server/media.ts'); OV = await import('../server/openverse.ts'); const L = await import('../server/library.ts')
  for (const k of ['cenas', 'logo'] as const) { const f = fx[k], t = join(data, 'tmp', k + f.slice(f.lastIndexOf('.'))); copyFileSync(f, t); const m = await M.ingest(t, f.split('/').pop()!); await M.settled(m.id); ID[k] = m.id }
  svc = { analyze: (i) => M.analysis(i), library: L.catalog(), useSound: async (i) => { const m = await L.useSound(i); await M.settled(m.id); return M.publicRef(m) }, openSound: async (q, x) => { const m = await OV.pickOpen(q, x); if (m) { await M.settled(m.id); return M.publicRef(m) } }, matchCut: M.matchCut, derive: async (i, o, from, dur) => M.publicRef(await M.derive(i, o, { from, dur })) }
}, 90000)
afterAll(() => { srv.close(); rmSync(data, { recursive: true, force: true }) })
const ask = async (p: Project, t: string) => { const c = { sel: [], playhead: 0 }, plan = interpret(t, { p, ...c }), r = await execute(p, plan.steps, { svc, selMedia: [], ...c }); return { ...r, plan } }
const start = async () => { const p = newProject('s'); p.media = [ID.cenas, ID.logo].map((i) => M.publicRef(M.meta(i))); return (await ask(p, 'Monte o vídeo com o título "Olá mundo" e coloque o logo no final')).project }

describe('sound design', () => {
  it('acha os cortes dentro do vídeo pronto, o texto e o logo, e põe o PICO de cada som a até 1 quadro do evento', async () => {
    const p = await start(), r = await ask(p, 'Faça o sound design do vídeo'), q = r.project
    expect(r.plan.steps.map((s) => s.cmd)).toEqual(['soundDesign']); expect(r.results.every((s) => s.ok)).toBe(true)
    const cues = await findCues({ p, svc, sel: [], selMedia: [], playhead: 0, warn: () => {} }, mainClips(p), 1), kinds = new Set(cues.map((c) => c.kind))
    expect(kinds.has('corte')).toBe(true); expect(kinds.has('logo')).toBe(true); expect(kinds.has('texto')).toBe(true)
    const sd = q.clips.filter((c) => c.name.startsWith(SD)); expect(sd.length).toBe(cues.length)
    for (const c of sd) { const pk = peakOf((await svc.analyze(c.mediaId!)).audio!), f = c.start + (pk.t - c.in) * q.settings.fps; expect(Math.min(...cues.map((k) => Math.abs(k.f - f))), c.name).toBeLessThanOrEqual(1) }
    for (const c of sd) expect(c.name).not.toMatch(/whoosh|ding|boing/i)
    for (let i = 1; i < sd.length; i++) if (cues[i].kind === cues[i - 1].kind) expect(sd[i].mediaId).not.toBe(sd[i - 1].mediaId)
    expect(defRender(q, 100).loudness).toBe(-14)
  })
  it('efeitos de texto e corte ficam abaixo da voz', async () => {
    const q = (await ask(await start(), 'Faça o sound design')).project, x = { p: q, svc, sel: [], selMedia: [], playhead: 0, warn: () => {} }, e = await energy(x)
    for (const c of q.clips.filter((k) => k.name.startsWith(SD) && !/Assinatura|vazio|Fôlego/.test(k.name))) {
      const pk = peakOf((await svc.analyze(c.mediaId!)).audio!), i = Math.round(((c.start / q.settings.fps) + pk.t - c.in) * 10), ref = Math.max(...e.slice(Math.max(0, i - 5), i + 6))
      if (ref > 0.003) expect(pk.db + c.audio.gain!, c.name).toBeLessThan(20 * Math.log10(ref))
    }
  })
  it('refazer substitui só os sons automáticos e preserva os manuais', async () => {
    let q = (await ask(await start(), 'Adicione um impacto aqui')).project; const manual = q.clips.filter((c) => c.tag === 'sfx').map((c) => c.id); expect(manual.length).toBe(1)
    q = (await ask(q, 'Faça o sound design')).project; const n = q.clips.length; q = (await ask(q, 'Refaça a sonoplastia')).project
    expect(q.clips.length).toBe(n); expect(q.clips.some((c) => c.id === manual[0])).toBe(true)
  })
})
describe('Openverse', () => {
  it('som sem relação com o pedido não é aceito, mesmo quando a busca o devolve', async () => {
    mode = 'floresta'; const m = await OV.pickOpen('wood tap', 2); mode = 'ok'; expect(m).toBeUndefined(); rmSync(join(data, 'biblioteca', 'openverse-buscas.json'))
  })
  it('ignora licença não comercial e clichê, segue redirecionamento e grava origem e crédito', async () => {
    const l = await OV.searchOpen('soft wood tap'); expect(l.map((s) => s.id)).toEqual([U(1), U(3), U(4)])
    const m = (await OV.pickOpen('soft wood tap', 2))!; expect(m.id).toBe('ov_' + U(3)); expect(m.license).toMatchObject({ license: 'CC BY 4.0', url: 'https://freesound.org/x' }); expect(m.license!.attribution).toContain('Ana')
    expect(readFileSync(M.filePath(m)).length).toBeGreaterThan(1000)
  })
  it('recusa conteúdo que não é áudio, licença proibida e id malformado', async () => {
    await expect(OV.useOpen(U(4))).rejects.toThrow('não entregou'); await expect(OV.useOpen(U(2))).rejects.toThrow('licença'); await expect(OV.useOpen('../x')).rejects.toThrow('inválido')
    for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.0.4', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) expect(OV.isPublic(ip), ip).toBe(false)
    expect(OV.isPublic('8.8.8.8')).toBe(true)
  })
  it('só consulta quando pedido; usa som próprio quando não acha; limite atingido vira aviso', async () => {
    hits = []; await ask(await start(), 'Faça o sound design'); expect(hits).toEqual([])
    await OV.searchOpen('soft wood tap'); expect(hits, 'busca repetida vem do disco').toEqual([])
    const r = await ask(await start(), 'Faça o sound design buscando no Openverse'); expect(r.plan.steps).toMatchObject([{ cmd: 'soundDesign', args: { source: 'openverse' } }]); expect(r.results.every((s) => s.ok)).toBe(true); expect(r.project.clips.some((c) => c.mediaId?.startsWith('ov_'))).toBe(true); expect(r.project.clips.some((c) => c.mediaId?.startsWith('lib_sd'))).toBe(true)
    expect(getMedia(r.project, 'ov_' + U(3))!.license!.attribution).toContain('Ana')
    mode = '429'; rmSync(join(data, 'biblioteca', 'openverse-buscas.json')); const z = await ask(await start(), 'Faça o sound design com o Openverse'); mode = 'ok'; expect(JSON.stringify(z)).toContain('limite de buscas'); expect(z.project.clips.some((c) => c.name.startsWith(SD))).toBe(true)
  })
})

describe('Earshot', () => {
  let ES: typeof import('../server/earshot.ts'), log = join(data, 'args.txt'), calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as string[]) : [])
  beforeAll(async () => {
    const { renderSound, SOUNDS } = await import('../server/synth.ts'), wav = join(data, 'base.wav'), exe = join(data, 'earshot-falso'); writeFileSync(wav, renderSound(SOUNDS.find((s) => s.id === 'sd-madeira')!))
    // programa falso com a mesma saída do Earshot
    writeFileSync(exe, `#!${process.execPath}\nconst fs=require('fs'),a=process.argv.slice(2),q=a[1],o=a[a.indexOf('-o')+1];fs.appendFileSync(${JSON.stringify(log)},JSON.stringify(a)+'\\n');fs.copyFileSync(${JSON.stringify(wav)},o)\nconsole.log('x.wav: tock/wood (0.24 s, peak at 0.00 s, -18 LUFS, '+(/ruim/.test(q)?'clipped':'clean')+') [wood]');if(/alarm/.test(q))console.log('earshot makes no fire alarm; timer/done is only the nearest sound it has')\n`, { mode: 0o755 })
    process.env.FELPS_EARSHOT = exe; ES = await import('../server/earshot.ts')
    svc.makeSound = async (q, x, n) => { const m = await ES.tryMake(q, x, n); if (m) { await M.settled(m.id); return M.publicRef(m) } }
  })
  afterAll(() => { delete process.env.FELPS_EARSHOT })
  it('texto do usuário nunca vira opção; resultado fica em cache; som ruim ou só parecido não entra sozinho', async () => {
    const r = await ES.makeSound('--help -o /etc/x; $(id) wood tap', 0); expect(calls().at(-1)!.slice(0, 3)).toEqual(['make', 'help -o etc x id wood tap', '-o']); expect(r).toMatchObject({ design: 'tock/wood', exact: true }); expect(r.media.license?.license).toMatch(/MIT/)
    const n = calls().length; expect((await ES.makeSound('--help -o /etc/x; $(id) wood tap', 0)).design).toBe('tock/wood'); expect(calls().length).toBe(n)
    await expect(ES.makeSound('ruim')).rejects.toThrow(/qualidade/); await expect(ES.makeSound('--- ;')).rejects.toThrow(/Descreva/)
    expect((await ES.makeSound('fire alarm')).exact).toBe(false); expect(await ES.tryMake('fire alarm', 5)).toBeUndefined()
  })
  it('sound design: Openverse primeiro, Earshot no que faltar; "em código" cria tudo; sem pedir, não usa', async () => {
    mode = 'ok'; rmSync(join(data, 'biblioteca', 'openverse-buscas.json'), { force: true })
    const from = (p: Project) => p.clips.filter((c) => c.name.startsWith(SD)).map((c) => (c.mediaId!.startsWith('ov_') ? 'openverse' : c.mediaId!.startsWith('es_') ? 'earshot' : 'estudio'))
    const a = await ask(await start(), 'Faça o sound design buscando no Openverse'); expect(new Set(from(a.project))).toEqual(new Set(['openverse', 'earshot']))
    const b = await ask(await start(), 'Faça o sound design com o Earshot'); expect(new Set(from(b.project))).toEqual(new Set(['earshot']))
    const c = await ask(await start(), 'Faça o sound design'); expect(new Set(from(c.project))).toEqual(new Set(['estudio']))
  })
})
