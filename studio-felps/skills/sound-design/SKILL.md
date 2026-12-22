---
name: sound-design
description: Biblioteca original de efeitos por categoria, busca por descrição e inserção em impactos, transições, cortes e títulos.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Sound design

| Campo | Valor |
|---|---|
| **Função** | Biblioteca original de efeitos por categoria, busca por descrição e inserção em impactos, transições, cortes e títulos. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`server/synth.ts`, `server/library.ts`, `core/search.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | Nenhuma |
| **Forma de utilização** | Aba Sons, ou "adicione um impacto cinematográfico profundo aqui". |
| **Limitações** | Sons sintetizados: excelentes para whooshes, impactos e interface; menos realistas em foley e natureza. Importe gravações próprias quando precisar de realismo. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `addSfx` — Insere efeitos da biblioteca original (CC0). where: "impactos" (picos de movimento/áudio e entradas de título), "transicoes", "cortes", "titulos" ou "tempos" com at em segundos.

## Referências avaliadas

- Kenney (CC0), Freesound (licença por arquivo) e Sonniss: fontes avaliadas, não incluídas

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
