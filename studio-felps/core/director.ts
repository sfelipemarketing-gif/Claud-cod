/**
 * Diretor offline: interpreta pedidos em português → plano de comandos → executa sobre uma cópia → revisa.
 * Determinístico, sem rede. A Claude (opcional) usa os MESMOS comandos em core/agent.ts.
 */
import { EFFECTS, TRANSITIONS } from './effects.ts'
import { ANIM_PRESETS } from './anim.ts'
import { projectDuration, type Project } from './model.ts'
import { norm } from './search.ts'
import { NeedInfo, cmd, mainClips, review, type Ctx, type Services } from './commands.ts'

export interface Step { cmd: string; args: Record<string, unknown>; why: string }
export interface Plan { steps: Step[]; unknown: string[]; ask: string[]; notes: string[]; /** pedido de exportação: a interface abre o painel correspondente */ exporting?: { res?: number } }
export interface StepResult extends Step { title: string; skill: string; ok: boolean; msg: string }
export interface Outcome { project: Project; results: StepResult[]; warnings: string[]; questions: string[]; review: string[]; changed: boolean; sel: string[] }

const NUM: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, 'quarenta e cinco': 45, cinquenta: 50, sessenta: 60, noventa: 90 }
const N = '(\\d+(?:[.,]\\d+)?|' + Object.keys(NUM).sort((a, b) => b.length - a.length).join('|') + ')'
const val = (s?: string) => (s == null ? undefined : (NUM[s] ?? +s.replace(',', '.')))
const SECS = `${N}\\s*(segundos?|segs?|s|minutos?|min)\\b`
const secs = (m: RegExpMatchArray | null, i = 1) => (m ? val(m[i])! * (/^min/.test(m[i + 1]) ? 60 : 1) : undefined)

const LOOK_RX: [string, RegExp][] = [
  ['dramatic', /dramatic/], ['documentary', /documenta/], ['vintage', /vintage|retro|antig/], ['film', /pelicula|filmic|analogic|film look/], ['highcontrast', /alto contraste|high contrast/], ['commercial', /comercial|publicit/], ['clean', /\bclean\b|\blimp[oa]\b/], ['natural', /natura(l|is)\b/], ['cinematic', /cinematograf|cinematic|de cinema/],
]
const LOOK_CTX = /(cor|cores|color ?grading|grading|colorizacao|look|estetica|estilo|visual|pegada|clima|aparencia|cara|tratamento|atmosfera visual|filtro)/

/** texto entre aspas ou após dois-pontos, com a grafia original */
const quoted = (s: string) => s.match(/["“”«»']([^"“”«»']{1,300})["“”«»']/)?.[1]?.trim()
const after = (s: string, rx: RegExp) => { const n = norm(s), m = n.match(rx); return m && n.length === s.length ? s.slice(m.index! + m[0].length).trim() : undefined }

export function interpret(raw: string, c: { p: Project; sel: string[]; playhead: number }): Plan {
  const text = raw.normalize('NFC').trim(), out: Plan = { steps: [], unknown: [], ask: [], notes: [] }, has = c.p.clips.length > 0, fps = c.p.settings.fps
  // o conteúdo entre aspas é texto do usuário, não instrução
  const lit = quoted(text), body = norm(text.replace(/["“”«»][^"“”«»]*["“”«»]/g, ' § '))
  const add = (n: string, args: Record<string, unknown>, why: string) => { if (!out.steps.some((s) => s.cmd === n && JSON.stringify(s.args) === JSON.stringify(args))) out.steps.push({ cmd: n, args, why }) }
  const T = (r: RegExp) => r.test(body), neg = (w: string) => new RegExp(`\\b(sem|nao (?:coloque|use|adicione|quero|ponha|inclua|precisa de)|tire|remova|retire|apague|exclua)\\s+(?:a|o|as|os|de|da|do|nenhum|nenhuma|qualquer|todas as|todos os)?\\s*(?:\\w+\\s)?${w}`).test(body)
  const clauses = body.split(/[.;\n]+|,\s*(?!\d)|\s+e\s+(?=(?:adicion|aplic|coloq|cri|finaliz|termin|faz|faca|use|sincroniz|remov|cort|mont|transform|ponha|deix|inclu|insir|legend|aument|abaix|diminu|exporte|encerr)\w*|(?:(?:um|uma|o|a|os|as|meu|minha|com)\s+)?(?:color|grading|trilha|efeitos?|transic\w*|legendas?|titulo|musica|logo\w*|abertura|cortes?|look|barras|vinheta|sem|mais|menos)\b)/).map((s) => s.trim()).filter(Boolean)
  const used = new Set<number>(), hit = (rx: RegExp) => { const i = clauses.findIndex((q) => rx.test(q)); clauses.forEach((q, j) => { if (rx.test(q)) used.add(j) }); return i < 0 ? undefined : clauses[i] }
  const selText = c.p.clips.find((q) => c.sel.includes(q.id) && q.type === 'text'), selVis = c.p.clips.some((q) => c.sel.includes(q.id) && q.type !== 'audio')
  const edit = T(/\b(crie|criar|monte|montar|faca|fazer|edite|editar|produza|gere)\b.*\b(video|reels?|shorts?|tiktok|stories|edicao|montagem|vinheta|comercial|clipe|filme|trailer|teaser)\b/) || T(/\breels?\b|\btiktok\b|\bshorts\b/) || T(/monte|montagem automatica/)
  let assemble = edit && !T(/abertura.*logo|explic.*process|motion/) || T(/junte|una os|emende/)

  // ---- formato ----
  const to = body.match(/(?:em|para|pra|pro|no|formato)\s+(?:o\s+|um\s+|formato\s+|video\s+)*(vertical|horizontal|quadrado|9[:x]16|16[:x]9|1[:x]1|4[:x]5|21[:x]9)/)?.[1]
  const fmt = to ?? body.match(/\b(reels?|tiktok|shorts|stories|story|vertical|quadrado|feed|9[:x]16|16[:x]9|1[:x]1|4[:x]5|21[:x]9|ultrawide|youtube|widescreen|horizontal)\b/)?.[1]
  const A = fmt && (/reel|tiktok|short|stor|vertical|9.16/.test(fmt) ? '9:16' : /quadrado|1.1/.test(fmt) ? '1:1' : /feed|4.5/.test(fmt) ? '4:5' : /21|ultra/.test(fmt) ? '21:9' : '16:9')
  const res = T(/\b(4k|2160p?|uhd)\b/) ? 2160 : T(/\b(1440p?|2k)\b/) ? 1440 : T(/\b(1080p?|full ?hd)\b/) ? 1080 : T(/\b720p?\b/) ? 720 : undefined, fr = body.match(/\b(24|25|30|50|60)\s*(?:fps|quadros)/)?.[1]
  const reframe = T(/reenquadr|reframe|mantendo o assunto|manter o assunto|centraliz\w+ o assunto|siga o (assunto|rosto)|preench\w+ (o quadro|a tela)/)
  const exp = T(/\b(exporte|exportar|renderize|renderizar)\b/)
  if (exp) { out.exporting = { ...(res ? { res } : {}) }; hit(/export|renderiz/) }
  if (A || (!exp && res) || fr) { add('setFormat', { ...(A ? { aspect: A } : {}), ...(res ? { res } : {}), ...(fr ? { fps: +fr } : {}) }, 'Formato pedido'); hit(/reel|tiktok|short|stor|vertical|horizontal|quadrad|feed|youtube|widescreen|\d+[:x]\d+|\bfps\b|4k|\d{3,4}p|full ?hd/) }

  // ---- duração ----
  const openRx = new RegExp(`primeir[oa]s?\\s+${SECS}`), opening = body.match(openRx), total = body.replace(openRx, ' ').match(new RegExp(`(?:reels?|video|edicao|shorts?|tiktok|stories|teaser|trailer|montagem|clipe|vinheta|comercial|duracao|total|versao|reduza|resuma|encurte|corte|ajuste|deixe)[^.;]*?(?:de|com|em|para|por|a)\\s+(?:ate\\s+|no maximo\\s+|cerca de\\s+)?${SECS}`)) ?? (edit ? body.replace(openRx, ' ').match(new RegExp(SECS)) : null)
  let goal = secs(total); if (total && T(/camera lenta|transic\w+ de \d/)) goal = edit ? goal : undefined
  if (goal && edit) assemble = true

  // ---- montagem ----
  if (T(/silencio|pausas? (longas?|da fala|mortas?)|respiros/) && !neg('som')) { add('removeSilence', {}, 'Remover pausas da fala'); hit(/silencio|pausa|respiro/) }
  if (T(/(separ|detect|divid|identifi)\w* (as |por |em )?cenas/)) { add('splitScenes', {}, 'Separar cenas'); hit(/cenas/) }
  const rapid = T(/cortes? (bem |mais |muito )?(rapid|dinamic|acelerad|frenetic)|(edicao|montagem|abertura) (bem |mais )?(rapid|dinamic|acelerad|frenetic)|rapid\w+ cortes/) || (!!opening && T(/rapid|dinamic/))
  if (rapid) { hit(/rapid|dinamic|acelerad|frenetic|primeir/); add('quickOpening', { seconds: secs(opening) ?? 3 }, opening ? 'Cortes rápidos no trecho pedido' : 'Ritmo rápido na abertura') }
  if (goal && !T(/abertura.*logo|motion|explic/)) { add('fitDuration', { seconds: goal }, `Duração de ${goal}s`); hit(new RegExp(SECS)) }

  // ---- match cut / velocidade / utilidades ----
  if (T(/match ?cut|corte por semelhanca/)) { add('matchCut', {}, 'Match cut assistido'); hit(/match ?cut|semelhanca/) }
  if (T(/camera lenta|slow ?motion|mais devagar|desacelere/)) { add('setSpeed', { speed: 0.5 }, 'Câmera lenta'); hit(/lenta|slow|devagar|desaceler/) }
  else { const sp = body.match(/(\d+(?:[.,]\d+)?)\s*x\b/), up = T(/\b(acelere|acelerar|mais rapido o (video|clipe)|velocidade)\b/); if (up && !rapid) { add('setSpeed', { speed: sp ? val(sp[1]) : 2 }, 'Velocidade'); hit(/aceler|velocidade|mais rapido/) } }
  if (T(/revers[oa]|de tras para frente|ao contrario/) && !T(/transicao reversa/)) { add('derive', { op: 'reverso' }, 'Reverso'); hit(/revers|contrario|tras para/) }
  if (T(/estabiliz/)) { add('derive', { op: 'estabilizar' }, 'Estabilizar imagem tremida'); hit(/estabiliz/) }
  if (T(/\b(divid\w*|corte|cortar|separe) (aqui|no cursor|neste ponto|o clipe)/)) { add('split', {}, 'Dividir no cursor'); hit(/divid|corte|cortar|separe/) }
  if (T(/\bdupli(que|car)\b/)) { add('duplicateClips', {}, 'Duplicar seleção'); hit(/dupli/) }
  if (T(/marcador/)) { add('addMarker', { ...(lit ? { label: lit } : {}) }, 'Marcador'); hit(/marcador/) }

  // ---- transições ----
  const SND = /(efeitos? sonoros?|\bsfx\b|\bso(?:m|ns)\b|whoosh|swish)/, tr = clauses.some((q) => /transic|crossfade|dissolv|fusao entre/.test(q) && !SND.test(q)) ? hit(/transic|crossfade|dissolv|fusao entre/) : undefined
  if (tr && neg('transic')) add('removeClips', { what: 'transicoes' }, 'Retirar transições')
  else if (tr) {
    const all = clauses.filter((q) => /transic|crossfade|dissolv|fusao/.test(q)).join(' '), kind = TRANSITIONS.filter((t) => t.id !== 'dissolve').find((t) => t.kw.split(' ').some((w) => w.length > 3 && w !== 'rapida' && w !== 'black' && w !== 'white' && w !== 'fade' && new RegExp(`\\b${w}`).test(all)))?.id
      ?? (/rapid/.test(all) ? 'whip' : /cinematograf/.test(all) ? 'light' : 'dissolve')
    const two = /entre (essas|estas|as|esses|estes|os) (duas|dois)|cenas? selecionad|clipes? selecionad|entre a primeira e a segunda/.test(all), t = secs(all.match(new RegExp(SECS)))
    add('addTransitions', { type: kind, where: two && c.sel.length ? 'selecionados' : /entre as cenas/.test(all) ? 'todas' : two ? 'selecionados' : 'todas', ...(t && t <= 5 ? { seconds: t } : {}) }, 'Transição pedida')
  }

  // ---- cor ----
  const colorClause = clauses.filter((q) => LOOK_CTX.test(q) || /colorist/.test(q))
  // o grading citado explicitamente vale mais que a "pegada" geral
  const ranked = [...colorClause.filter((q) => /grading|color|\bcor(es)?\b|look/.test(q)), ...colorClause], look = ranked.map((q) => LOOK_RX.find(([, r]) => r.test(q.replace(/titulo\s+cinematograf\w+|abertura\s+cinematograf\w+|transic\w+\s+cinematograf\w+|(som|impacto|trilha|musica)\s+cinematograf\w+/g, '')))?.[0]).find(Boolean)
  if (look) { add('applyLook', { look, ...(selVis && T(/selecionad|neste clipe|nesta cena/) ? { target: 'selecionados' } : { target: 'todos' }), ...(T(/sutil|leve|suave(?:mente)? .*cor/) ? { intensity: 0.6 } : {}) }, 'Tratamento de cor'); colorClause.forEach((q) => used.add(clauses.indexOf(q))) }
  else if (T(/color ?grading|colorizacao|corrija (a|as) cor|correcao de cor/)) { add('applyLook', { look: 'natural', target: 'todos' }, 'Correção de cor básica'); hit(/grading|cor|colori/); out.notes.push('Usei o look Natural porque você não indicou um estilo de cor.') }
  const adj: Record<string, number> = {}
  if (T(/mais (clar|luz|brilho)|clareie|ilumin/)) adj.exposure = 0.4; if (T(/mais escur|escureca/)) adj.exposure = -0.4; if (T(/mais contraste/)) adj.contrast = 0.2; if (T(/menos contraste/)) adj.contrast = -0.2
  if (T(/mais satura|cores mais vivas|mais viv/)) adj.saturation = 0.2; if (T(/menos satura|dessatur/)) adj.saturation = -0.25; if (T(/mais quente|esquente/)) adj.temperature = 0.2; if (T(/mais fri[oa]|esfrie/)) adj.temperature = -0.2
  if (Object.keys(adj).length) { add('grade', { ...adj, relative: true }, 'Ajuste de cor'); hit(/mais|menos|claree?i|escure|ilumin|satur|quent|esfri/) }

  // ---- texto e motion ----
  const process = T(/(explic|mostr|demonstr|apresent)\w*.*(process|passo a passo|etapas|funciona)|motion.*process/)
  if (process) {
    hit(/process|passo a passo|etapas|funciona|motion/)
    const tail = after(text, /[^:]*:\s*/) ?? '', steps = tail.split(/\s*(?:;|\n|→|->|\b\d+[.)]\s)\s*/).flatMap((s, _i, l) => (l.length === 1 ? s.split(/\s*,\s*|\s+e\s+(?=\S+$)/) : [s])).map((s) => s.replace(/^[-•\d.)\s]+|[.\s]+$/g, '')).filter(Boolean)
    const title = text.match(/process[oa]s?\s+(?:de|da|do)\s+([^:.,;"]{3,60})/i)?.[1]?.trim()
    clauses.forEach((_q, i) => used.add(i))
    if (steps.length >= 2) add('explainProcess', { ...(title ? { title: title[0].toUpperCase() + title.slice(1) } : lit ? { title: lit } : {}), steps }, 'Motion com as etapas informadas')
    else out.ask.push('Quais são as etapas do processo? Escreva assim: "explique o processo de instalação: medir o vão; cortar o vidro; instalar". Não invento etapas.')
  }
  const introLogo = T(/(abertura|vinheta|intro\w*)[^.]*\b(logo|logotipo|marca)\b/) || T(/\b(logo|logotipo)\b[^.]*(abertura|vinheta|intro)/)
  const endLogo = T(/(finaliz|termin|encerr|fech|conclu|no (final|fim)|ao (final|fim))\w*[^.;]*\b(logo|logotipo|marca)\b/) || T(/\b(logo|logotipo|marca)\b[^.;,]{0,30}\b(no|ao) (final|fim)\b/)
  if (introLogo && !neg('logo')) { add('logoIntro', { ...(lit ? { tagline: lit } : {}), ...(secs(body.match(new RegExp(`abertura[^.;]*${SECS}`))) ? { seconds: secs(body.match(new RegExp(`abertura[^.;]*${SECS}`))) } : {}) }, 'Abertura com o logotipo importado'); hit(/abertura|vinheta|intro|logo/) }
  if (endLogo && !neg('logo')) { add('addLogo', { where: 'fim' }, 'Encerrar com o logotipo'); hit(/logo|marca/) }
  if (T(/marca d.?agua/)) { add('addLogo', { where: 'marca' }, "Marca d'água"); hit(/agua/) }
  else if (!introLogo && !endLogo && T(/\b(logo|logotipo)\b/) && !neg('logo')) { if (T(/anim/) && selVis) add('animateClip', { in: 'logo' }, 'Animar logotipo'); else add('addLogo', { where: 'aqui' }, 'Inserir logotipo'); hit(/logo/) }
  if (neg('logo')) { add('removeClips', { what: 'logo' }, 'Retirar logotipo'); hit(/logo/) }
  const wantsText = T(/\b(titulo|texto|frase|letreiro|lettering|tipografia|escreva|escrito)\b/) && !process
  if (wantsText) {
    const cl = hit(/titulo|texto|frase|letreiro|lettering|tipograf|escrev|escrito/) ?? '', pre = presetOf(cl) ?? presetOf(body), style = /cinema/.test(cl) ? 'cinema' : /impact|forte|kinetic|cinetic/.test(cl) ? 'impacto' : /modern/.test(cl) ? 'moderno' : /minimal|discret|simples/.test(cl) ? 'minimal' : 'premium'
    const given = lit ?? after(text, /(?:texto|titulo|frase|escreva|escrito|letreiro)[^:"]{0,40}:\s*/)?.split('\n')[0]?.replace(/[.\s]+$/, '')
    if (neg('(titulo|texto)')) add('removeClips', { what: 'titulos' }, 'Retirar títulos')
    else if (given) add('addTitle', { text: given, style, ...(pre ? { animation: pre } : {}), ...(/inicio|comeco|abertura/.test(cl) ? { at: 0 } : {}), ...(/rodape|embaixo|base|inferior/.test(cl) ? { position: 'base' } : /topo|em cima|superior/.test(cl) ? { position: 'topo' } : {}) }, 'Texto informado por você')
    else if (selText) add('animateClip', { ids: [selText.id], in: pre ?? 'smooth', unit: pre === 'typewriter' ? 'char' : pre === 'cinematic' || pre === 'tracking' ? 'all' : 'word' }, 'Animar o texto selecionado')
    else out.ask.push('Qual é o texto? Escreva entre aspas, por exemplo: crie um título cinematográfico "Seu texto aqui".')
  } else if (T(/\banim(e|ar|acao|acoes)\b/) && !process && !out.steps.some((s) => ['logoIntro', 'animateClip', 'addLogo'].includes(s.cmd))) { const cl = hit(/anim/)!, pre = presetOf(cl); add('animateClip', { ...(/continu|loop|flutu|puls|gir/.test(cl) ? { loop: /flutu/.test(cl) ? 'float' : /puls/.test(cl) ? 'pulse' : /gir/.test(cl) ? 'spin' : 'drift' } : { in: pre ?? 'smooth' }) }, 'Animar seleção') }

  // ---- som ----
  if (T(/\b(trilha|musica|soundtrack)\b/)) {
    const cl = clauses.filter((q) => /trilha|musica|soundtrack|crescen/.test(q)).join(' ')
    if (neg('(trilha|musica)')) add('removeClips', { what: 'musica' }, 'Retirar a música')
    else if (/abaix|baix|diminu|reduz|aument|mais alt|volume/.test(cl)) { const db = cl.match(/(\d+)\s*db/)?.[1], up = /aument|mais alt|suba/.test(cl); if (/fala|voz|narra/.test(cl) && !up) add('duckMusic', {}, 'Abaixar a música na fala'); else add('setVolume', { target: 'musica', db: (up ? 1 : -1) * (db ? +db : 4), relative: true }, 'Volume da música') }
    else if (!/sincron/.test(cl) || /adicion|coloq|use uma|inclu|crie/.test(cl)) add('addMusic', { query: cl.replace(/\b(adicione|coloque|use|uma|um|a|trilha|sonora|musica|com|de|fundo|e|que|para)\b/g, ' ').replace(/\s+/g, ' ').trim() || (look === 'documentary' ? 'documental calma' : 'cinematografica'), ...(/crescen|crescendo|aumentando|subindo/.test(cl) ? { crescendo: true } : {}) }, 'Trilha pedida')
    hit(/trilha|musica|soundtrack/)
  }
  if (T(/sincroniz\w+|no ritmo|na batida|nas batidas|no beat/) && T(/batida|ritmo|musica|trilha|beat|compasso/)) { add('syncCutsToBeat', {}, 'Cortes na batida'); hit(/sincroniz|ritmo|batida|beat/) }
  const sx = clauses.filter((q) => /(efeitos? sonoros?|\bsfx\b|\bso(?:m|ns)\b|sound ?design|sonoplastia|sonoriz|whoosh|riser|\bimpactos?\b|barulho)/.test(q) && !/(trilha|titulo|texto|estilo|visual) .*impacto$/.test(q))
  if (sx.length && !neg('(som|sons|efeitos? sonoros?)')) {
    for (const q of sx) {
      if (/sound ?design|sonoplastia|sonoriz/.test(q)) { add('soundDesign', { ...(/openverse|acervo aberto/.test(norm(text)) ? { source: 'openverse' } : /earshot|em codigo/.test(norm(text)) ? { source: 'earshot' } : {}), ...(/discret|sutil|leve/.test(q) ? { density: 'discreto' } : /marcante|intens|forte/.test(q) ? { density: 'marcante' } : {}) }, 'Sound design'); used.add(clauses.indexOf(q)); continue }
      const w = /impactos?\b/.test(q) && /(nos|em|sobre os|dos|aos?) (momentos de |pontos de )?impactos?/.test(q) ? 'impactos' : /transic/.test(q) ? 'transicoes' : /cortes/.test(q) ? 'cortes' : /titulo|texto|logo/.test(q) ? 'titulos' : /efeitos sonoros|sonoplastia|sound ?design/.test(q) && !/aqui|cursor|\bde \w+/.test(q) ? 'impactos' : 'tempos'
      const kw = q.replace(/\b(adicione|adicionar|coloque|insira|inclua|use|um|uma|uns|o|a|os|as|de|do|da|nos|nas|no|na|com|em|e|aqui|cursor|efeitos?|sonoros?|sons?|som|sfx|transic\w*|cortes?|titulos?|textos?|momentos|cada|todos|todas|sound|design|sonoplastia|barulho)\b/g, ' ').replace(w === 'impactos' ? /\bimpactos?\b/g : /$^/, ' ').replace(/\s+/g, ' ').trim()
      add('addSfx', { where: w, ...(kw ? { query: kw } : {}), ...(w === 'tempos' ? { at: [c.playhead / fps] } : {}) }, 'Efeitos sonoros da biblioteca'); used.add(clauses.indexOf(q))
    }
  } else if (sx.length) { add('removeClips', { what: 'efeitos-sonoros' }, 'Retirar efeitos sonoros'); sx.forEach((q) => used.add(clauses.indexOf(q))) }
  const vol = clauses.find((q) => /(volume|voz|fala|narracao|som)\b/.test(q) && /(aument|abaix|baix|diminu|reduz|mais alt|sub)/.test(q) && !/musica|trilha/.test(q))
  if (vol) { const db = vol.match(/(\d+)\s*db/)?.[1], up = /aument|mais alt|\bsub/.test(vol); add('setVolume', { target: /voz|fala|narra/.test(vol) ? 'voz' : /efeito/.test(vol) ? 'efeitos' : c.sel.length ? 'selecionados' : 'geral', db: (up ? 1 : -1) * (db ? +db : 4), relative: true }, 'Volume'); used.add(clauses.indexOf(vol)) }

  // ---- legendas ----
  if (T(/\blegend/)) { const cl = hit(/legend/)!; if (neg('legend')) add('removeClips', { what: 'legendas' }, 'Retirar legendas'); else add('captions', { style: /class|simples/.test(cl) ? 'classica' : /caixa/.test(cl) ? 'caixa' : /impacto/.test(cl) ? 'impacto' : /cinema/.test(cl) ? 'cinema' : 'destaque' }, 'Legendas') }

  // ---- efeitos visuais ----
  for (const q of clauses) {
    if (/transic|efeitos? sonoro|\bsom\b|\bsons\b/.test(q)) continue
    for (const e of EFFECTS) {
      const names = [norm(e.name), ...e.kw.split(' ').filter((w) => w.length > 4 && !['filme', 'camera', 'cores', 'bordas', 'fundo', 'textura', 'lente', 'camada', 'movimento', 'cinema', 'digital', 'velho', 'preto', 'branco', 'ajuste', 'desenho', 'light', 'color', 'screen', 'green', 'escuras', 'brilho', 'motion', 'field', 'depth', 'organica'].includes(w))]
      if (e.id === 'mono' ? /preto e branco|\bpb\b|p&b/.test(q) : e.id === 'chroma' ? /chroma|fundo verde|green ?screen/.test(q) : e.id === 'letterbox' ? /barras? (pretas |de )?cinema|letterbox|barras pretas/.test(q) : e.id === 'dof' ? /profundidade de campo|fundo desfocado/.test(q) : names.some((w) => new RegExp(`\\b${w.replace(/[^a-z0-9 ]/g, '.')}`).test(q))) {
        if (new RegExp(`\\b(sem|remova|tire|retire)\\b`).test(q)) add('removeEffects', { effect: e.id }, 'Retirar efeito'); else add('addEffect', { effect: e.id, target: selVis ? 'selecionados' : e.id === 'letterbox' || e.id === 'grain' ? 'camada' : 'todos' }, 'Efeito visual')
        used.add(clauses.indexOf(q))
      }
    }
  }
  const rm = clauses.find((q) => /^(por favor )?(apague|remova|delete|exclua)\b/.test(q) && /(clipe|selecionad|isso|este|esta|trecho|cena)/.test(q)); if (rm && !out.steps.some((s) => s.cmd.startsWith('remove'))) { add('removeClips', { what: 'selecionados', ripple: true }, 'Remover seleção'); used.add(clauses.indexOf(rm)) }

  // ---- dependências implícitas ----
  const needMain = ['quickOpening', 'fitDuration', 'addTransitions', 'applyLook', 'addMusic', 'syncCutsToBeat', 'removeSilence', 'splitScenes', 'addEffect', 'captions', 'grade'], needs = out.steps.some((s) => needMain.includes(s.cmd)) || (out.steps.some((s) => s.cmd === 'setFormat') && (reframe || edit || T(/transform|converta|adapte/)))
  if ((assemble || (needs && !mainClips(c.p).length)) && (c.p.media.some((m) => m.kind === 'video' || m.kind === 'image') || assemble) && !(has && !assemble && mainClips(c.p).length)) add('assemble', {}, 'Montar o material importado na ordem')
  if (assemble) hit(/\b(crie|criar|monte|montar|faca|fazer|edite|editar|produza|gere|junte)\b|reel/)
  if (reframe || (A && (needs || mainClips(c.p).length || assemble))) { add('autoReframe', {}, 'Manter o assunto no quadro'); hit(/reenquadr|reframe|assunto|preench/) }
  if (goal && out.steps.some((s) => s.cmd === 'addSfx' && s.args.where === 'impactos') && !out.notes.length) out.notes.push('Os impactos são detectados por picos de movimento e de áudio; ajuste na timeline se preferir outro ponto.')

  const ORDER = ['setFormat', 'assemble', 'removeSilence', 'splitScenes', 'split', 'removeClips', 'duplicateClips', 'derive', 'setSpeed', 'matchCut', 'quickOpening', 'addLogo', 'fitDuration', 'autoReframe', 'explainProcess', 'addMusic', 'syncCutsToBeat', 'addTransitions', 'applyLook', 'grade', 'addTitle', 'animateClip', 'logoIntro', 'removeEffects', 'addEffect', 'addSfx', 'captions', 'soundDesign', 'duckMusic', 'setVolume', 'addMarker']
  // sonorizar um vídeo que já está montado não é pedido de montagem
  if (out.steps.some((q) => q.cmd === 'soundDesign') && mainClips(c.p).length) out.steps = out.steps.filter((q) => q.cmd !== 'assemble')
  out.steps.sort((a, b) => ORDER.indexOf(a.cmd) - ORDER.indexOf(b.cmd))
  // encerramento com logo é colocado depois dos ajustes de duração quando a trilha ainda não existe
  const FILL = /^(por favor|obrigad\w*|quero|gostaria|preciso|com esse material|meu|minha|o video|a edicao|ok|certo|e|§|para (o )?instagram|para (o )?youtube|para (as )?redes sociais|com (este|esse|o) material|usando .*(imagens|material|arquivos|videos)( que enviei)?)$/
  clauses.forEach((q, i) => { if (!used.has(i) && !FILL.test(q) && q.replace(/§/g, '').trim().length > 2) out.unknown.push(q.replace(/§/g, lit ? `"${lit}"` : '…')) })
  return out
}
function presetOf(q: string): string | undefined {
  const m: [string, RegExp][] = [['typewriter', /maquina de escrever|typewriter|digita/], ['kinetic', /kinetic|cinetic/], ['cinematic', /cinema/], ['tracking', /tracking|espacamento/], ['bounce', /bounce|quic|pula/], ['elastic', /elastic/], ['slide', /slide|desliz/], ['rotation', /rotac|girando/], ['zoom', /zoom/], ['fade', /\bfade\b|aparec\w+ suave/], ['flip', /flip|3d/], ['wipe', /mascara|revela/], ['smooth', /suave|premium|elegante|smooth/]]
  const r = m.find(([, x]) => x.test(q))?.[0]
  return r && ANIM_PRESETS.some((a) => a.id === r) ? r : undefined
}

export async function execute(project: Project, steps: Step[], c: { svc: Services; sel: string[]; selMedia: string[]; playhead: number; onStep?: (i: number, r?: StepResult) => void; signal?: AbortSignal }): Promise<Outcome> {
  const p: Project = structuredClone(project), before = JSON.stringify(p), warnings: string[] = [], questions: string[] = [], results: StepResult[] = []
  const x: Ctx = { p, svc: c.svc, sel: [...c.sel], selMedia: c.selMedia, playhead: c.playhead, warn: (m) => { if (!warnings.includes(m)) warnings.push(m) } }
  for (const [i, s] of steps.entries()) {
    if (c.signal?.aborted) throw new Error('Interrompido')
    c.onStep?.(i)
    const d = cmd(s.cmd), snap = JSON.stringify(x.p)
    let r: StepResult
    try { r = { ...s, title: d.title, skill: d.skill, ok: true, msg: await d.run(s.args, x) } } catch (e) {
      // etapa que falha não deixa alterações pela metade
      x.p = JSON.parse(snap); if (e instanceof NeedInfo) questions.push(e.message)
      r = { ...s, title: d.title, skill: d.skill, ok: false, msg: (e as Error).message }
    }
    results.push(r); c.onStep?.(i, r)
  }
  return { project: x.p, results, warnings, questions, review: review(x.p), changed: JSON.stringify(x.p) !== before, sel: x.sel.filter((i) => x.p.clips.some((k) => k.id === i)) }
}
export const describe = (p: Project) => `${p.settings.width}×${p.settings.height}, ${p.settings.fps} fps, ${(projectDuration(p) / p.settings.fps).toFixed(1)}s, ${p.clips.length} clipes`
