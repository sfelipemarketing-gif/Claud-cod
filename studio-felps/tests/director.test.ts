/** Diretor: pedidos do briefing executados com mídia, análise e biblioteca reais. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixtures } from './fixtures.ts'
import { clipEnd, newProject, projectDuration, type Project } from '../core/model.ts'
import { execute, interpret } from '../core/director.ts'
import { mainClips, type Services } from '../core/commands.ts'
import { agent, check, TOOLS } from '../core/agent.ts'
import * as O from '../core/ops.ts'

const data = mkdtempSync(join(tmpdir(), 'felps-d-')); process.env.FELPS_DIR = data
let svc: Services, base: Project, M: typeof import('../server/media.ts')
const ID: Record<string, string> = {}
beforeAll(async () => {
  const fx = fixtures(join(tmpdir(), 'felps-fixtures')); M = await import('../server/media.ts'); const L = await import('../server/library.ts')
  base = newProject('teste')
  await Promise.all(Object.entries(fx).map(async ([k, f]) => { const t = join(data, 'tmp', k + f.slice(f.lastIndexOf('.'))); copyFileSync(f, t); const m = await M.ingest(t, f.split('/').pop()!); await M.settled(m.id); ID[k] = m.id }))
  svc = { analyze: (i) => M.analysis(i), library: L.catalog(), useSound: async (i) => { const m = await L.useSound(i); await M.settled(m.id); return M.publicRef(m) }, matchCut: M.matchCut, derive: async (i, o, from, dur) => M.publicRef(await M.derive(i, o, { from, dur })) }
}, 90000)
afterAll(() => rmSync(data, { recursive: true, force: true }))
const proj = (...k: string[]) => { const p = structuredClone(base); p.media = k.map((n) => M.publicRef(M.meta(ID[n]))); return p }
const ask = async (p: Project, t: string, o: Partial<{ sel: string[]; selMedia: string[]; playhead: number }> = {}) => { const c = { sel: [], playhead: 0, ...o }, plan = interpret(t, { p, ...c }), r = await execute(p, plan.steps, { svc, selMedia: [], ...c }); return { plan, ...r } }
const consistent = (p: Project) => { for (const t of p.tracks) { const c = O.onTrack(p, t.id); for (let i = 1; i < c.length; i++) expect(c[i].start, `sobreposição em ${t.name}`).toBeGreaterThanOrEqual(clipEnd(c[i - 1])) } for (const c of p.clips) { expect(Number.isInteger(c.start) && Number.isInteger(c.dur) && c.dur > 0).toBe(true); const h = O.handles(p, c); expect(c.dur).toBeLessThanOrEqual(h.maxDur) } }

describe('análise', () => {
  it('cenas, assunto em movimento, silêncios e batida', async () => {
    const a = await svc.analyze(ID.cenas); expect(a.video!.scenes.map((s) => Math.round(s * 10) / 10)).toEqual([4, 8])
    expect(a.audio!.silences.length).toBeGreaterThanOrEqual(2); expect(a.audio!.speechLike).toBeGreaterThan(0.4)
    const s = (await svc.analyze(ID.movel)).video!.subject; expect(s[2].x).toBeLessThan(0.35); expect(s[s.length - 2].x).toBeGreaterThan(0.65)
    const b = (await svc.analyze(ID.batida)).audio!; expect([60, 120]).toContain(Math.round(b.bpm)); expect(b.speechLike).toBeLessThan(0.4)
  })
  it('rastreia um ponto', async () => { const t = await M.trackPoint(ID.movel, { from: 0, dur: 4, fps: 30, x: 195 / 1280, y: 355 / 720, w: 0.12, h: 0.2 }); const e = t[t.length - 1]; expect(Math.abs(e.x - (195 + 150 * (119 / 30)) / 1280)).toBeLessThan(0.03); expect(e.score).toBeGreaterThan(0.6) })
})
describe('pedidos do briefing', () => {
  it('pedido completo de 30 s (material de 18 s): estrutura, avisos e nada inventado', async () => {
    const p = proj('cenas', 'movel', 'logo'), T = 'Crie um vídeo de 15 segundos com uma pegada cinematográfica. Quero um corte rápido nos primeiros três segundos, uma transição suave entre as cenas, uma trilha crescente, efeitos sonoros nos impactos e um color grading dramático. Finalize com meu logotipo.'
    const r = await ask(p, T), q = r.project; consistent(q)
    expect(r.results.filter((s) => !s.ok)).toEqual([]); expect(r.plan.unknown).toEqual([])
    expect(Math.abs(projectDuration(q) / 30 - 15)).toBeLessThan(0.1)
    const open = q.clips.filter((c) => c.tag === 'abertura'); expect(open.length).toBeGreaterThanOrEqual(4); expect(Math.max(...open.map(clipEnd))).toBe(90)
    expect(q.clips.some((c) => c.transIn?.type === 'dissolve')).toBe(true); expect(q.clips.find((c) => c.tag === 'trilha')!.anim['audio.gain'].length).toBeGreaterThan(2)
    expect(q.clips.some((c) => c.tag === 'sfx')).toBe(true); expect(mainClips(q).every((c) => c.grade)).toBe(true)
    const logo = q.clips.find((c) => c.tag === 'logo-fim')!; expect(clipEnd(logo)).toBe(projectDuration(q)); expect(logo.mediaId).toBe(ID.logo)
    expect(new Set(mainClips(q).map((c) => c.mediaId))).toEqual(new Set([ID.cenas, ID.movel])) // só material do usuário
    const long = await ask(p, T.replace('15', '60')); expect(long.warnings.join()).toMatch(/Não repeti nem inventei/)
    expect(p.clips.length).toBe(0) // entrada intacta: desfazer é uma única etapa
  })
  it('horizontal → vertical segue o assunto', async () => {
    const r = await ask(proj('movel'), 'Transforme este vídeo horizontal em vertical mantendo o assunto enquadrado.'), q = r.project, c = mainClips(q)[0]
    expect([q.settings.width, q.settings.height]).toEqual([1080, 1920]); expect(c.fit).toBe('cover')
    const k = c.anim['t.x']; expect(k[0].v).toBeGreaterThan(400); expect(k[k.length - 1].v).toBeLessThan(-400)
  })
  it('cortes caem nas batidas', async () => {
    const p = proj('cenas', 'movel', 'batida'), r = await ask(p, 'Sincronize os cortes com as batidas da música.'); expect(r.questions.join()).toMatch(/Adicione uma música/)
    const s = await ask(p, 'Separe as cenas, adicione a trilha e sincronize os cortes com as batidas da música'), q = s.project; consistent(q)
    const m = q.clips.find((c) => c.tag === 'trilha')!; expect(m.mediaId).toBe(ID.batida)
    const beats = (await svc.analyze(ID.batida)).audio!.beats.map((b) => Math.round(b * 30)), cuts = mainClips(q).slice(1).map((c) => c.start); expect(cuts.length).toBeGreaterThanOrEqual(3)
    for (const c of cuts) expect(Math.min(...beats.map((b) => Math.abs(b - c)))).toBeLessThanOrEqual(1)
  })
  it('abertura com logo, motion explicativo, título e perguntas quando falta informação', async () => {
    const a = await ask(proj('cenas', 'logo'), 'Faça uma abertura cinematográfica com este logotipo.'); consistent(a.project); expect(a.project.clips.filter((c) => c.tag === 'sfx').length).toBe(2)
    expect((await ask(proj('cenas'), 'Faça uma abertura cinematográfica com este logotipo.')).questions.join()).toMatch(/logotipo/)
    const m = await ask(proj(), 'Crie um motion design explicando o processo de instalação: medir o vão; cortar o vidro; instalar'); consistent(m.project); expect(m.project.clips.filter((c) => c.text).map((c) => c.text!.content)).toEqual(expect.arrayContaining(['Instalação', 'medir o vão', 'cortar o vidro', 'instalar']))
    expect(interpret('Crie um motion design explicando este processo.', { p: proj(), sel: [], playhead: 0 }).ask.length).toBe(1)
    expect((await ask(proj(), 'Crie uma animação premium para este texto: "Olá, Mundo"')).project.clips[0].text!.content).toBe('Olá, Mundo')
  })
  it('silêncios, look, transição entre dois clipes, match cut, efeitos, remoções', async () => {
    const p = proj('cenas', 'movel'); O.placeMedia(p, ID.cenas, 0); const s = await ask(p, 'remova os silêncios'); consistent(s.project); expect(projectDuration(s.project)).toBeLessThan(projectDuration(p) - 60)
    const d = (await ask(p, 'Edite este vídeo com uma estética documental.')).project; expect(d.clips.every((c) => c.type === 'audio' || c.grade!.saturation < 0)).toBe(true)
    const b = O.placeMedia(p, ID.movel, clipEnd(p.clips[0]), p.clips[0].trackId)!, ids = p.clips.map((c) => c.id)
    expect((await ask(p, 'Crie uma transição cinematográfica entre essas duas cenas.', { sel: ids })).project.clips.find((c) => c.id === b.id)!.transIn!.type).toBe('light')
    const mc = await ask(p, 'faça um match cut', { sel: ids }); expect(mc.results[0].ok).toBe(true); consistent(mc.project)
    const g = await ask(p, 'adicione grão de filme e barras de cinema'); expect(g.project.clips.filter((c) => c.type === 'adjustment').length).toBe(2)
    const rev = await ask(p, 'coloque este clipe de trás para frente', { sel: [b.id] }); expect(rev.results[0].ok).toBe(true); expect(rev.project.clips.find((c) => c.id === b.id)!.mediaId).not.toBe(ID.movel)
    const chuva = await ask(p, 'coloque um som de chuva aqui', { playhead: 60 }); expect(chuva.project.clips.find((c) => c.tag === 'sfx')).toMatchObject({ name: 'Chuva', start: 60 })
    const u = interpret('me conte uma piada', { p, sel: [], playhead: 0 }); expect(u.steps).toEqual([]); expect(u.unknown.length).toBe(1)
  })
})
describe('laço da Claude (API simulada)', () => {
  it('executa ferramentas, devolve erros ao modelo e preserva o histórico', async () => {
    const p = proj('movel'), seen: any[] = [], script = [
      { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'tool_use', id: 't1', name: 'assemble', input: {} }, { type: 'tool_use', id: 't2', name: 'applyLook', input: { look: 'inexistente' } }] },
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't3', name: 'addTitle', input: { text: 'Oi', at: 1 } }, { type: 'tool_use', id: 't4', name: 'getProject', input: {} }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Pronto.' }] },
    ]
    const x = { p, svc, sel: [], selMedia: [], playhead: 0, warn: () => {} }
    const r = await agent([], 'monte', x, { turn: async (b) => { seen.push(structuredClone(b.messages)); return { ...script[seen.length - 1], usage: { in: 1, out: 1 } } } })
    expect(r.text).toBe('Pronto.'); expect(x.p.clips.length).toBe(2); expect(r.messages.length).toBe(6)
    expect(seen[1][1].content).toEqual(script[0].content); expect(seen[2].slice(0, 3)).toEqual(seen[1])
    const res = seen[1][2].content; expect(res.length).toBe(2); expect(res[1].is_error).toBe(true)
    await expect(agent([], 'x', x, { turn: async () => ({ stop_reason: 'refusal', content: [], usage: { in: 0, out: 0 } }) })).rejects.toThrow(/recusou/)
  })
  it('valida entradas das ferramentas', () => { expect(() => check('setSpeed', { speed: 99 })).toThrow(); expect(() => check('setSpeed', {})).toThrow(); expect(() => check('split', { foo: 1 })).toThrow(); check('setSpeed', { speed: 2 }); expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length) })
  it('setClip bloqueia caminhos perigosos e tipos errados', async () => {
    const p = proj('movel'), c = O.placeMedia(p, ID.movel, 0)!, run = (set: object) => execute(p, [{ cmd: 'setClip', args: { id: c.id, set }, why: '' }], { svc, sel: [], selMedia: [], playhead: 0 }).then((r) => r.results[0].ok)
    expect(await run({ 't.x': 5 })).toBe(true); for (const s of [{ '__proto__.x': 1 }, { 't.constructor': 1 }, { mediaId: 'x' }, { 't.x': 'a' }, { 't.naoexiste': 1 }]) expect(await run(s)).toBe(false)
  })
})
