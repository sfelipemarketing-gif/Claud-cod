---
name: audio-processing
description: Mixagem multipista, EQ, compressor, limitador, reverb, delay, redução de ruído, volume, ducking e loudness.
---
<!-- Gerado por scripts/build-skills.ts. Não edite à mão. -->
# Processamento de áudio

| Campo | Valor |
|---|---|
| **Função** | Mixagem multipista, EQ, compressor, limitador, reverb, delay, redução de ruído, volume, ducking e loudness. |
| **Origem** | Estúdio Felps (código próprio deste repositório) |
| **Repositório** | `studio-felps/` (`engine/audio.ts`, `server/media.ts`, `server/render.ts`) |
| **Licença** | Código do projeto |
| **Instalação** | Já incluída. Requisitos externos no README. |
| **Dependências** | Web Audio do navegador; FFmpeg do sistema (LGPL/GPL conforme a compilação; não é distribuído) |
| **Forma de utilização** | Área Áudio e inspetor → Áudio, ou "abaixe a música durante a fala". |
| **Limitações** | Redução de ruído é espectral (afftdn), sem separação de voz por IA. Detecção de fala é heurística. |

## Integração com o sistema

Comandos do Diretor que usam esta skill, chamados pelo interpretador offline e pela Claude:

- `addMusic` — Coloca música sob toda a edição. Usa mediaId, senão uma música importada pelo usuário, senão a biblioteca original (CC0). crescendo cria automação de volume crescente. A trilha abaixa sozinha durante falas.
- `duckMusic` — Cria automação que reduz a trilha durante falas detectadas nos clipes principais.
- `removeSilence` — Remove pausas dos clipes com fala, fechando os espaços.
- `setVolume` — Ajusta volume em dB. target: musica, voz, efeitos, selecionados ou geral.

## Referências avaliadas

- bbc/audiowaveform (GPL, só referência)
- librosa (ISC)

Consultadas durante a pesquisa. Nenhum código delas foi copiado.
