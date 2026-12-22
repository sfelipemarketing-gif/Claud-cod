/** Render real de ponta a ponta: servidor + navegador headless + FFmpeg. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeIndex, fixtures, frames } from './fixtures.ts'
import { newClip, newProject, defText, defShape, defGrade, defMask, type Project } from '../core/model.ts'
import * as O from '../core/ops.ts'
import { EFFECTS, LOOKS, TRANSITIONS, lookGrade, newEffect } from '../core/effects.ts'
import { ANIM_PRESETS } from '../core/anim.ts'
import { defRender, type RenderSettings } from '../core/render.ts'

const data = mkdtempSync(join(tmpdir(), 'felps-')); process.env.FELPS_DIR = data
let port = 0, close: () => Promise<void>, M: typeof import('../server/media.ts'), R: typeof import('../server/render.ts'), J: typeof import('../server/jobs.ts'), fx: ReturnType<typeof fixtures>
const imp = async (f: string) => { const t = join(data, 'tmp', Math.random().toString(36).slice(2) + f.slice(f.lastIndexOf('.'))); copyFileSync(f, t); const m = await M.ingest(t, f.split('/').pop()!); await M.settled(m.id); return M.publicRef(M.meta(m.id)) }
async function render(p: Project, s: Partial<RenderSettings> = {}) {
  const j = R.startRender(p, { ...defRender(p, p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0)), name: 't' + Math.random(), ...s }, port)
  for (;;) { const x = J.getJob(j.id)!; if (x.status === 'pronto') return x.result as { path: string; duration: number; video?: string; audio?: string }; if (x.status === 'erro' || x.status === 'cancelado') throw new Error(x.error); await new Promise((r) => setTimeout(r, 30)) }
}
beforeAll(async () => {
  await (await import('vite')).build({ logLevel: 'error' }) // testa o código atual, nunca uma compilação antiga
  fx = fixtures(join(tmpdir(), 'felps-fixtures'))
  M = await import('../server/media.ts'); R = await import('../server/render.ts'); J = await import('../server/jobs.ts')
  const s = await (await import('../server/app.ts')).startServer({ port: 0 }); port = s.port; close = s.close
}, 90000)
afterAll(async () => { await close?.(); rmSync(data, { recursive: true, force: true }) })
const W = 480, H = 270, small = () => newProject('t', { width: W, height: H, fps: 30 })
const lum = (f: Uint8Array, x: number, y: number) => f[(y * W + x) * 4]

describe('render', () => {
  it('é exato por quadro: corte, velocidade e entrada', async () => {
    const m = await imp(fx.codigo), p = small(); p.media.push(m)
    const t = p.tracks.find((q) => q.name === 'Vídeo 1')!.id, a = O.placeMedia(p, m.id, 0, t)!
    O.splitAt(p, a.id, 17)
    O.trim(p, a.id, 'l', 5); a.start = 0 // quadros 5..16 em 0..11
    const b = p.clips.find((c) => c.id !== a.id)!; b.start = 12; b.in = 100 / 30; O.trim(p, b.id, 'r', 10 - b.dur)
    const c = O.placeMedia(p, m.id, 22, t, { in: 60 / 30, speed: 2, dur: 8 })!; expect(c.start).toBe(22)
    const r = await render(p), f = frames(r.path, W, H), got = f.map((x) => decodeIndex(x, W, H))
    expect(got).toEqual([...Array.from({ length: 12 }, (_, i) => 5 + i), ...Array.from({ length: 10 }, (_, i) => 100 + i), ...Array.from({ length: 8 }, (_, i) => 60 + i * 2)])
  })
  it('preserva cor (degradê) dentro de ±4 níveis', async () => {
    const m = await imp(fx.codigo), p = small(); p.media.push(m); O.placeMedia(p, m.id, 0, undefined, { dur: 2 })
    const f = frames((await render(p, { quality: 'maxima' })).path, W, H)[0]
    for (const x of [40, 160, 240, 400]) expect(Math.abs(lum(f, x, 200) - (x / W) * 255)).toBeLessThan(4)
  })
  it('todos os efeitos, looks, transições e animações compilam e alteram a imagem', async () => {
    const m = await imp(fx.foto), p = small(); p.media.push(m)
    let at = 0
    const put = (o: Parameters<typeof O.placeMedia>[4]) => { const c = O.placeMedia(p, m.id, at, undefined, { dur: 2, fit: 'cover', ...o })!; at += 2; return c }
    put({})
    for (const e of EFFECTS) put({ fx: [newEffect(e.id, e.id === 'chroma' ? { sim: 0.5 } : e.id === 'mono' || e.id === 'coloradjust' ? { sat: -0.8, bright: 0.2 } : {})] })
    for (const l of LOOKS) put({ grade: lookGrade(l.id) })
    const nT = at
    TRANSITIONS.forEach((t, i) => put({ dur: 2, transIn: { type: t.id, dur: 2, intensity: 1, dir: 'left' }, grade: { ...defGrade(), exposure: i % 2 ? 0 : -1.5 } }))
    for (const a of ANIM_PRESETS) { const c = newClip('text', { start: at, dur: 2, text: { ...defText('Olá'), size: 80 }, animIn: { preset: a.id, dur: 4, intensity: 1, dir: 'up', unit: a.unit ?? 'all', stagger: 0.5, ease: a.ease ?? 'saida' } }); O.placeClip(p, c); at += 2 }
    const f = frames((await render(p)).path, W, H), diff = (a: Uint8Array, b: Uint8Array) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return d / (a.length / 4) }
    expect(f.length).toBe(at)
    const same: string[] = [], names = [...EFFECTS.map((e) => e.id), ...LOOKS.map((l) => l.id)]
    names.forEach((n, i) => { if (diff(f[0], f[(i + 1) * 2]) < 0.8) same.push(n) })
    // o primeiro quadro de cada clipe (quando texturas e shaders são criados) precisa ser igual ao segundo
    const jump = names.map((n, i) => [n, Math.round(diff(f[(i + 1) * 2], f[(i + 1) * 2 + 1]))] as const).filter(([n, d]) => d > 24 && !['shake', 'glitch', 'noise', 'grain'].includes(n))
    expect(jump).toEqual([])
    TRANSITIONS.forEach((t, i) => { if (diff(f[nT + i * 2], f[nT + i * 2 + 1]) < 0.05) same.push('t:' + t.id) })
    // sombra só aparece ao redor de camadas transparentes; glow/chroma dependem do conteúdo
    expect(same.filter((s) => !['dropshadow', 'chroma'].includes(s))).toEqual([])
  })
  it('máscara, camada de ajuste, câmera, mesclagem, motion blur e formas', async () => {
    const m = await imp(fx.foto), p = small(); p.media.push(m)
    const a = O.placeMedia(p, m.id, 0, undefined, { dur: 4, fit: 'cover', masks: [{ ...defMask('rect'), x: 0.5, y: 0.5, w: 0.3, h: 0.3, feather: 0 }] })!
    const s = newClip('shape', { start: 0, dur: 4, shape: { ...defShape('rect'), w: 60, h: 60, fill: '#ffffff' }, motionBlur: 1, blend: 'screen' }); s.t.x = -180; s.t.y = -90; O.placeClip(p, s)
    O.placeClip(p, newClip('adjustment', { start: 2, dur: 2, fx: [newEffect('coloradjust', { bright: -1 })] }))
    const f = frames((await render(p)).path, W, H)
    expect(a.masks.length).toBe(1)
    expect(lum(f[0], 10, 260)).toBeLessThan(6); expect(lum(f[0], 240, 135)).toBeGreaterThan(40) // fora/dentro da máscara
    expect(lum(f[0], 60, 45)).toBeGreaterThan(240) // forma na posição certa
    expect(lum(f[3], 60, 45)).toBeLessThan(150) // ajuste escureceu
    const q = structuredClone(p); const cam = newClip('camera', { start: 0, dur: 4 }); cam.t.x = -180; cam.t.y = -90; O.placeClip(q, cam)
    expect(lum(frames((await render(q)).path, W, H)[0], 240, 135)).toBeGreaterThan(200) // câmera centraliza a forma
  })
  it('áudio: sincronia, ganho e fade corretos; loudness normalizada', async () => {
    const m = await imp(fx.batida), p = small(); p.media.push(m); p.master.limiter = false
    const c = O.placeMedia(p, m.id, 30, undefined, { dur: 90 })!; c.audio.gain = -6; c.audio.fadeOut = 30
    const r = await render(p, { format: 'wav' }), { readFileSync } = await import('node:fs'), { spawnSync } = await import('node:child_process')
    const pcm = (f: string, ...a: string[]) => { const o = spawnSync('ffmpeg', ['-v', 'error', '-i', f, ...a, '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1'], { maxBuffer: 1e9 }).stdout; return new Float32Array(o.buffer.slice(o.byteOffset, o.byteOffset + o.length)) }
    const o = pcm(r.path), src = pcm(fx.batida); void readFileSync
    expect(o.length).toBe(4 * 48000)
    expect(Math.max(...o.slice(0, 47990).map(Math.abs))).toBeLessThan(1e-3) // silêncio antes do clipe
    let e = 0, n = 0; for (let i = 0; i < 48000; i++) { e += (o[48000 + i] - src[i] * 0.501) ** 2; n += (src[i] * 0.501) ** 2 }
    expect(e / n).toBeLessThan(1e-3) // idêntico à fonte com −6 dB: sincronia de amostra
    expect(Math.abs(o[o.length - 5])).toBeLessThan(0.01)
    const l = await render(p, { format: 'wav', loudness: -14 }), t = spawnSync('ffmpeg', ['-i', l.path, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr, I = +t.match(/I:\s+(-?[\d.]+) LUFS/g)!.pop()!.match(/-?[\d.]+/)![0]
    expect(Math.abs(I + 14)).toBeLessThan(1.5)
  })
  it.each([['mp4', 'h265', 'hevc'], ['mov', 'prores', 'prores'], ['mov', 'prores4444', 'prores'], ['webm', 'vp9', 'vp9'], ['gif', 'h264', 'gif']] as const)('exporta %s/%s', async (format, vcodec, want) => {
    const v = await imp(fx.cenas), p = small(); p.media.push(v); O.placeMedia(p, v.id, 0, undefined, { dur: 12 })
    const r = await render(p, { format, vcodec, acodec: format === 'mov' ? 'pcm' : 'aac', alpha: vcodec === 'prores4444' })
    expect(r.video).toContain(want); if (format !== 'gif') expect(r.audio).toBeTruthy()
  })
  it('proporções e resoluções', async () => {
    const m = await imp(fx.foto)
    for (const [w, h, fps] of [[270, 480, 24], [320, 320, 25], [400, 500, 60], [630, 270, 50]]) { const p = newProject('x', { width: w, height: h, fps }); p.media.push(m); O.placeMedia(p, m.id, 0, undefined, { dur: 6 }); const r = await render(p, { width: w * 2, height: h * 2 }); expect(r.video).toContain(`${w * 2}×${h * 2} ${fps} fps`) }
  })
})
