import { createReadStream, existsSync, statSync, readdirSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import * as M from './media.ts'
import * as P from './projects.ts'
import * as R from './render.ts'
import * as L from './library.ts'
import * as OV from './openverse.ts'
import * as ES from './earshot.ts'
import { aiStatus, aiTurn, setAi } from './ai.ts'
import { ffCaps } from './ff.ts'
import { cancel, events, list } from './jobs.ts'
import { APP, DIR, HttpError, safeName } from './store.ts'

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.bmp': 'image/bmp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.bin': 'application/octet-stream', '.wasm': 'application/wasm' }

function sendFile(req: IncomingMessage, res: ServerResponse, f: string, h: Record<string, string> = {}) {
  if (!existsSync(f) || !statSync(f).isFile()) throw new HttpError(404, 'Arquivo não encontrado')
  const size = statSync(f).size, ext = extname(f).toLowerCase(), r = req.headers.range?.match(/bytes=(\d*)-(\d*)/)
  // arquivos do usuário nunca executam: SVG/HTML importados ficam em sandbox
  const head: Record<string, string | number> = { 'content-type': MIME[ext] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache', ...(ext === '.svg' ? { 'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:" } : {}), ...h }
  if (r && size) {
    const a = r[1] ? +r[1] : Math.max(0, size - +r[2]), z = r[1] && r[2] ? Math.min(+r[2], size - 1) : size - 1
    if (a > z) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return void res.end() }
    res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${z}/${size}`, 'content-length': z - a + 1 })
    return void createReadStream(f, { start: a, end: z }).pipe(res)
  }
  res.writeHead(200, { ...head, 'content-length': size }); createReadStream(f).pipe(res)
}
async function json<T = any>(req: IncomingMessage, max = 64e6): Promise<T> {
  const b: Buffer[] = []; let n = 0
  for await (const c of req) { n += c.length; if (n > max) throw new HttpError(413, 'Requisição grande demais'); b.push(c as Buffer) }
  try { return JSON.parse(Buffer.concat(b).toString('utf8') || '{}') } catch { throw new HttpError(400, 'JSON inválido') }
}

type H = (a: { req: IncomingMessage; res: ServerResponse; p: string[]; q: URLSearchParams; port: number }) => unknown
const routes: [string, RegExp, H][] = []
const on = (m: string, path: string, h: H) => routes.push([m, new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$'), h])
const num = (q: URLSearchParams, k: string, d = 0) => { const v = q.has(k) ? +q.get(k)! : d; if (!Number.isFinite(v)) throw new HttpError(400, `Parâmetro ${k} inválido`); return v }

on('GET', '/api/status', () => ({ app: 'Estúdio Felps', ffmpeg: ffCaps(), ai: aiStatus(), whisper: M.whisperAvailable(), exports: DIR.exports }))
on('GET', '/api/events', ({ res }) => events(res))
on('GET', '/api/jobs', () => list())
on('POST', '/api/jobs/:id/cancel', ({ p }) => { cancel(p[0]); return { ok: true } })
on('POST', '/api/client', async ({ req }) => { const b = await json(req); M.setProxyCodec(b.h264 ? 'h264' : 'vp8'); return { ok: true } })

on('GET', '/api/projects', () => P.listProjects())
on('GET', '/api/projects/:id', ({ p }) => P.readProject(p[0]))
on('PUT', '/api/projects', async ({ req, q }) => P.saveProject(await json(req), q.get('versao') ?? undefined))
on('POST', '/api/projects/:id/duplicate', ({ p }) => P.duplicateProject(p[0]))
on('POST', '/api/projects/:id/backup', ({ p }) => P.packageProject(p[0], (id) => { try { const m = M.meta(id); return { path: M.filePath(m), name: m.name } } catch { return undefined } }))
on('DELETE', '/api/projects/:id', ({ p }) => { P.trashProject(p[0]); return { ok: true } })
on('GET', '/api/projects/:id/versions', ({ p }) => P.listVersions(p[0]))
on('GET', '/api/projects/:id/versions/:f', ({ p }) => P.readVersion(p[0], p[1]))

on('GET', '/api/media', () => M.listMedia())
on('PUT', '/api/media', async ({ req, q }) => M.publicRef(await M.upload(req, safeName(q.get('nome') ?? ''), { folder: q.get('pasta') ?? undefined, license: q.get('licenca') ? { license: q.get('licenca')!, source: q.get('origem') ?? '' } : undefined })))
on('POST', '/api/media/path', async ({ req }) => M.publicRef(await M.importPath(String((await json(req)).path ?? ''))))
on('PATCH', '/api/media/:id', async ({ req, p }) => M.setMeta(p[0], await json(req)))
on('DELETE', '/api/media/:id', ({ p }) => { M.trashMedia(p[0]); return { ok: true } })
on('GET', '/api/media/:id/file', ({ req, res, p }) => sendFile(req, res, M.filePath(M.meta(p[0]))))
on('GET', '/api/media/:id/view', ({ req, res, p }) => { const m = M.meta(p[0]); sendFile(req, res, m.ready.proxy ? join(M.mdir(m.id), m.ready.proxy) : M.filePath(m)) })
on('GET', '/api/media/:id/(thumb.jpg|strip.jpg|peaks.bin)', ({ req, res, p }) => sendFile(req, res, join(M.mdir(p[0]), p[1]), { 'cache-control': 'max-age=60' }))
on('GET', '/api/media/:id/pcm', ({ res, p, q }) => M.sendPcm(res, p[0], num(q, 'from'), num(q, 'dur', 10), num(q, 'speed', 1), num(q, 'denoise')))
on('GET', '/api/media/:id/frames', ({ res, p, q }) => { const w = num(q, 'w'), h = num(q, 'h'), n = num(q, 'n'), speed = num(q, 'speed', 1), fps = num(q, 'fps', 30); if (!(w > 0 && h > 0 && w <= 8192 && h <= 8192 && n > 0 && speed > 0 && fps > 0)) throw new HttpError(400, 'Parâmetros inválidos'); M.sendFrames(res, p[0], { in: num(q, 'in'), speed, fps, n: Math.round(n), w: Math.round(w), h: Math.round(h) }) })
on('GET', '/api/media/:id/analysis', ({ p }) => M.analysis(p[0]))
on('GET', '/api/media/:id/frame.jpg', async ({ res, p, q }) => { const b = await M.frameJpeg(p[0], num(q, 't'), Math.min(960, num(q, 'w', 480))); res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': b.length }); res.end(b) })
on('POST', '/api/media/:id/track', async ({ req, p }) => { const b = await json(req); for (const k of ['from', 'dur', 'fps', 'x', 'y', 'w', 'h']) if (!Number.isFinite(b[k])) throw new HttpError(400, 'Parâmetros inválidos'); return M.trackPoint(p[0], b) })
on('POST', '/api/media/:id/derive', async ({ req, p }) => { const b = await json(req); return M.publicRef(await M.derive(p[0], String(b.op), { from: +b.from || 0, dur: +b.dur || 1 })) })
on('POST', '/api/media/:id/transcribe', async ({ req, p }) => { const b = await json(req); return M.transcribe(p[0], b.model, b.lang) })
on('POST', '/api/matchcut', async ({ req }) => { const b = await json(req); return M.matchCut(String(b.a), +b.ta, String(b.b), +b.from, +b.to) })

on('GET', '/api/library', () => L.catalog())
on('GET', '/api/library/:id.wav', ({ req, res, p }) => sendFile(req, res, L.soundFile(p[0])))
on('POST', '/api/library/:id/use', async ({ p }) => { const m = await L.useSound(p[0]); return M.publicRef(m) })

on('GET', '/api/openverse', ({ q }) => OV.searchOpen(q.get('q') ?? ''))
on('POST', '/api/openverse/:id/use', async ({ p }) => M.publicRef(await OV.useOpen(p[0])))
on('GET', '/api/earshot', () => ({ ready: ES.hasEarshot() }))
on('POST', '/api/earshot', async ({ req }) => { const b = await json(req), r = await ES.makeSound(String(b.q ?? ''), +b.n || 0); return { ...r, media: M.publicRef(r.media) } })
on('POST', '/api/earshot/pick', async ({ req }) => { const b = await json(req), m = await ES.tryMake(String(b.q ?? ''), +b.max || 5, +b.n || 0); return m ? M.publicRef(m) : null })
on('POST', '/api/openverse/pick', async ({ req }) => { const b = await json(req), m = await OV.pickOpen(String(b.q ?? ''), +b.max || 5); return m ? M.publicRef(m) : null })

on('POST', '/api/render', async ({ req, port }) => { const b = await json(req); return R.startRender(b.project, b.settings, port) })
on('GET', '/api/render/:id/spec', ({ p }) => R.spec(p[0]))
on('POST', '/api/render/:id/audio', async ({ req, p, q }) => { await R.audioChunk(p[0], req, q.get('first') === '1'); return { ok: true } })
on('POST', '/api/render/:id/frame', async ({ req, p }) => { await R.frame(p[0], req); return { ok: true } })
on('POST', '/api/render/:id/end', async ({ req, p }) => { R.finish(p[0], (await json(req)).error); return { ok: true } })
on('GET', '/api/exports', () => readdirSync(DIR.exports).filter((f) => statSync(join(DIR.exports, f)).isFile()).map((f) => ({ name: f, size: statSync(join(DIR.exports, f)).size, at: statSync(join(DIR.exports, f)).mtimeMs })).sort((a, b) => b.at - a.at))
on('GET', '/api/exports/:f', ({ req, res, p, q }) => { const n = p[0]; if (/[\\/]/.test(n) || n.startsWith('.')) throw new HttpError(400, 'Nome inválido'); sendFile(req, res, join(DIR.exports, n), q.has('baixar') ? { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(n)}` } : {}) })

on('POST', '/api/ai/config', async ({ req }) => setAi(await json(req)))
on('POST', '/api/ai/turn', async ({ req, res }) => { const b = await json(req), c = new AbortController(); res.on('close', () => { if (!res.writableEnded) c.abort() }); return aiTurn(b, c.signal) })

/** Servidor somente local. Host e Origin são verificados contra DNS rebinding e requisições de outros sites. */
export async function startServer(o: { port: number; dev?: boolean }) {
  let port = o.port
  const vite = o.dev ? await (await import('vite')).createServer({ root: APP, server: { middlewareMode: true }, appType: 'mpa' }) : undefined
  const dist = join(APP, 'dist')
  const srv = createServer(async (req, res) => {
    try {
      const okHosts = [`127.0.0.1:${port}`, `localhost:${port}`]
      if (!okHosts.includes(req.headers.host ?? '')) throw new HttpError(403, 'Host não permitido')
      const org = req.headers.origin
      if (org && !okHosts.some((h) => org === 'http://' + h)) throw new HttpError(403, 'Origem não permitida')
      if (!org && req.method !== 'GET' && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') throw new HttpError(403, 'Origem não permitida')
      const u = new URL(req.url!, 'http://localhost'), path = decodeURIComponent(u.pathname)
      res.setHeader('cross-origin-resource-policy', 'same-origin'); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer')
      if (path.startsWith('/api/')) {
        for (const [m, re, h] of routes) {
          const x = m === req.method && path.match(re)
          if (!x) continue
          const r = await h({ req, res, p: x.slice(1), q: u.searchParams, port })
          if (!res.headersSent) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(r ?? null)) }
          return
        }
        throw new HttpError(404, 'Rota não encontrada')
      }
      if (vite) return vite.middlewares(req, res)
      res.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
      const f = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
      if (!f.startsWith(dist + sep)) throw new HttpError(403, 'Caminho inválido')
      if (!existsSync(dist)) throw new HttpError(503, 'Interface não compilada. Execute: npm run build')
      sendFile(req, res, f, path.startsWith('/assets/') ? { 'cache-control': 'max-age=31536000, immutable' } : {})
    } catch (e) {
      const s = e instanceof HttpError ? e.status : 500
      if (s === 500) console.error('[erro]', req.method, req.url, e)
      if (!res.headersSent) { res.writeHead(s, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: (e as Error).message })) } else res.destroy()
    }
  })
  srv.requestTimeout = 0
  await new Promise<void>((ok, no) => { srv.once('error', no); srv.listen(port, '127.0.0.1', ok) })
  port = (srv.address() as { port: number }).port
  return { port, close: async () => { srv.closeAllConnections(); srv.close(); await vite?.close() } }
}
