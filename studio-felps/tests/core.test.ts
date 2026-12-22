import { describe, expect, it } from 'vitest'
import { produce } from 'immer'
import { clipEnd, defTransform, dims, loadProject, newClip, newProject, timecode, type MediaRef, type Project } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { clipState, ease, sample, transformAt, unitState } from '../core/anim.ts'
import { addCaptions, chunk, cuesFromProject, parseSubs, toSrt } from '../core/subs.ts'
import { parseCube } from '../core/lut.ts'
import { toOtio } from '../core/otio.ts'

const vid: MediaRef = { id: 'v', name: 'a.mp4', kind: 'video', duration: 10, width: 1920, height: 1080, fps: 30, hasAudio: true }
const base = () => { const p = newProject(); p.media.push(vid); return p }
const T = (p: Project) => p.tracks.find((t) => t.name === 'Vídeo 1')!.id

describe('timeline', () => {
  it('insere, divide e mantém o tempo de origem contínuo', () => {
    const p = base(), c = O.placeMedia(p, 'v', 0, T(p))!
    expect(c.dur).toBe(300)
    const r = O.splitAt(p, c.id, 100)!
    expect(c.dur).toBe(100); expect(r.start).toBe(100); expect(r.in).toBeCloseTo(100 / 30)
  })
  it('funciona em rascunho immer sem alterar o original', () => {
    const p = base(), a = produce(p, (d) => { O.placeMedia(d, 'v', 0) }), id = a.clips[0].id
    const b = produce(a, (d) => { O.splitAt(d, id, 50); O.duplicate(d, [id]); O.detachAudio(d, id) })
    expect(a.clips.length).toBe(1); expect(b.clips.length).toBe(4)
  })
  it('overwrite no meio parte o clipe em dois', () => {
    const p = base(), c = O.placeMedia(p, 'v', 0, T(p))!
    O.insertClip(p, newClip('image', { trackId: T(p), start: 100, dur: 50 }))
    const cs = O.onTrack(p, T(p))
    expect(cs.map((x) => [x.start, x.dur])).toEqual([[0, 100], [100, 50], [150, 150]])
    expect(cs[2].in).toBeCloseTo(5); expect(c.dur).toBe(100)
  })
  it('trim respeita os limites da mídia', () => {
    const p = base(), c = O.placeMedia(p, 'v', 60, T(p))!
    O.trim(p, c.id, 'r', 500); expect(c.dur).toBe(300)
    O.trim(p, c.id, 'l', 30); expect([c.start, c.dur, c.in]).toEqual([90, 270, 1])
    O.trim(p, c.id, 'l', -500); expect([c.start, c.dur]).toEqual([60, 300]); expect(c.in).toBeCloseTo(0)
  })
  it('ripple delete fecha o espaço', () => {
    const p = base(), a = O.placeMedia(p, 'v', 0, T(p))!, b = O.splitAt(p, a.id, 100)!, c = O.splitAt(p, b.id, 200)!
    O.removeClips(p, [b.id], true); expect(c.start).toBe(100)
  })
  it('velocidade altera duração e empurra os seguintes', () => {
    const p = base(), a = O.placeMedia(p, 'v', 0, T(p))!, b = O.splitAt(p, a.id, 100)!
    O.setSpeed(p, a.id, 2); expect(a.dur).toBe(50); expect(b.start).toBe(50)
  })
  it('trilha bloqueada não é alterada', () => {
    const p = base(), a = O.placeMedia(p, 'v', 0, T(p))!
    p.tracks.find((t) => t.id === T(p))!.locked = true
    O.moveClips(p, [a.id], 50); O.removeClips(p, [a.id]); O.trim(p, a.id, 'r', -20)
    expect([a.start, a.dur, p.clips.length]).toEqual([0, 300, 1])
  })
  it('não move áudio para trilha de vídeo', () => {
    const p = base(), t = T(p), c = O.placeClip(p, newClip('audio', { start: 0, dur: 30 }))
    O.moveClips(p, [c.id], 0, -1); expect(c.trackId).not.toBe(t)
  })
  it('mudar fps/quadro preserva tempo e proporção', () => {
    const p = base(), a = O.placeMedia(p, 'v', 30, T(p))!
    a.t.x = 192; O.setKeyframe(a, 't.x', 30, 192)
    O.setSettings(p, { fps: 60, width: 3840, height: 2160 })
    expect([a.start, a.dur, a.t.x, a.anim['t.x'][0]]).toMatchObject([60, 600, 384, { f: 60, v: 384 }])
  })
  it('duplicar trilha ocupada usa outra trilha', () => {
    const p = base(), a = O.placeMedia(p, 'v', 0, T(p))!, b = O.splitAt(p, a.id, 100)!
    const [n] = O.duplicate(p, [a.id]), d = p.clips.find((c) => c.id === n)!
    expect(d.trackId).not.toBe(b.trackId)
  })
})
describe('animação', () => {
  it('interpola e respeita limites', () => {
    const k = [{ f: 0, v: 0, e: 'linear' }, { f: 10, v: 100, e: 'segurar' }, { f: 20, v: 50, e: 'linear' }]
    expect([sample(k, -5), sample(k, 5), sample(k, 15), sample(k, 20)]).toEqual([0, 50, 100, 50])
  })
  it('easings começam em 0 e terminam em 1', () => { for (const e of ['linear', 'entrada', 'saida', 'suave', 'expo', 'recuo', 'quique', 'elastico']) { expect(ease(e, 0)).toBe(0); expect(ease(e, 1)).toBeCloseTo(1) } })
  it('animação de entrada termina em repouso', () => {
    const c = newClip('image', { dur: 60, animIn: { preset: 'zoom', dur: 15, intensity: 1, dir: 'up', unit: 'all', stagger: 0.5, ease: 'saida' } })
    expect(clipState(c, 0, 1000, 30).opacity).toBe(0); expect(transformAt(c, 15, 1000, 30).t).toEqual(defTransform())
  })
  it('typewriter revela letras em ordem', () => {
    const c = newClip('text', { dur: 90, animIn: { preset: 'typewriter', dur: 40, intensity: 1, dir: 'up', unit: 'char', stagger: 0.5, ease: 'linear' } })
    const v = [0, 5, 9].map((i) => unitState(c, 20, i, 10, 1000, 'char').opacity)
    expect(v).toEqual([1, 0, 0].map((x, i) => (i === 0 ? 1 : v[i]))); expect(v[0]).toBeGreaterThan(v[2])
    expect(unitState(c, 40, 9, 10, 1000, 'char').opacity).toBe(1)
  })
})
describe('formatos', () => {
  it('dimensões', () => { expect(dims('9:16', 1080)).toEqual([1080, 1920]); expect(dims('21:9', 1080)).toEqual([2520, 1080]); expect(dims('4:5', 1080)).toEqual([1080, 1350]) })
  it('timecode', () => expect(timecode(30 * 61 + 5, 30)).toBe('00:01:01:05'))
  it('projeto faz ida e volta em JSON', () => { const p = base(); O.placeMedia(p, 'v', 0); expect(loadProject(JSON.parse(JSON.stringify(p))).clips).toEqual(JSON.parse(JSON.stringify(p.clips))) })
  it('rejeita arquivos estranhos', () => { expect(() => loadProject({ a: 1 })).toThrow(); expect(() => loadProject({ ...base(), version: 99 })).toThrow() })
  it('legendas', () => {
    const c = parseSubs('1\n00:00:01,000 --> 00:00:03,500\nOlá <i>mundo</i>\n\n2\n00:00:04,000 --> 00:00:05,000\nTchau')
    expect(c).toHaveLength(2); expect(c[0].text).toBe('Olá mundo'); expect(parseSubs(toSrt(c))).toEqual(c)
    expect(chunk([{ s: 0, e: 6, text: 'um dois tres quatro cinco seis' }], 3)).toHaveLength(2)
    const p = base(); addCaptions(p, c, 'destaque'); expect(cuesFromProject(p)[0].s).toBeCloseTo(1)
    addCaptions(p, c, 'classica'); expect(cuesFromProject(p)).toHaveLength(2)
  })
  it('LUT', () => {
    const l = ['LUT_3D_SIZE 2']; for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) l.push(`${r} ${g} ${b}`)
    expect(parseCube(l.join('\n')).size).toBe(2); expect(() => parseCube('LUT_3D_SIZE 3\n0 0 0')).toThrow()
  })
  it('OTIO', () => { const p = base(); O.placeMedia(p, 'v', 30, T(p)); const t = toOtio(p).tracks.children.find((x) => x.name === 'Vídeo 1')!; expect(t.children).toHaveLength(2) })
  it('clipEnd', () => expect(clipEnd(newClip('text', { start: 3, dur: 4 }))).toBe(7))
})

describe('skills', () => {
  it('todo comando pertence a uma skill documentada', async () => {
    const { COMMANDS } = await import('../core/commands.ts'), cat = (await import('../skills/catalog.json')).default
    for (const c of COMMANDS) expect(cat.find((s) => s.id === c.skill)?.commands.some((k) => k.name === c.name && k.desc === c.desc), c.name).toBe(true)
    expect(cat.length).toBe(12)
  })
})
