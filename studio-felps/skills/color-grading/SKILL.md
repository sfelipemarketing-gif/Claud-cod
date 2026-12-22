---
name: color-grading
description: Correção primária, curvas, rodas, LUT .cube, correção seletiva, vinheta e looks, sempre não destrutivos.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Color grading

| Campo | Valor |
|---|---|
| **Função** | Correção primária, curvas, rodas, LUT .cube, correção seletiva, vinheta e looks, sempre não destrutivos. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`engine/shaders.ts`, `core/curves.ts`, `core/lut.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | WebGL2 em ponto flutuante de 16 bits |
| **Forma de utilização** | Área Cor, ou "edite com estética documental". |
| **Limitações** | Espaço de trabalho Rec.709; HDR é convertido para SDR na importação. Sem ACES. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `applyLook` — Aplica um look de cor não destrutivo a cada clipe de imagem.
- `grade` — Ajusta controles de cor dos clipes. Valores de -1 a 1 (exposure em stops de -3 a 3, hue em graus). Omitidos ficam como estão.

## Referências avaliadas

- Nenhuma skill de cor com licença clara foi encontrada

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
