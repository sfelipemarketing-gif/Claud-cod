# Pesquisa de ferramentas

Nenhum código de terceiros foi copiado. As decisões consideram licença, manutenção e risco.

## Não usados por causa da licença

| Projeto | Motivo |
|---|---|
| [Remotion](https://www.remotion.dev/docs/license) | [Licença](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md) gratuita só para pessoas e empresas pequenas |
| [GSAP](https://gsap.com/community/standard-license/) | Restringe ferramentas visuais concorrentes. Lido por resultado de busca, não na página |
| `remotion-dev/skills` | Sem licença declarada |
| `calesthio/OpenMontage` | AGPL-3.0 |
| pedalboard, ffmpeg-static, @ffmpeg/core | GPL na distribuição |

## Consultados como referência

`kajisho5/ffmpeg-skill`, `LottieFiles/motion-design-skill`, `iart-ai/motion-skills`, `charlie947/motion-graphics-skills`, `digitalsamba/claude-code-video-toolkit`, `dylantarre/animation-principles`, OpenCut, openreel-video e omniclip, todos MIT.

## Sound design

| Projeto | Situação |
|---|---|
| [Earshot](https://github.com/Leonxlnx/earshot) (MIT) | **Integrado** como programa externo opcional (`server/earshot.ts`), na versão `613c867`, revisada antes de instalar: sem envio de dados, sem shell, sons derivados de gravações CC0. Skill em `.claude/skills/earshot` |
| [Sound Effects, de Barty-Bart/motion-graphics](https://github.com/Barty-Bart/motion-graphics) (MIT, sons CC0) | **Instalada** em `.claude/skills/sound-effects`, depois de lida por inteiro. Foi ajustada para manter a voz original e mixar em -14 LUFS; ver `AJUSTES.md` na pasta. É uma skill do Claude Code, separada do botão Sonorizar do estúdio |
| [Openverse](https://openverse.org) | Integrado em `server/openverse.ts`. Busca e download testados com o serviço real em 22/12/2026 (um som CC0); a escolha automática, com servidor simulado, porque o limite diário sem chave se esgotou |

As três ferramentas são as indicadas na legenda do [Reel de @gustagoat.ai](https://www.instagram.com/reel/DfaE74_DfWr/): criar em código o som que não existe, colocar cada som no quadro do momento e buscar em acervo aberto. Só a legenda foi lida; o vídeo não foi assistido.

FFmpeg: ver [aspectos legais](https://www.ffmpeg.org/legal.html).
