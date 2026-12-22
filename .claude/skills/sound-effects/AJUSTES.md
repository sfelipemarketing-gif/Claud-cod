# Origem e ajustes

Copiado de https://github.com/Barty-Bart/motion-graphics (pasta `skills/sound-effects`, commit `3d83d987d658601d8a1269eb691622bdcd427335`), licença MIT em `LICENSE`. Código e instruções foram lidos por inteiro antes da instalação.

Mudanças locais:

- O áudio original do vídeo é mantido (na origem era descartado). `--drop-original` volta ao comportamento antigo.
- Efeitos ficam abaixo da voz e a música baixa durante a fala.
- `--music` passou a ser opcional.
- Alvo de -14 LUFS e pico de -1 dBTP, configuráveis com `--target` e `--peak` (na origem, -16 e -4).
- Cortes e movimentos usam transições curtas no lugar do whoosh. A digitação usa um som CC0 incluído, sem baixar nada.
- Taxa de quadros lida sem `eval`; arquivos temporários na pasta do sistema, para funcionar no Windows.
- O script se recusa a gravar por cima do vídeo de origem.
