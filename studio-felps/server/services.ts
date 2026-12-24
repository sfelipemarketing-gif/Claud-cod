/** Serviços do servidor para usar o estúdio sem interface (linha de comando). */
import type { Services } from '../core/commands.ts'
import { tryMake } from './earshot.ts'
import * as L from './library.ts'
import * as M from './media.ts'
import { pickOpen } from './openverse.ts'

const ready = async (m: M.Meta) => { await M.settled(m.id); return M.publicRef(m) }
export const services = (): Services => ({ analyze: M.analysis, library: L.catalog(), useSound: async (i) => ready(await L.useSound(i)), 
  openSound: async (q, x) => { const m = await pickOpen(q, x); return m && ready(m) }, 
  makeSound: async (q, x, n) => { const m = await tryMake(q, x, n); return m && ready(m) }, 
  matchCut: M.matchCut, derive: async (i, o, from, dur) => M.publicRef(await M.derive(i, o, { from, dur })) })
