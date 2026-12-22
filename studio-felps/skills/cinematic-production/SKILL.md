---
name: cinematic-production
description: Combinações prontas: abertura com logotipo, abertura de cortes rápidos, look, trilha crescente e encerramento.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Produção cinematográfica

| Campo | Valor |
|---|---|
| **Função** | Combinações prontas: abertura com logotipo, abertura de cortes rápidos, look, trilha crescente e encerramento. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`core/director.ts`, `core/commands.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | Nenhuma |
| **Forma de utilização** | "Faça uma abertura cinematográfica com este logotipo". |
| **Limitações** | Só usa o material e os textos fornecidos; não gera imagens. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `quickOpening` — Insere no início uma sequência de planos muito curtos, escolhidos entre os momentos de maior movimento do próprio material (sem som original).
- `logoIntro` — Cria no início uma abertura cinematográfica em camadas editáveis: fundo em gradiente, luz, logotipo revelado e impacto sonoro.

## Referências avaliadas

- digitalsamba/claude-code-video-toolkit (MIT)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
