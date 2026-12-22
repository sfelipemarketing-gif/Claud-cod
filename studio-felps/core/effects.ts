/** Catálogo de efeitos, transições e looks (metadados puros). O GLSL correspondente está em engine/shaders.ts. */
import { defGrade, uid, type EffectInst, type Grade } from './model.ts'

export interface Param { k: string; n: string; min: number; max: number; d: number; step?: number }
export interface EffectDef { id: string; name: string; cat: 'Cinematográficos' | 'Imagem' | 'Texturas' | 'Composição'; params: Param[]; color?: string; kw: string }
const P = (k: string, n: string, d: number, min = 0, max = 1, step = 0.01): Param => ({ k, n, min, max, d, step })
const SPEED = P('speed', 'Velocidade', 1, 0, 4)

export const EFFECTS: EffectDef[] = [
  { id: 'grain', name: 'Grão de filme', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.35), P('size', 'Tamanho', 1.5, 0.5, 6), P('chroma', 'Cor', 0.2)], kw: 'film grain grao granulado' },
  { id: 'bloom', name: 'Bloom', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.6, 0, 2), P('threshold', 'Limiar', 0.65), P('radius', 'Raio', 30, 1, 120, 1)], kw: 'bloom brilho luzes estouradas' },
  { id: 'glow', name: 'Glow', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.7, 0, 3), P('radius', 'Raio', 18, 1, 120, 1)], color: '#ffffff', kw: 'glow neon aura' },
  { id: 'flare', name: 'Lens flare', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.8, 0, 2), P('x', 'Posição X', 0.25), P('y', 'Posição Y', 0.25), P('streak', 'Anamórfico', 0.7)], color: '#ffc48a', kw: 'lens flare reflexo de lente' },
  { id: 'vignette', name: 'Vinheta', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.6), P('size', 'Tamanho', 0.55, 0.1, 1.2), P('soft', 'Suavidade', 0.5, 0.05, 1)], kw: 'vignette vinheta bordas escuras' },
  { id: 'chromatic', name: 'Aberração cromática', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.35)], kw: 'aberracao cromatica chromatic aberration' },
  { id: 'dirblur', name: 'Motion blur direcional', cat: 'Cinematográficos', params: [P('amount', 'Distância', 40, 0, 300, 1), P('angle', 'Ângulo', 0, -180, 180, 1)], kw: 'motion blur desfoque de movimento' },
  { id: 'dof', name: 'Profundidade de campo', cat: 'Cinematográficos', params: [P('radius', 'Desfoque', 16, 0, 60, 1), P('x', 'Foco X', 0.5), P('y', 'Foco Y', 0.5), P('size', 'Área em foco', 0.28), P('soft', 'Transição', 0.3, 0.02, 1)], kw: 'depth of field profundidade de campo fundo desfocado' },
  { id: 'leak', name: 'Light leaks', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.7, 0, 2), SPEED], color: '#ff7a3a', kw: 'light leak vazamento de luz' },
  { id: 'filmlook', name: 'Film look', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.8), P('halation', 'Halação', 0.4), P('weave', 'Tremor do rolo', 0.3)], kw: 'film look pelicula analogico' },
  { id: 'letterbox', name: 'Barras de cinema', cat: 'Cinematográficos', params: [P('ratio', 'Proporção', 2.39, 1, 3)], kw: 'letterbox barras cinema 2.39' },
  { id: 'shake', name: 'Câmera na mão', cat: 'Cinematográficos', params: [P('amount', 'Intensidade', 0.4), SPEED], kw: 'shake tremor camera na mao' },
  { id: 'blur', name: 'Desfoque gaussiano', cat: 'Imagem', params: [P('radius', 'Raio', 12, 0, 150, 1)], kw: 'blur desfoque borrado' },
  { id: 'zoomblur', name: 'Desfoque radial', cat: 'Imagem', params: [P('amount', 'Intensidade', 0.3), P('x', 'Centro X', 0.5), P('y', 'Centro Y', 0.5)], kw: 'zoom blur radial' },
  { id: 'sharpen', name: 'Nitidez', cat: 'Imagem', params: [P('amount', 'Intensidade', 0.6, 0, 3), P('radius', 'Raio', 1, 0.5, 4)], kw: 'sharpen nitidez nitido' },
  { id: 'noise', name: 'Ruído', cat: 'Imagem', params: [P('amount', 'Intensidade', 0.3)], kw: 'noise ruido' },
  { id: 'distort', name: 'Distorção (onda)', cat: 'Imagem', params: [P('amount', 'Amplitude', 0.25), P('freq', 'Frequência', 6, 1, 40, 0.5), SPEED], kw: 'distortion distorcao onda' },
  { id: 'bulge', name: 'Lente / olho de peixe', cat: 'Imagem', params: [P('amount', 'Intensidade', 0.4, -1, 1), P('x', 'Centro X', 0.5), P('y', 'Centro Y', 0.5)], kw: 'bulge fisheye olho de peixe lente' },
  { id: 'pixelate', name: 'Pixelização', cat: 'Imagem', params: [P('size', 'Tamanho', 16, 2, 120, 1)], kw: 'pixelate pixel mosaico censura' },
  { id: 'glitch', name: 'Glitch', cat: 'Imagem', params: [P('amount', 'Intensidade', 0.5), SPEED], kw: 'glitch digital falha' },
  { id: 'rgbsplit', name: 'RGB split', cat: 'Imagem', params: [P('amount', 'Distância', 10, 0, 100, 1), P('angle', 'Ângulo', 0, -180, 180, 1)], kw: 'rgb split separacao' },
  { id: 'displace', name: 'Displacement', cat: 'Imagem', params: [P('amount', 'Intensidade', 0.3), P('scale', 'Escala', 4, 0.5, 20), SPEED], kw: 'displacement deslocamento liquido' },
  { id: 'coloradjust', name: 'Ajuste de cor rápido', cat: 'Imagem', params: [P('bright', 'Brilho', 0, -1, 1), P('contrast', 'Contraste', 0, -1, 1), P('sat', 'Saturação', 0, -1, 1), P('hue', 'Matiz', 0, -180, 180, 1)], kw: 'color adjustment ajuste cor brilho' },
  { id: 'mono', name: 'Preto e branco', cat: 'Imagem', params: [P('amount', 'Intensidade', 1)], kw: 'preto e branco pb monocromatico' },
  { id: 'duotone', name: 'Duotone', cat: 'Imagem', params: [P('amount', 'Intensidade', 1), P('hueA', 'Matiz sombras', 250, 0, 360, 1), P('hueB', 'Matiz luzes', 30, 0, 360, 1)], kw: 'duotone duas cores' },
  { id: 'edges', name: 'Contornos', cat: 'Imagem', params: [P('amount', 'Intensidade', 1, 0, 3)], kw: 'contorno bordas edge desenho' },
  { id: 'halftone', name: 'Retícula', cat: 'Imagem', params: [P('size', 'Tamanho', 8, 3, 40, 1), P('amount', 'Intensidade', 1)], kw: 'halftone reticula quadrinhos' },
  { id: 'paper', name: 'Papel', cat: 'Texturas', params: [P('amount', 'Intensidade', 0.5), P('scale', 'Escala', 1, 0.3, 4)], kw: 'paper papel textura' },
  { id: 'dust', name: 'Poeira', cat: 'Texturas', params: [P('amount', 'Quantidade', 0.5), SPEED], kw: 'dust poeira particulas' },
  { id: 'scratches', name: 'Riscos', cat: 'Texturas', params: [P('amount', 'Quantidade', 0.5), SPEED], kw: 'scratches riscos arranhoes filme velho' },
  { id: 'smoke', name: 'Fumaça', cat: 'Texturas', params: [P('amount', 'Densidade', 0.6), P('scale', 'Escala', 2, 0.5, 8), SPEED], color: '#cfd6e0', kw: 'smoke fumaca nevoa neblina' },
  { id: 'rays', name: 'Raios de luz', cat: 'Texturas', params: [P('amount', 'Intensidade', 0.6, 0, 2), P('x', 'Origem X', 0.8), P('y', 'Origem Y', 0), SPEED], color: '#fff1cf', kw: 'light rays raios de luz' },
  { id: 'overlay', name: 'Ruído em camada', cat: 'Texturas', params: [P('amount', 'Intensidade', 0.4), P('scale', 'Escala', 3, 0.5, 20), SPEED], kw: 'noise overlay camada ruido' },
  { id: 'organic', name: 'Textura orgânica', cat: 'Texturas', params: [P('amount', 'Intensidade', 0.5), P('scale', 'Escala', 3, 0.5, 12), SPEED], color: '#7ac4a0', kw: 'organica organic celular' },
  { id: 'chroma', name: 'Chroma key', cat: 'Composição', params: [P('sim', 'Similaridade', 0.32), P('smooth', 'Suavização', 0.08, 0, 0.5), P('spill', 'Remover vazamento', 0.6)], color: '#00d646', kw: 'chroma key fundo verde green screen' },
  { id: 'dropshadow', name: 'Sombra projetada', cat: 'Composição', params: [P('amount', 'Opacidade', 0.6), P('radius', 'Desfoque', 24, 0, 120, 1), P('dx', 'Distância X', 0, -200, 200, 1), P('dy', 'Distância Y', 16, -200, 200, 1)], color: '#000000', kw: 'sombra shadow' },
]
export const effectDef = (id: string) => EFFECTS.find((e) => e.id === id)
export function newEffect(type: string, over: Record<string, number> = {}, mix = 1): EffectInst {
  const d = effectDef(type)
  if (!d) throw new Error(`Efeito desconhecido: ${type}`)
  return { id: uid('e'), type, on: true, mix, params: { ...Object.fromEntries(d.params.map((q) => [q.k, q.d])), ...over }, ...(d.color ? { color: d.color } : {}) }
}

export const TRANSITIONS: { id: string; name: string; dir?: boolean; dur: number; kw: string }[] = [
  { id: 'dissolve', name: 'Dissolver', dur: 0.8, kw: 'cross dissolve dissolver suave fusao crossfade' },
  { id: 'fadeblack', name: 'Fade para preto', dur: 1, kw: 'fade to black preto' },
  { id: 'fadewhite', name: 'Fade para branco', dur: 0.8, kw: 'fade to white branco' },
  { id: 'zoom', name: 'Zoom', dur: 0.5, kw: 'zoom' },
  { id: 'whip', name: 'Whip pan', dir: true, dur: 0.4, kw: 'whip pan chicote rapida' },
  { id: 'glitch', name: 'Glitch', dur: 0.4, kw: 'glitch' },
  { id: 'light', name: 'Luz', dur: 0.8, kw: 'light luz flash' },
  { id: 'blur', name: 'Desfoque', dur: 0.6, kw: 'blur desfoque' },
  { id: 'mask', name: 'Máscara (íris)', dur: 0.8, kw: 'mask mascara iris circulo' },
  { id: 'wipe', name: 'Wipe', dir: true, dur: 0.7, kw: 'wipe cortina' },
  { id: 'push', name: 'Push', dir: true, dur: 0.6, kw: 'push empurrar' },
  { id: 'slide', name: 'Slide', dir: true, dur: 0.6, kw: 'slide deslizar' },
  { id: 'spin', name: 'Spin', dur: 0.6, kw: 'spin giro girar' },
  { id: 'ink', name: 'Tinta orgânica', dur: 1.1, kw: 'tinta ink organica' },
]

type G = Partial<Omit<Grade, 'curves' | 'sel'>> & { curves?: Partial<Grade['curves']> }
const W = (x: number, y: number, l = 0) => ({ x, y, l })
export const LOOKS: { id: string; name: string; g: G; fx?: [string, Record<string, number>][] }[] = [
  { id: 'cinematic', name: 'Cinematográfico', g: { contrast: 0.18, highlights: -0.2, shadows: 0.06, saturation: -0.06, lift: W(-0.12, -0.1), gain: W(0.13, 0.07), vignette: 0.25 }, fx: [['grain', { amount: 0.16 }]] },
  { id: 'documentary', name: 'Documental', g: { contrast: 0.06, highlights: -0.15, shadows: 0.12, saturation: -0.16, temperature: 0.05, vibrance: 0.08 } },
  { id: 'commercial', name: 'Comercial', g: { exposure: 0.12, contrast: 0.14, whites: 0.12, vibrance: 0.35, saturation: 0.04, shadows: 0.1 } },
  { id: 'film', name: 'Película', g: { contrast: 0.08, saturation: -0.1, temperature: 0.1, tint: 0.03, curves: { m: [[0, 0.055], [0.25, 0.23], [0.75, 0.79], [1, 0.95]], b: [[0, 0.05], [1, 0.93]] } }, fx: [['filmlook', { amount: 0.6 }]] },
  { id: 'vintage', name: 'Vintage', g: { contrast: -0.06, saturation: -0.28, temperature: 0.28, vignette: 0.35, curves: { m: [[0, 0.09], [0.5, 0.53], [1, 0.92]], b: [[0, 0.13], [1, 0.8]] } } },
  { id: 'clean', name: 'Clean', g: { exposure: 0.1, contrast: 0.05, whites: 0.08, shadows: 0.14, vibrance: 0.12, temperature: -0.03 } },
  { id: 'dramatic', name: 'Dramático', g: { exposure: -0.12, contrast: 0.38, highlights: -0.12, blacks: -0.14, saturation: -0.22, vignette: 0.45, lift: W(-0.09, -0.1), gain: W(0.07, 0.03) } },
  { id: 'natural', name: 'Natural', g: { contrast: 0.05, vibrance: 0.14, highlights: -0.08, shadows: 0.08 } },
  { id: 'highcontrast', name: 'Alto contraste', g: { contrast: 0.55, blacks: -0.12, whites: 0.12, saturation: 0.05 } },
]
export function lookGrade(id: string, intensity = 1): Grade {
  const l = LOOKS.find((x) => x.id === id)
  if (!l) throw new Error(`Look desconhecido: ${id}`)
  const d = defGrade()
  return { ...d, ...structuredClone(l.g), curves: { ...d.curves, ...structuredClone(l.g.curves ?? {}) }, mix: intensity } as Grade
}

export const FONTS = [
  { f: 'Montserrat Variable', n: 'Montserrat' }, { f: 'Inter Variable', n: 'Inter' }, { f: 'Space Grotesk Variable', n: 'Space Grotesk' }, { f: 'Geist Variable', n: 'Geist' },
  { f: 'Anton', n: 'Anton' }, { f: 'Bebas Neue', n: 'Bebas Neue' }, { f: 'Archivo Black', n: 'Archivo Black' },
  { f: 'Playfair Display Variable', n: 'Playfair Display' }, { f: 'DM Serif Display', n: 'DM Serif Display' }, { f: 'Permanent Marker', n: 'Permanent Marker' },
]
