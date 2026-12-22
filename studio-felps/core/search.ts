/** Busca por palavras-chave sem acentos, tolerante a plural e com sinônimos. */
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const SYN: Record<string, string> = { fundo: 'profundo grave', pesado: 'grave profundo', trovao: 'explosao', estrondo: 'impacto', batida: 'impacto', passagem: 'whoosh', subida: 'riser', crescendo: 'riser crescente', deep: 'profundo', transition: 'transicao', hit: 'impacto', epico: 'cinematografico', magico: 'eterea', digital: 'glitch tech', sobe: 'riser' }
const STOP = new Set('de da do das dos um uma o a os as com para no na em e som efeito efeitos sonoro sonoros'.split(' '))
export function score(query: string, text: string): number {
  const T = norm(text), W = T.split(/[^a-z0-9]+/)
  let s = 0
  for (const q of norm(query).split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w))) {
    const root = q.replace(/s$/, '')
    if (W.includes(q) || W.includes(root)) s += 3
    else if (root.length > 3 && W.some((w) => w.startsWith(root.slice(0, Math.max(4, root.length - 2))))) s += 2
    else for (const y of (SYN[root] ?? '').split(' ')) if (y && W.includes(y)) { s += 1; break }
  }
  return s
}
export const search = <X>(list: X[], q: string, text: (x: X) => string) => (norm(q).trim() ? list.map((x) => ({ x, s: score(q, text(x)) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).map((r) => r.x) : list)
