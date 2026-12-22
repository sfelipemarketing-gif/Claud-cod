# Formato `.felps`

JSON em UTF-8 com `format`, `version`, `id`, `name`, `settings` (largura, altura, fps, fundo), `media`, `tracks`, `clips`, `markers`, `master` e `presets`. A definição completa e comentada está em `core/model.ts`; `loadProject` valida e completa campos ao abrir.

- `clips[].start` e `dur`: quadros. `clips[].in`: segundos na mídia. `speed`: velocidade constante.
- `clips[].anim`: caminho da propriedade → keyframes `{ f, v, e }`, com `f` relativo ao clipe. Exemplos de caminho: `t.scale`, `grade.exposure`, `fx.<id>.amount`, `mask.<id>.x`, `audio.gain`.
- `clips[].transIn`: transição na entrada do clipe.
- `clips[].tag`: origem (`sfx`, `trilha`, `logo`, `titulo`, `legenda`).
- `media[].license`: licença, origem, endereço e crédito.
- `master.target`: LUFS sugerido na exportação.

A gravação é atômica. O estúdio salva sozinho, guarda versões automáticas e com nome, e cria backups com os originais. Se o servidor cair, as alterações ficam no navegador e voltam depois. Também exporta OpenTimelineIO e SRT.
