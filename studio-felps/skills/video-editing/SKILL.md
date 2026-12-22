---
name: video-editing
description: Montagem, corte, trim, ripple, velocidade, separação de cenas, remoção de pausas, sincronia com batida e ajuste de duração.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Edição de vídeo

| Campo | Valor |
|---|---|
| **Função** | Montagem, corte, trim, ripple, velocidade, separação de cenas, remoção de pausas, sincronia com batida e ajuste de duração. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`core/ops.ts`, `core/commands.ts`, `core/analysis.ts`, `core/otio.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Requisitos externos no README. |
| **Dependências** | FFmpeg do sistema (LGPL/GPL conforme a compilação; não é distribuído) |
| **Forma de utilização** | Pela timeline ou pelo Assistente: "Crie um Reels de 30 segundos com cortes rápidos". |
| **Limitações** | Sem rampa de velocidade dentro de um clipe e sem sequências aninhadas. Cenas são detectadas por corte seco, não por fusões. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `assemble` — Coloca mídias em sequência na trilha principal, na ordem informada (padrão: ordem de importação; logotipos ficam de fora). Não faz nada se já houver montagem, exceto com replace.
- `splitScenes` — Detecta cortes de cena dentro dos clipes e divide nesses pontos.
- `fitDuration` — Encurta a montagem principal para a duração pedida, mantendo a ordem e escolhendo os trechos com mais movimento; em falas, corta nas pausas. Não inventa material: se faltar, avisa.
- `syncCutsToBeat` — Move cada corte da montagem para a batida mais próxima da música, respeitando o material disponível em cada clipe.
- `setSpeed` — Muda a velocidade dos clipes (0.5 = câmera lenta 2×).
- `derive` — Gera uma nova mídia derivada (o original é preservado) e troca o clipe: "reverso" ou "estabilizar".
- `placeMedia` — Insere uma mídia importada na timeline. in e seconds selecionam o trecho.
- `split` — Divide clipes em um instante (padrão: cursor).
- `trimClip` — Define início na timeline, ponto de entrada e/ou duração de um clipe, em segundos.
- `moveClips` — Desloca clipes no tempo e, opcionalmente, para outra trilha.
- `removeClips` — Remove clipes da timeline (a mídia original é preservada). what remove por categoria.
- `duplicateClips` — Duplica clipes.
- `addMarker` — Adiciona marcador na timeline.

## Referências avaliadas

- kajisho5/ffmpeg-skill (MIT)
- Breakthrough/PySceneDetect (BSD-3)
- WyattBlue/auto-editor (Unlicense)
- AcademySoftwareFoundation/OpenTimelineIO (Apache-2.0)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
