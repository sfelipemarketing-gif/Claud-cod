---
name: transitions
description: 14 transições em GPU com duração, intensidade e direção, além de match cut assistido.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Transições

| Campo | Valor |
|---|---|
| **Função** | 14 transições em GPU com duração, intensidade e direção, além de match cut assistido. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`engine/shaders.ts`, `core/ops.ts`, `core/analysis.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | WebGL2 |
| **Forma de utilização** | Aba Transições, ou "crie uma transição cinematográfica entre essas duas cenas". |
| **Limitações** | Sem sobra de material no clipe anterior, o último quadro é congelado durante a transição. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `addTransitions` — Aplica uma transição entre clipes vizinhos. where: "todas", "selecionados" (entre os clipes selecionados/ids) ou "cenas" (só onde muda a mídia).
- `matchCut` — Procura, no segundo clipe, o quadro mais parecido com o final do primeiro e ajusta a entrada para um corte por semelhança.

## Referências avaliadas

- Nenhuma dependência externa: shaders escritos para o projeto

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
