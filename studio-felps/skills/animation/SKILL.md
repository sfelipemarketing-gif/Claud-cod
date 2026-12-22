---
name: animation
description: Keyframes, curvas, easing, motion blur e animações predefinidas de entrada, saída e contínuas.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Animação

| Campo | Valor |
|---|---|
| **Função** | Keyframes, curvas, easing, motion blur e animações predefinidas de entrada, saída e contínuas. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`core/anim.ts`, `ui/keyframes.tsx`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Sem passos extras. |
| **Dependências** | Nenhuma |
| **Forma de utilização** | Inspetor → Animação, ou "anime este texto com máquina de escrever". |
| **Limitações** | Interpolação por propriedade; sem trajetórias espaciais em Bézier no monitor. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `animateClip` — Define animação de entrada, saída e/ou contínua de clipes. "nenhuma" remove.
- `setKeyframes` — Cria keyframes em uma propriedade animável (t.x, t.y, t.scale, t.rot, t.opacity, t.blur, audio.gain, text.size, shape.w, shape.progress, grade.exposure, fx.<id>.<param>, mask.<id>.x…). t em segundos desde o início do clipe.

## Referências avaliadas

- dylantarre/animation-principles (MIT)
- Theatre.js (Apache-2.0)
- anime.js (MIT)

Consultadas ou comparadas durante a pesquisa. Nenhum código delas foi copiado.
