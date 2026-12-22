/**
 * Ponte com a API Claude. A credencial fica só no servidor local (ambiente ou dados/config.json com permissão 0600)
 * e nunca é devolvida à interface. O laço de ferramentas roda no estúdio, porque as ferramentas alteram o projeto aberto.
 */
import Anthropic from '@anthropic-ai/sdk'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DATA, HttpError, readJson, writeJson } from './store.ts'

const CFG = join(DATA, 'config.json')
interface Cfg { apiKey?: string; model?: string }
const cfg = () => readJson<Cfg>(CFG) ?? {}
const DEFAULT_MODEL = 'claude-opus-5-6'
export const aiStatus = () => ({ configured: !!(cfg().apiKey || process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE), source: cfg().apiKey ? 'salva no estúdio' : 'ambiente', model: cfg().model ?? DEFAULT_MODEL })
export function setAi(k: { apiKey?: string | null; model?: string }) {
  const c = cfg()
  if (k.apiKey === null) delete c.apiKey
  else if (k.apiKey) { if (!/^[\x21-\x7e]{20,300}$/.test(k.apiKey)) throw new HttpError(400, 'Chave em formato inválido'); c.apiKey = k.apiKey }
  if (k.model) { if (!/^claude-[\w.-]{3,60}$/.test(k.model)) throw new HttpError(400, 'Modelo inválido'); c.model = k.model }
  if (!Object.keys(c).length) { if (existsSync(CFG)) rmSync(CFG) } else writeJson(CFG, c, 0o600)
  return aiStatus()
}
export async function aiTurn(b: { system: string; messages: Anthropic.Beta.BetaMessageParam[]; tools: Anthropic.Beta.BetaTool[] }, signal: AbortSignal) {
  const c = cfg(), client = new Anthropic(c.apiKey ? { apiKey: c.apiKey } : {})
  try {
    const r = await client.beta.messages.stream({
      model: c.model ?? DEFAULT_MODEL, max_tokens: 64000, output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' },
      system: b.system, messages: b.messages, tools: b.tools, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    }, { signal }).finalMessage()
    return { content: r.content, stop_reason: r.stop_reason, usage: { in: r.usage.input_tokens, out: r.usage.output_tokens } }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new HttpError(401, 'A chave da API foi recusada. Confira em Assistente → Conexão com a Claude.')
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'Limite de uso da API atingido. Aguarde um pouco e tente de novo.')
    if (e instanceof Anthropic.APIConnectionError) throw new HttpError(502, 'Sem conexão com a API da Claude.')
    if (e instanceof Anthropic.APIError) throw new HttpError(502, `A API da Claude respondeu com erro: ${e.message}`)
    throw e
  }
}
