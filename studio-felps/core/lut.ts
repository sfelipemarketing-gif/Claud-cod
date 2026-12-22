export interface Lut3D { size: number; data: Float32Array; title: string }
/** Lê .cube 3D (e converte 1D em 3D). Só números são interpretados. */
export function parseCube(src: string): Lut3D {
  let size = 0, one = 0, title = ''
  const lo = [0, 0, 0], hi = [1, 1, 1], v: number[] = []
  for (const raw of src.split(/\r?\n/)) {
    const l = raw.trim()
    if (!l || l[0] === '#') continue
    const s = l.split(/\s+/)
    if (s[0] === 'TITLE') title = l.slice(5).replace(/"/g, '').trim()
    else if (s[0] === 'LUT_3D_SIZE') size = +s[1]
    else if (s[0] === 'LUT_1D_SIZE') one = +s[1]
    else if (s[0] === 'DOMAIN_MIN') for (let i = 0; i < 3; i++) lo[i] = +s[i + 1]
    else if (s[0] === 'DOMAIN_MAX') for (let i = 0; i < 3; i++) hi[i] = +s[i + 1]
    else if (s.length >= 3 && s.slice(0, 3).every((x) => Number.isFinite(+x))) v.push(+s[0], +s[1], +s[2])
  }
  if (lo.some((x) => x !== 0) || hi.some((x) => x !== 1)) throw new Error('LUT com domínio diferente de 0–1 não é suportada.')
  if (one) {
    if (one < 2 || v.length !== one * 3) throw new Error('LUT 1D incompleta.')
    size = 33
    const at = (x: number, ch: number) => { const q = x * (one - 1), i = Math.min(one - 2, Math.floor(q)); return v[i * 3 + ch] + (v[(i + 1) * 3 + ch] - v[i * 3 + ch]) * (q - i) }
    const d = new Float32Array(size ** 3 * 3)
    let n = 0
    for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) { d[n++] = at(r / (size - 1), 0); d[n++] = at(g / (size - 1), 1); d[n++] = at(b / (size - 1), 2) }
    return { size, data: d, title }
  }
  if (size < 2 || size > 129) throw new Error('LUT inválida: LUT_3D_SIZE ausente ou fora do intervalo.')
  if (v.length !== size ** 3 * 3) throw new Error(`LUT incompleta: esperados ${size ** 3} pontos, encontrados ${v.length / 3}.`)
  return { size, data: new Float32Array(v), title }
}
