/** Gera skills/catalog.json e skills/<id>/SKILL.md. Os comandos vêm do registro real (core/commands.ts), então a documentação não envelhece. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { COMMANDS } from '../core/commands.ts'
const OWN = 'Estúdio Felps (código próprio deste repositório)', REPO = 'studio-felps/'
interface K { id: string; name: string; fn: string; code: string[]; deps: string[]; kw: string; use: string; limits: string; refs: string[] }
const FF = 'FFmpeg do sistema (LGPL/GPL conforme a compilação; não é distribuído)', PW = 'playwright-core (Apache-2.0)'
const S: K[] = [
  { id: 'video-editing', name: 'Edição de vídeo', fn: 'Montagem, corte, trim, ripple, velocidade, separação de cenas, remoção de pausas, sincronia com batida e ajuste de duração.', code: ['core/ops.ts', 'core/commands.ts', 'core/analysis.ts', 'core/otio.ts'], deps: [FF], kw: 'montar cortar dividir cena duracao velocidade sequencia ritmo batida reverso estabilizar', use: 'Pela timeline ou pelo Assistente: "Crie um Reels de 30 segundos com cortes rápidos".', limits: 'Sem rampa de velocidade dentro de um clipe e sem sequências aninhadas. Cenas são detectadas por corte seco, não por fusões.', refs: ['kajisho5/ffmpeg-skill (MIT)', 'Breakthrough/PySceneDetect (BSD-3)', 'WyattBlue/auto-editor (Unlicense)', 'AcademySoftwareFoundation/OpenTimelineIO (Apache-2.0)'] },
  { id: 'motion-design', name: 'Motion design', fn: 'Títulos, logotipos, formas, gráficos de dados e cartelas explicativas em camadas.', code: ['engine/vector.ts', 'core/commands.ts'], deps: ['lottie-web, versão light sem expressões (MIT)', 'three.js para GLB (MIT)', 'Fontes @fontsource (OFL-1.1; Permanent Marker é Apache-2.0)'], kw: 'titulo texto logo grafico forma explicar processo cartela abertura vinheta', use: 'Aba Texto e Elementos, ou "crie um motion explicando o processo de X: etapa; etapa; etapa".', limits: 'Lottie com expressões JavaScript não é interpretado, por segurança.', refs: ['LottieFiles/motion-design-skill (MIT)', 'iart-ai/motion-skills (MIT)', 'charlie947/motion-graphics-skills (MIT)'] },
  { id: 'animation', name: 'Animação', fn: 'Keyframes, curvas, easing, motion blur e animações predefinidas de entrada, saída e contínuas.', code: ['core/anim.ts', 'ui/keyframes.tsx'], deps: [], kw: 'animar keyframe easing curva entrada saida bounce elastic fade typewriter', use: 'Inspetor → Animação, ou "anime este texto com máquina de escrever".', limits: 'Interpolação por propriedade; sem trajetórias espaciais em Bézier no monitor.', refs: ['dylantarre/animation-principles (MIT)', 'Theatre.js (Apache-2.0)', 'anime.js (MIT)'] },
  { id: 'sound-design', name: 'Sound design', fn: 'Biblioteca original de efeitos por categoria, busca por descrição inserção manual e sound design automático: acha cortes, transições, textos, logo e viradas de energia, alinha o pico no quadro e equilibra com a voz. Busca opcional no Openverse.', code: ['server/synth.ts', 'server/library.ts', 'core/search.ts', 'core/sound.ts', 'server/openverse.ts'], deps: [], kw: 'sonorizar openverse efeito sonoro sfx whoosh impacto riser ambiente foley explosao clique', use: 'Aba Sons, ou "adicione um impacto cinematográfico profundo aqui" ou "faça o sound design do vídeo".', limits: 'Sons sintetizados: excelentes para whooshes, impactos e interface; menos realistas em foley e natureza. As viradas são medidas pela energia do áudio, não pelo sentido da fala. Importe gravações próprias quando precisar de realismo.', refs: ['Kenney (CC0), Freesound (licença por arquivo) e Sonniss: fontes avaliadas, não incluídas'] },
  { id: 'audio-processing', name: 'Processamento de áudio', fn: 'Mixagem multipista, EQ, compressor, limitador, reverb, delay, redução de ruído, volume, ducking e loudness.', code: ['engine/audio.ts', 'server/media.ts', 'server/render.ts'], deps: ['Web Audio do navegador', FF], kw: 'volume musica trilha equalizador compressor reverb ruido fala mixagem silencio', use: 'Área Áudio e inspetor → Áudio, ou "abaixe a música durante a fala".', limits: 'Redução de ruído é espectral (afftdn), sem separação de voz por IA. Detecção de fala é heurística.', refs: ['librosa (ISC)'] },
  { id: 'visual-effects', name: 'Efeitos visuais', fn: '36 efeitos em GPU: cinematográficos, imagem, texturas e composição, com parâmetros animáveis e presets.', code: ['engine/shaders.ts', 'core/effects.ts'], deps: ['WebGL2'], kw: 'efeito grao glitch bloom brilho desfoque fumaca poeira chroma vinheta flare', use: 'Aba Efeitos (passe o mouse para pré-visualizar), ou "aplique grão de filme".', limits: 'Profundidade de campo é simulada por região; não há mapa de profundidade por IA.', refs: ['mrdoob/three.js (MIT)', 'pixijs (MIT)'] },
  { id: 'color-grading', name: 'Color grading', fn: 'Correção primária, curvas, rodas, LUT .cube, correção seletiva, vinheta e looks, sempre não destrutivos.', code: ['engine/shaders.ts', 'core/curves.ts', 'core/lut.ts'], deps: ['WebGL2 em ponto flutuante de 16 bits'], kw: 'cor look grading lut contraste saturacao temperatura documental dramatico vintage', use: 'Área Cor, ou "edite com estética documental".', limits: 'Espaço de trabalho Rec.709; HDR é convertido para SDR na importação. Sem ACES.', refs: ['Nenhuma skill de cor com licença clara foi encontrada'] },
  { id: 'transitions', name: 'Transições', fn: '14 transições em GPU com duração, intensidade e direção, além de match cut assistido.', code: ['engine/shaders.ts', 'core/ops.ts', 'core/analysis.ts'], deps: ['WebGL2'], kw: 'transicao dissolver fade whip pan wipe match cut fusao', use: 'Aba Transições, ou "crie uma transição cinematográfica entre essas duas cenas".', limits: 'Sem sobra de material no clipe anterior, o último quadro é congelado durante a transição.', refs: ['Nenhuma dependência externa: shaders escritos para o projeto'] },
  { id: 'subtitles', name: 'Legendas', fn: 'Importação e exportação SRT/VTT, estilos, palavra em destaque e transcrição local opcional.', code: ['core/subs.ts', 'server/whisper.ts'], deps: ['faster-whisper (MIT), opcional e instalado pelo usuário'], kw: 'legenda subtitle srt transcrever fala', use: 'Aba Texto → Legendas, ou "adicione legendas em destaque".', limits: 'A transcrição exige instalação à parte e não foi testada neste ambiente, sem acesso aos modelos.', refs: ['SYSTRAN/faster-whisper (MIT)'] },
  { id: 'compositing', name: 'Composição', fn: 'Camadas, máscaras, modos de mesclagem, chroma key, câmera 2.5D, rastreamento e reenquadramento no assunto.', code: ['engine/compositor.ts', 'core/analysis.ts'], deps: ['WebGL2'], kw: 'mascara camada mesclar chroma rastrear reenquadrar vertical assunto camera', use: 'Inspetor → Máscaras, ou "transforme em vertical mantendo o assunto".', limits: 'O assunto é detectado por movimento, contraste e tom de pele, não por reconhecimento de pessoas. Confira o resultado.', refs: ['opencv/opencv (Apache-2.0)', 'google-ai-edge/mediapipe (Apache-2.0)'] },
  { id: 'rendering', name: 'Renderização', fn: 'Exportação real em H.264, H.265, ProRes, VP9, GIF, PNG, WAV, AAC e MP3, com fila, progresso, previsão e validação do arquivo.', code: ['server/render.ts', 'engine/render-page.ts', 'core/render.ts'], deps: [FF, PW, 'Chrome, Edge ou Chromium instalado'], kw: 'exportar renderizar mp4 mov 4k formato resolucao fps', use: 'Área Exportar, ou npm run render -- projeto.felps saida.mp4.', limits: 'Um render por vez. A velocidade depende da GPU.', refs: ['FFmpeg (LGPL/GPL)'] },
  { id: 'cinematic-production', name: 'Produção cinematográfica', fn: 'Combinações prontas: abertura com logotipo, abertura de cortes rápidos, look, trilha crescente e encerramento.', code: ['core/director.ts', 'core/commands.ts'], deps: [], kw: 'cinematografico abertura trailer logotipo pegada', use: '"Faça uma abertura cinematográfica com este logotipo".', limits: 'Só usa o material e os textos fornecidos; não gera imagens.', refs: ['digitalsamba/claude-code-video-toolkit (MIT)'] },
]
const root = join(import.meta.dirname, '..', 'skills')
const cat = S.map((s) => ({ ...s, origin: OWN, repo: REPO, license: 'Código do projeto', commands: COMMANDS.filter((c) => c.skill === s.id).map((c) => ({ name: c.name, title: c.title, desc: c.desc })) }))
writeFileSync(join(root, 'catalog.json'), JSON.stringify(cat, null, 1) + '\n')
for (const s of cat) {
  mkdirSync(join(root, s.id), { recursive: true })
  writeFileSync(join(root, s.id, 'SKILL.md'), `---
name: ${s.id}
description: ${s.fn}
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# ${s.name}

| Campo | Valor |
|---|---|
| **Função** | ${s.fn} |
| **Origem** | ${s.origin} |
| **Repositório** | \`${s.repo}\` (${s.code.map((c) => '`' + c + '`').join(', ')}) |
| **Licença** | ${s.license} |
| **Instalação** | Já incluída. ${s.deps.some((d) => /FFmpeg|opcional|Chrome/.test(d)) ? 'Requisitos externos no README.' : 'Sem passos extras.'} |
| **Dependências** | ${s.deps.join('; ') || 'Nenhuma'} |
| **Forma de utilização** | ${s.use} |
| **Limitações** | ${s.limits} |

## Integração com o sistema

${s.commands.length ? `Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:\n\n${s.commands.map((c) => `- \`${c.name}\` — ${c.desc}`).join('\n')}` : 'Usada diretamente pela interface e pelo servidor.'}

## Referências avaliadas

${s.refs.map((r) => '- ' + r).join('\n')}

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
`)
}
console.log(`${cat.length} skills`)
// licenças das dependências diretas, lidas dos próprios pacotes instalados
{
  const { readFileSync: rd } = await import('node:fs'), pk = JSON.parse(rd('package.json', 'utf8'))
  const lic = [...Object.keys(pk.dependencies).map((n) => [n, 'uso']), ...Object.keys(pk.devDependencies).map((n) => [n, 'desenvolvimento'])].map(([n, use]) => { const d = JSON.parse(rd(`node_modules/${n}/package.json`, 'utf8')); return { name: n, version: d.version, license: d.license, use, url: (typeof d.repository === 'string' ? d.repository : d.repository?.url ?? '').replace(/^git\+|\.git$/g, '') } })
  writeFileSync('skills/licenses.json', JSON.stringify(lic, null, 1) + '\n')
  console.log(`${lic.length} licenças`)
}
