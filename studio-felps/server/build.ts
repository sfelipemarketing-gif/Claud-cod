import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { APP } from './store.ts'

/** Compila a interface e a página de render. Leva menos de um segundo e evita usar uma versão antiga, ou nenhuma, depois de baixar ou atualizar o código. */
export async function buildUi() { if (!existsSync(join(APP, 'dist'))) console.log('Compilando o estúdio pela primeira vez…'); await (await import('vite')).build({ root: APP, logLevel: 'warn' }) }
