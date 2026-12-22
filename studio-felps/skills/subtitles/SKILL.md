---
name: subtitles
description: Importação e exportação SRT/VTT, estilos, palavra em destaque e transcrição local opcional.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Legendas

| Campo | Valor |
|---|---|
| **Função** | Importação e exportação SRT/VTT, estilos, palavra em destaque e transcrição local opcional. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`core/subs.ts`, `server/whisper.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Requisitos externos no README. |
| **Dependências** | faster-whisper (MIT), opcional e instalado pelo usuário |
| **Forma de utilização** | Aba Texto → Legendas, ou "adicione legendas em destaque". |
| **Limitações** | A transcrição exige instalação à parte e não foi testada neste ambiente, sem acesso aos modelos. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `captions` — Cria legendas editáveis. Informe cues com o texto real, ou deixe vazio para transcrever a fala (exige faster-whisper instalado).

## Referências avaliadas

- SYSTRAN/faster-whisper (MIT)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
