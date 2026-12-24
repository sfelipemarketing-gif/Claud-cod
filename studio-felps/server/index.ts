import { spawn } from 'node:child_process'
import { startServer } from './app.ts'
import { buildUi } from './build.ts'
import { ffCaps } from './ff.ts'
import { warm } from './library.ts'
import { resumePending } from './media.ts'
import { DATA } from './store.ts'

const dev = process.argv.includes('--dev')
if (!dev) await buildUi()
const { port } = await startServer({ port: +(process.env.PORT || 4680), dev }).catch((e) => { console.error(e.code === 'EADDRINUSE' ? 'A porta já está em uso — o Estúdio Felps já está aberto? Use PORT=outra para mudar.' : e); process.exit(1) })
const c = ffCaps()
console.log(`\n  ESTÚDIO FELPS  →  http://localhost:${port}\n  Dados: ${DATA}\n  FFmpeg: ${c.ok ? c.version + (c.hw.length ? ` · GPU: ${c.hw.join(', ')}` : '') : 'NÃO ENCONTRADO — instale o FFmpeg para importar e exportar'}\n`)
if (c.ok) resumePending()
warm()
// usado pelo atalho do Windows: abre o navegador quando o estúdio está pronto
if (process.argv.includes('--abrir') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', `http://localhost:${port}`], { windowsHide: true, stdio: 'ignore' }).on('error', () => {})
