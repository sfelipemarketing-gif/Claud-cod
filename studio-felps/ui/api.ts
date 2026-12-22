export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s } }
export async function api<T = any>(path: string, o: { method?: string; body?: unknown; raw?: BodyInit; signal?: AbortSignal; keepalive?: boolean } = {}): Promise<T> {
  let r: Response
  try { r = await fetch('/api/' + path, { method: o.method ?? (o.body !== undefined || o.raw ? 'POST' : 'GET'), body: o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined), headers: o.body !== undefined ? { 'content-type': 'application/json' } : {}, signal: o.signal, keepalive: o.keepalive }) } catch (e) {
    if (o.signal?.aborted) throw e
    throw new ApiError('O servidor do Estúdio Felps não respondeu. Confira se ele continua aberto no terminal.', 0)
  }
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(j?.error ?? `Erro ${r.status}`, r.status)
  return j as T
}
/** envio com progresso (fetch não informa progresso de upload) */
export function upload(file: File, q: Record<string, string>, onProgress: (p: number) => void): Promise<any> {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open('PUT', '/api/media?' + new URLSearchParams({ nome: file.name, ...q }))
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    x.onload = () => { let j: any; try { j = JSON.parse(x.responseText) } catch { /* resposta vazia */ } x.status < 300 ? ok(j) : no(new ApiError(j?.error ?? `Erro ${x.status}`, x.status)) }
    x.onerror = () => no(new ApiError('Falha no envio do arquivo.', 0)); x.send(file)
  })
}
