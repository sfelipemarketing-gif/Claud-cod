---
name: visual-effects
description: 36 efeitos em GPU: cinematográficos, imagem, texturas e composição, com parâmetros animáveis e presets.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Efeitos visuais

| Campo | Valor |
|---|---|
| **Função** | 36 efeitos em GPU: cinematográficos, imagem, texturas e composição, com parâmetros animáveis e presets. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`engine/shaders.ts`, `core/effects.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | WebGL2 |
| **Forma de utilização** | Aba Efeitos (passe o mouse para pré-visualizar), ou "aplique grão de filme". |
| **Limitações** | Profundidade de campo é simulada por região; não há mapa de profundidade por IA. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `addEffect` — Aplica efeito aos clipes ou a toda a edição (camada de ajuste). params aceita as chaves do efeito.
- `removeEffects` — Remove efeitos (um tipo ou todos) dos clipes.

## Referências avaliadas

- mrdoob/three.js (MIT)
- pixijs (MIT)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
