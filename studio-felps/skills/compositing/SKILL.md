---
name: compositing
description: Camadas, máscaras, modos de mesclagem, chroma key, câmera 2.5D, rastreamento e reenquadramento no assunto.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Composição

| Campo | Valor |
|---|---|
| **Função** | Camadas, máscaras, modos de mesclagem, chroma key, câmera 2.5D, rastreamento e reenquadramento no assunto. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`engine/compositor.ts`, `core/analysis.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | WebGL2 |
| **Forma de utilização** | Inspetor → Máscaras, ou "transforme em vertical mantendo o assunto". |
| **Limitações** | O assunto é detectado por movimento, contraste e tom de pele, não por reconhecimento de pessoas. Confira o resultado. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `autoReframe` — Preenche o quadro (cover) e cria keyframes de posição que seguem o assunto detectado (movimento, contraste, pele). Ideal após mudar de horizontal para vertical.
- `setClip` — Altera propriedades de um clipe. set: mapa caminho→valor. Ex.: {"t.x":120,"t.scale":1.2,"text.content":"Novo","text.color":"#ffcc00","text.font":"Anton","blend":"screen","fit":"cover","enabled":false,"audio.fadeOut":15}. Tempos aqui em frames.

## Referências avaliadas

- opencv/opencv (Apache-2.0)
- google-ai-edge/mediapipe (Apache-2.0)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
