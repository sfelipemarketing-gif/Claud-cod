/**
 * Biblioteca sonora original do Estúdio Felps: todos os sons são sintetizados por este código (sem samples de terceiros)
 * e dedicados ao domínio público (CC0 1.0). Isso elimina qualquer dúvida de licença em uso comercial.
 */
const SR = 48000
type St = [Float32Array, Float32Array]
export interface SoundDef { id: string; name: string; cat: string; kw: string; kind: 'sfx' | 'trilha'; dur: number; bpm?: number; make: (r: () => number) => St }

const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const buf = (d: number): St => [new Float32Array(Math.round(d * SR)), new Float32Array(Math.round(d * SR))]
type F = (t: number, i: number) => number
/** filtro de variável de estado, com corte modulável */
function svf(f: F, q: number, mode: 'lp' | 'bp' | 'hp') {
  let l = 0, b = 0
  return (x: number, t: number, i: number) => { const g = Math.min(0.9, 2 * Math.sin(Math.PI * Math.min(0.16, f(t, i) / SR))); let h = 0; for (let k = 0; k < 2; k++) { l += g * b * 0.5; h = x - l - q * b; b += g * h * 0.5 } return mode === 'lp' ? l : mode === 'bp' ? b : h }
}
const env = (a: number, d: number, c = 3): F => (t) => (t < a ? t / a : Math.exp((-c * (t - a)) / d))
const swell = (d: number, peak: number, p = 2): F => (t) => (t < peak ? (t / peak) ** p : Math.max(0, 1 - (t - peak) / (d - peak)) ** 1.5)
/** adiciona ruído filtrado com panorâmica móvel */
function noise(o: St, r: () => number, f: F, q: number, mode: 'lp' | 'bp' | 'hp', a: F, pan: F = () => 0, at = 0) {
  const s1 = svf(f, q, mode), s2 = svf(f, q, mode), n0 = Math.round(at * SR)
  for (let i = n0; i < o[0].length; i++) { const t = (i - n0) / SR, e = a(t, i), p = pan(t, i); o[0][i] += s1(r() * 2 - 1, t, i) * e * (1 - Math.max(0, p)); o[1][i] += s2(r() * 2 - 1, t, i) * e * (1 + Math.min(0, p)) }
}
function tone(o: St, f: F, a: F, at = 0, h: number[] = [1], pan = 0, len = 1e9) {
  let ph = 0
  const n0 = Math.round(at * SR), n1 = Math.min(o[0].length, n0 + Math.round(len * SR))
  for (let i = Math.max(0, n0); i < n1; i++) { const t = (i - n0) / SR; ph += (2 * Math.PI * f(t, i)) / SR; let v = 0; for (let k = 0; k < h.length; k++) if (h[k]) v += h[k] * Math.sin(ph * (k + 1)); v *= a(t, i); o[0][i] += v * (1 - Math.max(0, pan)); o[1][i] += v * (1 + Math.min(0, pan)) }
}
function verb(o: St, mix: number, size = 1) {
  const D = [[1557, 1617, 1491, 1422], [1580, 1640, 1514, 1445]], fb = 0.72 + 0.16 * Math.min(1, size)
  for (let c = 0; c < 2; c++) {
    const x = o[c], w = new Float32Array(x.length)
    for (const d0 of D[c]) { const d = Math.round(d0 * (0.8 + size)), b = new Float32Array(d); let l = 0; for (let i = 0, k = 0; i < x.length; i++) { const y = b[k]; l = y * 0.7 + l * 0.3; b[k] = x[i] + l * fb; w[i] += y * 0.25; if (++k === d) k = 0 } }
    for (const d of [225, 556]) { const b = new Float32Array(d); for (let i = 0, k = 0; i < w.length; i++) { const y = b[k], v = w[i]; w[i] = y - v * 0.5; b[k] = v + y * 0.5; if (++k === d) k = 0 } }
    for (let i = 0; i < x.length; i++) x[i] = x[i] * (1 - mix * 0.5) + w[i] * mix
  }
  return o
}
function fin(o: St, peak = 0.89, drive = 0): St {
  let m = 1e-6
  for (const c of o) for (let i = 0; i < c.length; i++) { if (drive) c[i] = Math.tanh(c[i] * drive); m = Math.max(m, Math.abs(c[i])) }
  const n = o[0].length, fo = Math.min(n, 900)
  for (const c of o) for (let i = 0; i < n; i++) c[i] *= (peak / m) * (i > n - fo ? (n - i) / fo : 1) * (i < 48 ? i / 48 : 1)
  return o
}
const k = (v: number): F => () => v
const S = (id: string, name: string, cat: string, kw: string, dur: number, fn: (o: St, r: () => number) => void, peak?: number, drive?: number): SoundDef => ({ id, name, cat, kw, kind: 'sfx', dur, make: (r) => { const o = buf(dur); fn(o, r); return fin(o, peak, drive) } })

const boom = (o: St, f0: number, f1: number, len: number, at = 0, g = 1) => tone(o, (t) => f1 + (f0 - f1) * Math.exp(-t * 14), (t) => env(0.002, len)(t, 0) * g, at, [1, 0.35, 0.12], 0, len * 3.5)
const whoosh = (o: St, r: () => number, d: number, pk: number, lo: number, hi: number, dir = 1, g = 1) => noise(o, r, (t) => lo + (hi - lo) * Math.exp(-(((t - pk) / (d * 0.22)) ** 2)), 0.6, 'bp', (t) => swell(d, pk)(t, 0) * g, (t) => dir * Math.max(-1, Math.min(1, ((t - pk) / d) * 2.4)))
const drops = (o: St, r: () => number, n: number, f: [number, number], len: number, g: number, h = [1]) => { const D = o[0].length / SR; for (let i = 0; i < n; i++) { const q = f[0] + r() * (f[1] - f[0]), a = 0.3 + r() * 0.7; tone(o, k(q), (t) => env(0.001, len)(t, 0) * g * a, r() * D * 0.95, h, r() * 2 - 1, len * 3) } }

const SFX: SoundDef[] = [
  S('whoosh-rapido', 'Whoosh rápido', 'Whoosh', 'rapido passagem corte ar', 0.6, (o, r) => whoosh(o, r, 0.6, 0.26, 300, 4200)),
  S('whoosh-longo', 'Whoosh longo', 'Whoosh', 'longo suave passagem cinematografico', 1.6, (o, r) => { whoosh(o, r, 1.6, 0.85, 160, 2200); verb(o, 0.3, 1) }),
  S('whoosh-grave', 'Whoosh grave', 'Whoosh', 'grave pesado profundo', 1.1, (o, r) => { whoosh(o, r, 1.1, 0.5, 60, 700); whoosh(o, r, 1.1, 0.5, 400, 1800, -1, 0.3) }),
  S('whoosh-duplo', 'Whoosh duplo', 'Whoosh', 'duplo vai e volta', 1, (o, r) => { whoosh(o, r, 0.5, 0.2, 300, 3600); const b = buf(0.5); whoosh(b, r, 0.5, 0.2, 300, 4800, -1); for (let c = 0; c < 2; c++) for (let i = 0; i < b[c].length; i++) if (i + 20000 < o[c].length) o[c][i + 20000] += b[c][i] }),
  S('impacto-profundo', 'Impacto cinematográfico profundo', 'Impact', 'impacto cinematografico profundo grave epico', 3.5, (o, r) => { boom(o, 130, 34, 1.6); noise(o, r, (t) => 200 + 3000 * Math.exp(-t * 18), 0.9, 'lp', env(0.001, 0.4), k(0)); verb(o, 0.5, 1) }, 0.95, 1.8),
  S('impacto-seco', 'Impacto seco', 'Impact', 'impacto seco curto batida soco', 0.5, (o, r) => { boom(o, 180, 55, 0.2); noise(o, r, k(2600), 0.8, 'lp', env(0.001, 0.05)) }, 0.95, 2),
  S('impacto-metal', 'Impacto metálico', 'Impact', 'metal metalico batida industrial', 2.4, (o, r) => { for (const [f, g] of [[212, 1], [387, 0.8], [561, 0.7], [913, 0.5], [1487, 0.35], [2310, 0.2]]) tone(o, k(f * (1 + r() * 0.01)), (t) => env(0.001, 0.9)(t, 0) * g, 0, [1], r() - 0.5); boom(o, 140, 48, 0.5); verb(o, 0.35, 0.8) }, 0.92, 1.4),
  // sons discretos para sound design: orgânicos, curtos e sem brilho exagerado
  S('sd-ar', 'Passagem de ar', 'Sound design', 'ar suave passagem discreta', 0.9, (o, r) => { whoosh(o, r, 0.9, 0.42, 180, 1100, 1, 0.8); verb(o, 0.25, 0.5) }, 0.6),
  S('sd-ar-grave', 'Deslocamento grave', 'Sound design', 'ar grave movimento discreto', 1.1, (o, r) => { whoosh(o, r, 1.1, 0.5, 70, 420, -1); tone(o, k(52), (t) => swell(1.1, 0.5)(t, 0) * 0.35); verb(o, 0.2, 0.7) }, 0.65),
  S('sd-toque', 'Toque macio', 'Sound design', 'toque feltro texto suave', 0.4, (o, r) => { tone(o, (t) => 150 + 60 * Math.exp(-t * 60), env(0.003, 0.07), 0, [1, 0.25]); noise(o, r, k(900), 1, 'lp', env(0.002, 0.018)); verb(o, 0.2, 0.2) }, 0.6),
  S('sd-toque-grave', 'Batida abafada', 'Sound design', 'corte abafado grave suave', 0.5, (o, r) => { tone(o, (t) => 62 + 50 * Math.exp(-t * 40), env(0.004, 0.12), 0, [1, 0.2]); noise(o, r, k(420), 1, 'lp', env(0.003, 0.04)); verb(o, 0.15, 0.3) }, 0.7),
  S('sd-madeira', 'Toque de madeira', 'Sound design', 'madeira toque texto organico', 0.4, (o, r) => { for (const [f, g, d] of [[318, 1, 0.045], [742, 0.45, 0.028], [1290, 0.2, 0.015]]) tone(o, k(f), (t) => env(0.001, d)(t, 0) * g); noise(o, r, k(1500), 0.8, 'lp', env(0.001, 0.008)); verb(o, 0.22, 0.2) }, 0.55),
  S('sd-assinatura', 'Assinatura de marca', 'Sound design', 'logo marca final ressonancia piano', 3.2, (o, r) => { boom(o, 90, 41, 0.9, 0, 0.8); for (const [f, g] of [[146.8, 1], [220, 0.6], [293.7, 0.4], [440.6, 0.18]]) tone(o, k(f * (1 + (r() - 0.5) * 0.002)), (t) => env(0.006, 1.6)(t, 0) * g * 0.45, 0, [1, 0.3, 0.1, 0.04], r() * 0.6 - 0.3); noise(o, r, k(700), 1, 'lp', (t) => env(0.002, 0.06)(t, 0) * 0.5); verb(o, 0.5, 0.9) }, 0.8),
  S('sd-folego', 'Fôlego reverso', 'Sound design', 'virada subida reversa emocional', 2, (o, r) => { const e: F = (t) => (t < 1.8 ? (t / 1.8) ** 3 : Math.max(0, 1 - (t - 1.8) / 0.2) ** 2); noise(o, r, (t) => 250 + 900 * (t / 2) ** 2, 0.7, 'bp', (t) => e(t, 0) * 0.6); for (const f of [110, 164.8, 220]) tone(o, k(f), (t) => e(t, 0) * 0.35, 0, [1, 0.35, 0.12], r() * 0.8 - 0.4) }, 0.7),
  S('sd-vazio', 'Queda para o vazio', 'Sound design', 'virada queda grave tensao silencio', 2.6, (o, r) => { tone(o, (t) => 34 + 38 * Math.exp(-t * 2.5), env(0.012, 1.3), 0, [1, 0.3, 0.08]); noise(o, r, (t) => 90 + 500 * Math.exp(-t * 6), 1, 'lp', (t) => env(0.01, 0.4)(t, 0) * 0.5); verb(o, 0.4, 1) }, 0.8),
  S('riser-tensao', 'Riser de tensão', 'Risers', 'riser subida tensao crescente suspense', 4, (o, r) => { noise(o, r, (t) => 200 * 2 ** (t * 1.35), 0.35, 'bp', (t) => (t / 4) ** 2.2); for (const d of [1, 1.006, 1.5]) tone(o, (t) => 110 * d * 2 ** (t / 2), (t) => (t / 4) ** 2 * 0.35, 0, [1, 0.5, 0.3, 0.2]) }),
  S('riser-curto', 'Riser curto', 'Risers', 'riser subida curta rapida', 1.5, (o, r) => { noise(o, r, (t) => 400 * 2 ** (t * 3), 0.4, 'bp', (t) => (t / 1.5) ** 2); tone(o, (t) => 220 * 2 ** (t * 1.4), (t) => (t / 1.5) ** 2 * 0.4, 0, [1, 0.4, 0.2]) }),
  S('riser-shepard', 'Riser infinito', 'Risers', 'riser shepard infinito subida', 6, (o) => { for (let q = 0; q < 6; q++) tone(o, (t) => 55 * 2 ** ((q + t / 2) % 6), (t) => Math.sin((Math.PI * ((q + t / 2) % 6)) / 6) ** 2 * 0.3 * Math.min(1, t) * (0.4 + t / 8)) }),
  S('drop-sub', 'Sub drop', 'Drops', 'drop queda sub grave', 2.2, (o) => tone(o, (t) => 28 + 110 * Math.exp(-t * 2.2), env(0.004, 1.6), 0, [1, 0.25]), 0.95, 1.5),
  S('drop-tonal', 'Queda tonal', 'Drops', 'drop queda descida pitch', 1.4, (o) => { tone(o, (t) => 880 * 2 ** (-t * 3), env(0.01, 1.1, 2), 0, [1, 0.5, 0.33, 0.2]); verb(o, 0.3, 0.8) }),
  S('transicao-swish', 'Transição swish', 'Transitions', 'transicao swish corte passagem', 0.45, (o, r) => whoosh(o, r, 0.45, 0.2, 900, 7000)),
  S('transicao-reversa', 'Transição reversa', 'Transitions', 'transicao reversa sugada reverso', 1.4, (o, r) => { noise(o, r, (t) => 600 + 4500 * (t / 1.4) ** 3, 0.5, 'bp', (t) => (t / 1.4) ** 3); tone(o, k(196), (t) => (t / 1.4) ** 3 * 0.5, 0, [1, 0.6, 0.4, 0.3]) }),
  S('transicao-glitch', 'Transição glitch', 'Transitions', 'transicao glitch digital falha', 0.6, (o, r) => { for (let i = 0; i < 14; i++) { const f = 200 + r() * 5000; tone(o, k(f), (t) => (t < 0.02 + r() * 0.0001 ? 0.7 : 0), r() * 0.5, [1, 0, 0.33, 0, 0.2], r() * 2 - 1, 0.03) } noise(o, r, k(6000), 0.7, 'hp', (t) => ((t * 23) % 1 < 0.3 ? 0.5 : 0)) }),
  S('hit-epico', 'Hit cinematográfico', 'Cinematic hits', 'hit cinematografico epico trailer orquestra', 4, (o, r) => { boom(o, 110, 38, 1.4); for (const f of [73.4, 110, 146.8, 220, 293.7]) tone(o, k(f), (t) => env(0.01, 1.8)(t, 0) * 0.35, 0, [1, 0.6, 0.45, 0.35, 0.25, 0.15], r() - 0.5); noise(o, r, (t) => 5000 * Math.exp(-t * 6) + 200, 0.8, 'lp', env(0.001, 0.5)); verb(o, 0.55, 1) }, 0.95, 1.6),
  S('hit-braam', 'Braam', 'Cinematic hits', 'braam metal grave trailer inception', 3.6, (o) => { for (const d of [1, 1.004, 0.996, 0.5]) tone(o, (t) => 58.3 * d * (1 + 0.02 * Math.exp(-t * 5)), (t) => Math.min(1, t * 14) * Math.exp(-t * 0.9) * 0.4, 0, [1, 0.8, 0.7, 0.6, 0.5, 0.35, 0.3, 0.2, 0.12], (d - 1) * 100); verb(o, 0.4, 1) }, 0.95, 2.4),
  S('ambiente-sala', 'Tom de sala', 'Ambient', 'ambiente sala roomtone fundo', 12, (o, r) => { noise(o, r, k(240), 1, 'lp', k(1)); tone(o, k(60), k(0.03)) }, 0.12),
  S('ambiente-cidade', 'Cidade distante', 'Ambient', 'cidade urbano transito rua ambiente', 14, (o, r) => { noise(o, r, (t) => 260 + 120 * Math.sin(t * 0.7), 0.9, 'lp', (t) => 0.7 + 0.3 * Math.sin(t * 0.45)); for (let i = 0; i < 4; i++) { const a = r() * 11; noise(o, r, k(500 + r() * 400), 0.8, 'bp', (t) => 0.5 * Math.exp(-(((t - 1.3) / 0.7) ** 2)), (t) => (i % 2 ? 1 : -1) * (t - 1.3), a) } }, 0.3),
  S('natureza-chuva', 'Chuva', 'Nature', 'chuva agua tempestade', 14, (o, r) => { noise(o, r, k(5200), 0.9, 'hp', k(0.25)); noise(o, r, k(900), 0.9, 'lp', k(0.35)); drops(o, r, 500, [1500, 6000], 0.012, 0.25) }, 0.45),
  S('natureza-vento', 'Vento', 'Nature', 'vento ar brisa', 14, (o, r) => noise(o, r, (t) => 380 + 260 * Math.sin(t * 0.8) + 120 * Math.sin(t * 2.1), 0.28, 'bp', (t) => 0.6 + 0.4 * Math.sin(t * 0.6 + 1), (t) => 0.4 * Math.sin(t * 0.5)), 0.5),
  S('natureza-mar', 'Ondas do mar', 'Nature', 'mar onda praia oceano', 16, (o, r) => noise(o, r, (t) => 500 + 1800 * Math.max(0, Math.sin(t * 0.78)) ** 2, 0.9, 'lp', (t) => 0.25 + 0.75 * Math.max(0, Math.sin(t * 0.78)) ** 1.6), 0.5),
  S('natureza-passaros', 'Pássaros', 'Nature', 'passaro passaros manha floresta', 10, (o, r) => { noise(o, r, k(1200), 1, 'lp', k(0.02)); for (let i = 0; i < 16; i++) { const f = 2500 + r() * 2500, a = r() * 9, n = 2 + Math.floor(r() * 4), p = r() * 2 - 1; for (let j = 0; j < n; j++) tone(o, (t) => f * (1 + 0.25 * Math.sin(t * 70 + j)), (t) => Math.sin(Math.min(1, t / 0.08) * Math.PI) * 0.3, a + j * 0.12, [1], p, 0.08) } verb(o, 0.35, 0.9) }, 0.4),
  S('industrial-maquina', 'Máquina industrial', 'Industrial', 'maquina fabrica industrial motor', 8, (o, r) => { noise(o, r, k(420), 0.5, 'bp', (t) => 0.35 + 0.65 * Math.exp(-((t * 3) % 1) * 9)); tone(o, k(55), k(0.35), 0, [1, 0.7, 0.4, 0.3]); for (let i = 0; i < 24; i++) tone(o, k(740), (t) => env(0.001, 0.06)(t, 0) * 0.35, i / 3 + 0.16, [1, 0.6], 0.3, 0.2) }, 0.7, 1.5),
  S('industrial-prensa', 'Prensa hidráulica', 'Industrial', 'prensa hidraulica fabrica pesado', 2.2, (o, r) => { noise(o, r, k(3500), 0.6, 'bp', (t) => (t < 0.7 ? 0.3 * (t / 0.7) : 0)); boom(o, 160, 45, 0.5, 0.72, 1.2); for (const f of [310, 512, 870]) tone(o, k(f), (t) => env(0.001, 0.4)(t, 0) * 0.3, 0.72); noise(o, r, k(5000), 0.8, 'hp', (t) => 0.3 * Math.exp(-t * 5), k(0), 1.1) }, 0.92, 1.3),
  S('tech-scan', 'Varredura tecnológica', 'Technology', 'tecnologia scanner varredura futurista', 1.6, (o) => { tone(o, (t) => 600 + 1800 * Math.abs(Math.sin(t * 4)), (t) => swell(1.6, 0.6, 1)(t, 0) * (0.6 + 0.4 * Math.sin(t * 180)), 0, [1, 0.3]); verb(o, 0.3, 0.6) }, 0.7),
  S('tech-dados', 'Processamento de dados', 'Technology', 'dados computador processamento digital bips', 2, (o, r) => { for (let i = 0; i < 26; i++) tone(o, k([880, 1174, 1318, 1760, 2349][Math.floor(r() * 5)]), (t) => env(0.001, 0.03)(t, 0) * 0.5, i * 0.075, [1, 0, 0.3], r() * 1.4 - 0.7, 0.1) }, 0.6),
  S('tech-ligar', 'Ligar sistema', 'Technology', 'ligar power on inicializar', 1.8, (o) => { tone(o, (t) => 90 + 350 * (1 - Math.exp(-t * 3)), swell(1.8, 0.8, 1.5), 0, [1, 0.5, 0.3, 0.2]); for (const [f, a] of [[659, 0.8], [988, 0.95]]) tone(o, k(f), (t) => env(0.005, 0.5)(t, 0) * 0.5, a, [1, 0.2]); verb(o, 0.3, 0.7) }, 0.75),
  S('ui-clique', 'Clique', 'UI sounds', 'clique botao interface click', 0.09, (o, r) => { tone(o, k(1900), env(0.0005, 0.012)); noise(o, r, k(5000), 0.8, 'bp', env(0.0005, 0.006)) }, 0.6),
  S('ui-pop', 'Pop', 'UI sounds', 'pop aparecer elemento bolha', 0.16, (o) => tone(o, (t) => 420 + 700 * Math.min(1, t * 22), env(0.002, 0.05)), 0.7),
  S('ui-notificacao', 'Notificação', 'UI sounds', 'notificacao alerta sino mensagem', 1, (o) => { tone(o, k(1046.5), (t) => env(0.002, 0.35)(t, 0) * 0.7, 0, [1, 0.2, 0.1]); tone(o, k(1568), (t) => env(0.002, 0.45)(t, 0) * 0.7, 0.11, [1, 0.2, 0.1]); verb(o, 0.2, 0.5) }, 0.65),
  S('ui-sucesso', 'Sucesso', 'UI sounds', 'sucesso confirmacao certo ok', 1.2, (o) => { [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(o, k(f), (t) => env(0.002, 0.4)(t, 0) * 0.5, i * 0.075, [1, 0.3, 0.1])); verb(o, 0.25, 0.6) }, 0.65),
  S('ui-teclado', 'Digitação', 'UI sounds', 'teclado digitacao typewriter maquina de escrever teclas', 2.4, (o, r) => { for (let i = 0, a = 0.02; a < 2.3; i++) { const b = buf(0.06); noise(b, r, k(1800 + r() * 2500), 0.5, 'bp', env(0.0005, 0.014)); tone(b, k(180 + r() * 60), env(0.0005, 0.015)); const n = Math.round(a * SR); for (let c = 0; c < 2; c++) for (let j = 0; j < b[c].length && n + j < o[c].length; j++) o[c][n + j] += b[c][j] * (0.6 + r() * 0.4); a += 0.07 + r() * 0.08 } }, 0.6),
  S('explosao', 'Explosão', 'Explosions', 'explosao bomba estouro', 4.5, (o, r) => { boom(o, 120, 26, 1.8); noise(o, r, (t) => 120 + 7000 * Math.exp(-t * 5), 0.9, 'lp', env(0.002, 1.5, 2.5)); noise(o, r, k(2500), 0.9, 'hp', (t) => 0.25 * Math.exp(-t * 3) * (r() > 0.985 ? 4 : 0.4)); verb(o, 0.4, 1) }, 0.96, 3),
  S('explosao-distante', 'Explosão distante', 'Explosions', 'explosao distante trovao longe', 4.5, (o, r) => { noise(o, r, (t) => 80 + 260 * Math.exp(-t * 2), 0.9, 'lp', (t) => Math.min(1, t * 12) * Math.exp(-t * 0.9) * (1 + 0.4 * Math.sin(t * 9))); boom(o, 60, 28, 1.6); verb(o, 0.6, 1) }, 0.85),
  S('movimento-tecido', 'Movimento de roupa', 'Movement', 'roupa tecido movimento corpo', 0.8, (o, r) => { noise(o, r, k(2600), 0.8, 'bp', (t) => swell(0.35, 0.12)(Math.min(t, 0.35), 0)); noise(o, r, k(2000), 0.8, 'bp', (t) => 0.7 * swell(0.35, 0.15)(Math.min(t, 0.35), 0), k(0.2), 0.38) }, 0.5),
  S('movimento-giro', 'Giro no ar', 'Movement', 'giro rotacao arremesso ar', 1.1, (o, r) => noise(o, r, (t) => 500 + 1700 * Math.abs(Math.sin(t * 13)), 0.4, 'bp', (t) => swell(1.1, 0.5, 1)(t, 0) * Math.abs(Math.sin(t * 13)), (t) => Math.sin(t * 13))),
  S('mecanico-engrenagem', 'Engrenagens', 'Mechanical', 'engrenagem catraca mecanico relogio', 1.8, (o, r) => { for (let a = 0.02; a < 1.7; a += 0.09) { tone(o, k(2300 + r() * 500), (t) => env(0.0005, 0.02)(t, 0) * 0.6, a, [1, 0.6, 0.4], 0, 0.08); tone(o, k(340), (t) => env(0.0005, 0.03)(t, 0) * 0.5, a, [1], 0, 0.1) } }, 0.7),
  S('mecanico-obturador', 'Obturador de câmera', 'Mechanical', 'camera foto obturador fotografia clique', 0.35, (o, r) => { noise(o, r, k(3800), 0.5, 'bp', env(0.0005, 0.02)); noise(o, r, k(2500), 0.5, 'bp', (t) => 0.8 * env(0.0005, 0.03)(t, 0), k(0), 0.11); tone(o, k(210), env(0.001, 0.03)) }, 0.8),
  S('mecanico-tique', 'Relógio', 'Mechanical', 'relogio tique taque tempo contagem', 4, (o) => { for (let i = 0; i < 8; i++) tone(o, k(i % 2 ? 1900 : 2400), (t) => env(0.0005, 0.012)(t, 0), i * 0.5, [1, 0.5, 0.3], 0, 0.08) }, 0.55),
  S('atmosfera-escura', 'Atmosfera sombria', 'Atmospheric', 'atmosfera sombria drone suspense tensao', 16, (o, r) => { for (const [f, p] of [[55, 0], [55.3, 0.4], [82.4, -0.4], [110.2, 0.2]]) tone(o, k(f), (t) => 0.35 * Math.min(1, t / 3) * Math.min(1, (16 - t) / 3) * (0.8 + 0.2 * Math.sin(t * 0.5 + f)), 0, [1, 0.5, 0.35, 0.2, 0.1], p); noise(o, r, (t) => 300 + 200 * Math.sin(t * 0.4), 0.5, 'bp', (t) => 0.15 * Math.min(1, t / 3) * Math.min(1, (16 - t) / 3)); verb(o, 0.5, 1) }, 0.6),
  S('atmosfera-etérea'.normalize('NFD').replace(/[^\w-]/g, ''), 'Atmosfera etérea', 'Atmospheric', 'atmosfera eterea sonho espaco ceu', 16, (o) => { for (const [f, p] of [[261.6, -0.5], [329.6, 0.5], [392, -0.2], [493.9, 0.3], [130.8, 0]]) tone(o, (t) => f * (1 + 0.002 * Math.sin(t * 3 + f)), (t) => 0.25 * Math.min(1, t / 4) * Math.min(1, (16 - t) / 4) * (0.6 + 0.4 * Math.sin(t * 0.7 + f)), 0, [1, 0.25, 0.08], p); verb(o, 0.7, 1) }, 0.55),
  S('foley-passos', 'Passos', 'Foley', 'passos caminhar andar pes', 3.2, (o, r) => { for (let i = 0; i < 6; i++) { noise(o, r, k(700), 0.8, 'lp', (t) => env(0.002, 0.05)(t, 0), k(i % 2 ? 0.15 : -0.15), i * 0.52 + 0.02); tone(o, k(90), (t) => env(0.002, 0.05)(t, 0) * 0.8, i * 0.52 + 0.02, [1], 0, 0.2) } }, 0.7),
  S('foley-porta', 'Porta fechando', 'Foley', 'porta fechar batida', 1.2, (o, r) => { boom(o, 150, 70, 0.18, 0.05); noise(o, r, k(900), 0.7, 'lp', (t) => env(0.001, 0.09)(t, 0), k(0), 0.05); tone(o, k(1500), (t) => env(0.0005, 0.02)(t, 0) * 0.4, 0.16, [1, 0.6], 0, 0.1); verb(o, 0.25, 0.5) }, 0.85),
  S('foley-papel', 'Papel', 'Foley', 'papel folha virar pagina', 0.7, (o, r) => noise(o, r, (t) => 3000 + 2500 * Math.sin(t * 9), 0.8, 'hp', (t) => swell(0.7, 0.25, 1)(t, 0) * (0.3 + 0.7 * r()), (t) => t * 1.4 - 0.5), 0.55),
  S('foley-vidro', 'Vidro quebrando', 'Foley', 'vidro quebrar estilhaco', 1.8, (o, r) => { noise(o, r, k(4500), 0.6, 'hp', env(0.0005, 0.12)); for (let i = 0; i < 60; i++) { const a = 0.01 + r() ** 2 * 1.2; tone(o, k(2500 + r() * 7000), (t) => env(0.0005, 0.07)(t, 0) * 0.3 * (1.3 - a), a, [1, 0.4], r() * 2 - 1, 0.3) } verb(o, 0.2, 0.5) }, 0.85),
]

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)
interface Song { bpm: number; bars: number; chords: number[][]; layers: (o: St, r: () => number, b: number, bar: number, ch: number[], q: number) => void }
function song({ bpm, bars, chords, layers }: Song, rv = 0.3) {
  return (r: () => number): St => { const b = 60 / bpm, o = buf(bars * 4 * b); for (let i = 0; i < bars; i++) layers(o, r, b, i, chords[i % chords.length], i / bars); verb(o, rv, 0.9); return fin(o, 0.8, 1.1) }
}
const kick = (o: St, at: number, g = 1) => boom(o, 150, 45, 0.16, at, g)
/** ruído percussivo de duração limitada (não percorre a música inteira) */
const burst = (o: St, r: () => number, at: number, len: number, f: number, m: 'hp' | 'bp', g: number, d: number) => { const n = Math.round(at * SR), s = svf(k(f), 0.7, m); for (let i = 0; i < len * SR && n + i < o[0].length; i++) { const v = s(r() * 2 - 1, 0, i) * Math.exp((-3 * i) / SR / d) * g; o[0][n + i] += v; o[1][n + i] += v } }
const pad = (o: St, ch: number[], at: number, len: number, g: number, h = [1, 0.4, 0.2, 0.1]) => ch.forEach((m, i) => tone(o, (t) => hz(m) * (1 + 0.0015 * Math.sin(t * 4 + i)), (t) => g * Math.min(1, t / 0.5) * Math.min(1, Math.max(0, len + 0.35 - t) / 0.4), at, h, i % 2 ? 0.35 : -0.35, len + 0.35))
const pluck = (o: St, m: number, at: number, g: number, p = 0, d = 0.28) => tone(o, k(hz(m)), (t) => env(0.003, d)(t, 0) * g, at, [1, 0.45, 0.22, 0.1], p, d * 2)
const T = (id: string, name: string, kw: string, s: Song, rv?: number): SoundDef => ({ id, name, cat: 'Trilhas', kw, kind: 'trilha', dur: (s.bars * 240) / s.bpm, bpm: s.bpm, make: song(s, rv) })
const Am = [57, 60, 64], F_ = [53, 57, 60], C = [48, 55, 64], G = [55, 59, 62], Dm = [50, 57, 65], E_ = [52, 56, 59]
const MUSIC: SoundDef[] = [
  T('trilha-ascensao', 'Ascensão cinematográfica', 'crescente cinematografica epica dramatica suspense crescendo', { bpm: 90, bars: 24, chords: [Am, F_, C, G], layers: (o, r, b, i, ch, q) => {
    const t = i * 4 * b
    pad(o, [ch[0] - 12, ...ch], t, 4 * b, 0.12 + 0.2 * q, [1, 0.5 * q + 0.2, 0.35 * q, 0.25 * q, 0.15 * q])
    if (q >= 0.16) for (let e = 0; e < 8; e++) pluck(o, ch[e % 3] + 12, t + e * b / 2, 0.08 + 0.16 * q, e % 2 ? 0.4 : -0.4)
    if (q >= 0.33) tone(o, k(hz(ch[0] - 24)), (x) => 0.3 * q * Math.min(1, x * 8), t, [1, 0.6, 0.3], 0, 4 * b)
    if (q >= 0.5) { kick(o, t, 0.8 * q); kick(o, t + 2 * b, 0.6 * q); if (q > 0.66) for (let e = 0; e < 8; e++) burst(o, r, t + e * b / 2, 0.12, 300, 'bp', 0.35 * q, 0.1) }
  } }, 0.45),
  T('trilha-pulso', 'Pulso tecnológico', 'tecnologia moderna eletronica batida dinamica comercial rapida', { bpm: 120, bars: 32, chords: [Am, Am, F_, G], layers: (o, r, b, i, ch, q) => {
    const t = i * 4 * b
    for (let e = 0; e < 4; e++) { if (i > 1) kick(o, t + e * b, 0.8); if (i > 3) burst(o, r, t + (e + 0.5) * b, 0.08, 7000, 'hp', 0.22, 0.05); if (i > 3 && e % 2) burst(o, r, t + e * b, 0.2, 1700, 'bp', 0.55, 0.13) }
    for (let e = 0; e < 16; e++) pluck(o, ch[[0, 2, 1, 2][e % 4]] + (e % 8 > 5 ? 24 : 12), t + e * b / 4, 0.12, e % 2 ? 0.5 : -0.5, 0.14)
    for (let e = 0; e < 8; e++) tone(o, k(hz(ch[0] - 24)), (x) => env(0.004, 0.18)(x, 0) * 0.45, t + e * b / 2, [1, 0.5, 0.3, 0.15], 0, 0.24)
    if (q > 0.25) pad(o, ch, t, 4 * b, 0.07)
  } }, 0.18),
  T('trilha-urbana', 'Batida urbana', 'urbana hiphop lofi reels batida relaxada jovem', { bpm: 88, bars: 24, chords: [Dm, G, C, Am], layers: (o, r, b, i, ch) => {
    const t = i * 4 * b
    for (const e of [0, 1.75, 2.5]) kick(o, t + e * b, 0.9)
    for (const e of [1, 3]) burst(o, r, t + e * b, 0.25, 1500, 'bp', 0.6, 0.16)
    for (let e = 0; e < 8; e++) burst(o, r, t + (e / 2 + (e % 2 ? 0.06 : 0)) * b, 0.07, 8000, 'hp', e % 2 ? 0.12 : 0.2, 0.04)
    ch.concat(ch[1] + 10).forEach((m, j) => { pluck(o, m + 12, t, 0.13, j * 0.3 - 0.4, 0.9); pluck(o, m + 12, t + 2.5 * b, 0.09, j * 0.3 - 0.4, 0.6) })
    tone(o, k(hz(ch[0] - 12)), (x) => env(0.01, 0.6)(x, 0) * 0.4, t, [1, 0.3], 0, 1.2); tone(o, k(hz(ch[0] - 12)), (x) => env(0.01, 0.4)(x, 0) * 0.35, t + 2.5 * b, [1, 0.3], 0, 0.9)
  } }, 0.2),
  T('trilha-calma', 'Horizonte calmo', 'calma ambiente suave documental emocional piano tranquila', { bpm: 72, bars: 16, chords: [C, Am, F_, G], layers: (o, _r, b, i, ch) => {
    const t = i * 4 * b
    pad(o, ch, t, 4 * b, 0.1, [1, 0.2, 0.05])
    ;[0, 2, 1, 2, 0, 1].forEach((n, e) => pluck(o, ch[n] + (e > 3 ? 24 : 12), t + (e * 2 * b) / 3, 0.2, e % 2 ? 0.3 : -0.3, 0.9))
  } }, 0.5),
  T('trilha-positiva', 'Impulso positivo', 'positiva corporativa alegre inspiradora institucional motivacional', { bpm: 112, bars: 24, chords: [C, G, Am, F_], layers: (o, r, b, i, ch) => {
    const t = i * 4 * b
    for (let e = 0; e < 8; e++) ch.forEach((m, j) => pluck(o, m + 12, t + e * b / 2 + j * 0.008, e % 2 ? 0.06 : 0.1, j * 0.4 - 0.4, 0.2))
    if (i >= 4) { for (let e = 0; e < 4; e++) kick(o, t + e * b, 0.6); for (const e of [1, 3]) burst(o, r, t + e * b, 0.16, 2200, 'bp', 0.45, 0.1) }
    if (i >= 8) [4, 7, 9, 7].forEach((n, e) => pluck(o, 72 + n, t + e * b, 0.13, 0.2, 0.5))
    tone(o, k(hz(ch[0] - 12)), (x) => 0.25 * Math.min(1, x * 20), t, [1, 0.4], 0, 4 * b - 0.05)
  } }, 0.3),
  T('trilha-tensao', 'Contagem de tensão', 'tensao suspense misterio relogio dramatica', { bpm: 100, bars: 20, chords: [Am, Am, F_, E_], layers: (o, r, b, i, ch, q) => {
    const t = i * 4 * b
    for (let e = 0; e < 16; e++) burst(o, r, t + e * b / 4, 0.04, e % 4 ? 6000 : 3500, 'bp', e % 4 ? 0.14 : 0.35, 0.03)
    for (let e = 0; e < 8; e++) tone(o, k(hz(ch[0] - 12 + (e === 7 ? 1 : 0))), (x) => env(0.01, 0.15)(x, 0) * 0.35, t + e * b / 2, [1, 0.6, 0.5, 0.3, 0.2], 0, 0.3)
    pad(o, [ch[0] + 12, ch[1] + 12], t, 4 * b, 0.03 + 0.09 * q)
    if (i % 4 === 3) boom(o, 90, 32, 0.8, t + 3 * b, 0.9)
  } }, 0.35),
]
export const SOUNDS = [...SFX, ...MUSIC]
export const LICENSE = { source: 'Estúdio Felps — sintetizado por server/synth.ts', license: 'CC0 1.0 (domínio público)' }

export function renderSound(d: SoundDef): Buffer {
  let h = 7
  for (const c of d.id) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0
  const [l, r] = d.make(rng(h)), n = l.length, b = Buffer.alloc(44 + n * 4)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40)
  const q = (v: number) => Math.max(-32768, Math.min(32767, Math.round((Number.isFinite(v) ? v : 0) * 32767)))
  for (let i = 0; i < n; i++) { b.writeInt16LE(q(l[i]), 44 + i * 4); b.writeInt16LE(q(r[i]), 46 + i * 4) }
  return b
}
