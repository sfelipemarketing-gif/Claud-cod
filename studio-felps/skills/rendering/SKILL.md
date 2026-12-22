---
name: rendering
description: Exportação real em H.264, H.265, ProRes, VP9, GIF, PNG, WAV, AAC e MP3, com fila, progresso, previsão e validação do arquivo.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Renderização

| Campo | Valor |
|---|---|
| **Função** | Exportação real em H.264, H.265, ProRes, VP9, GIF, PNG, WAV, AAC e MP3, com fila, progresso, previsão e validação do arquivo. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`server/render.ts`, `engine/render-page.ts`, `core/render.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Requisitos externos no README. |
| **Dependências** | FFmpeg do sistema (LGPL/GPL conforme a compilação; não é distribuído); playwright-core (Apache-2.0); Chrome, Edge ou Chromium instalado |
| **Forma de utilização** | Área Exportar, ou npm run render -- projeto.felps saida.mp4. |
| **Limitações** | Um render por vez. A velocidade depende da GPU. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `setFormat` — Muda proporção, resolução (lado menor em px) e fps do projeto. Posições e tempos são convertidos. Use autoReframe depois, para manter o assunto em quadro.

## Referências avaliadas

- FFmpeg (LGPL/GPL)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
