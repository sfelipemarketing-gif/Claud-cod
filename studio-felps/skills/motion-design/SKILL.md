---
name: motion-design
description: Títulos, logotipos, formas, gráficos de dados e cartelas explicativas em camadas.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Motion design

| Campo | Valor |
|---|---|
| **Função** | Títulos, logotipos, formas, gráficos de dados e cartelas explicativas em camadas. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`engine/vector.ts`, `core/commands.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | lottie-web, versão light sem expressões (MIT); three.js para GLB (MIT); Fontes @fontsource (OFL-1.1; Permanent Marker é Apache-2.0) |
| **Forma de utilização** | Aba Texto e Elementos, ou "crie um motion explicando o processo de X: etapa; etapa; etapa". |
| **Limitações** | Lottie com expressões JavaScript não é interpretado, por segurança. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `addTitle` — Cria texto animado e editável. Use somente textos fornecidos pelo usuário. at em segundos (padrão: cursor).
- `addLogo` — Posiciona o logotipo importado. where: "fim" (cartela final), "marca" (marca d'água discreta por toda a edição) ou "aqui" (no cursor/at).
- `explainProcess` — Cria um motion gráfico com título e uma cartela por etapa (número, texto e barra de progresso). As etapas devem vir do usuário.
- `addShape` — Cria forma vetorial animável ou gráfico (bar, linechart, pie) com dados do usuário. Coordenadas em px a partir do centro do quadro.

## Referências avaliadas

- LottieFiles/motion-design-skill (MIT)
- iart-ai/motion-skills (MIT)
- charlie947/motion-graphics-skills (MIT)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
