import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { startServer } from './app.ts'
import { ffCaps } from './ff.ts'
import { warm } from './library.ts'
import { resumePending } from './media.ts'
import { APP, DATA } from './store.ts'

const dev = process.argv.includes('--dev')
// leva menos de um segundo e evita abrir uma interface antiga depois de atualizar o código
if (!dev) { if (!existsSync(join(APP, 'dist'))) console.log('Compilando a interface pela primeira vez…'); await (await import('vite')).build({ root: APP, logLevel: 'warn' }) }
const { port } = await startServer({ port: +(process.env.PORT || 4680), dev }).catch((e) => { console.error(e.code === 'EADDRINUSE' ? 'A porta já está em uso — o Estúdio Felps já está aberto? Use PORT=outra para mudar.' : e); process.exit(1) })
const c = ffCaps()
console.log(`\n  ESTÚDIO FELPS  →  http://localhost:${port}\n  Dados: ${DATA}\n  FFmpeg: ${c.ok ? c.version + (c.hw.length ? ` · GPU: ${c.hw.join(', ')}` : '') : 'NÃO ENCONTRADO — instale o FFmpeg para importar e exportar'}\n`)
if (c.ok) resumePending()
warm()
// usado pelo atalho do Windows: abre o navegador quando o estúdio está pronto
if (process.argv.includes('--abrir') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', `http://localhost:${port}`], { windowsHide: true, stdio: 'ignore' }).on('error', () => {})
