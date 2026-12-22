---
name: sound-design
description: Biblioteca original de efeitos por categoria, busca por descrição inserção manual e sound design automático: acha cortes, transições, textos, logo e viradas de energia, alinha o pico no quadro e equilibra com a voz. Busca opcional no Openverse.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Sound design

| Campo | Valor |
|---|---|
| **Função** | Biblioteca original de efeitos por categoria, busca por descrição inserção manual e sound design automático: acha cortes, transições, textos, logo e viradas de energia, alinha o pico no quadro e equilibra com a voz. Busca opcional no Openverse. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`server/synth.ts`, `server/library.ts`, `core/search.ts`, `core/sound.ts`, `server/openverse.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | Nenhuma |
| **Forma de utilização** | Aba Sons, ou "adicione um impacto cinematográfico profundo aqui" ou "faça o sound design do vídeo". |
| **Limitações** | Sons sintetizados: excelentes para whooshes, impactos e interface; menos realistas em foley e natureza. As viradas são medidas pela energia do áudio, não pelo sentido da fala. Importe gravações próprias quando precisar de realismo. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `addSfx` — Insere efeitos da biblioteca original (CC0). where: "impactos" (picos de movimento/áudio e entradas de título), "transicoes", "cortes", "titulos" ou "tempos" com at em segundos.
- `soundDesign` — Sonoriza a timeline inteira: identifica cortes (inclusive dentro de um vídeo pronto), transições, textos, logo e viradas de energia; escolhe um som para cada momento, alinha o pico no quadro exato, equilibra com a voz e a música e define a exportação em -14 LUFS. Refazer substitui só os sons criados por este comando.

## Referências avaliadas

- Kenney (CC0), Freesound (licença por arquivo) e Sonniss: fontes avaliadas, não incluídas

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
