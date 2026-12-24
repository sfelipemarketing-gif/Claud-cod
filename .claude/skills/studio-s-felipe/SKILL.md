---
name: studio-s-felipe
description: Edita vídeos com o Estúdio Felps, o editor do usuário. Use quando digitarem /studio-s-felipe, ou quando enviarem vídeos, fotos, logo ou áudio pedindo para montar, cortar, sonorizar, legendar, colocar título, corrigir cor ou exportar um vídeo.
---

# Studio S Felipe

O usuário manda os arquivos e diz o que quer. Você edita, confere e devolve o vídeo pronto. Responda em português simples. Ele não quer usar terminal: rode tudo você mesmo.

## 1. Preparar o estúdio
Use a pasta `studio-felps` do projeto aberto, se existir. Se não existir, ela está na branch `claude/gallant-bohr-chc8wd` do repositório público `sfelipemarketing-gif/Claud-cod`. Baixe para uma pasta temporária, sem mexer no projeto aberto:

```bash
git clone --depth 1 --branch claude/gallant-bohr-chc8wd https://github.com/sfelipemarketing-gif/Claud-cod.git "${TMPDIR:-/tmp}/estudio-felps"
```

Dentro de `studio-felps`, rode `npm ci --no-audit --no-fund` se faltar `node_modules`. Precisa de Node.js 22.18+, FFmpeg e Chrome, Edge ou Chromium. Se faltar um deles, diga qual e peça autorização antes de instalar. Se este Claude não puder executar comandos (por exemplo, no chat comum), diga isso e oriente a abrir o Claude Code; nunca finja que editou.

## 2. Entender o pedido
- Sem vídeo anexado: peça o vídeo, ou um link do Google Drive aberto para quem tem o link, e o que ele quer.
- Olhe o material antes de editar: extraia quadros com o FFmpeg e veja-os; confira duração, formato e áudio.
- Decida sozinho o que for detalhe. Pergunte só o que muda o resultado, tudo em uma mensagem.
- Textos na tela: exatamente os que ele escreveu. Não invente falas, dados, preços nem acontecimentos.

## 3. Editar
```bash
npm run -s editar -- "a.mp4" "logo.png" --nome "Nome" --pedido "Monte um Reels de 30 segundos com transições suaves, logo no final e faça o sound design"
npm run -s editar -- --comandos
npm run -s editar -- --projeto ID --passos passos.json --saida "final.mp4"
```
- `--pedido` entende frases comuns. Leia a saída: `NÃO ENTENDIDO`, `FALHOU` e `Revisar` precisam ser resolvidos, não ignorados.
- Para precisão, use `--passos` com `[{"cmd": "...", "args": {...}}]`. Consulte `--comandos` para os nomes e parâmetros; os ids saem no fim de cada execução.
- Ajuste sempre o mesmo projeto com `--projeto ID`; uma versão anterior fica guardada.
- Para uma prévia rápida, some `--res 360`. A exportação final pode demorar vários minutos: rode em segundo plano.
- Só sonorizar um vídeo pronto: `npm run -s sonorizar -- entrada.mp4 saida.mp4`. Textos e logos gravados na imagem não são detectados; olhe os quadros e informe os tempos em `soundDesign`.

## Regras do usuário
- Nunca alterar os arquivos originais. A saída é sempre um arquivo novo.
- Som: mix final em torno de -14 LUFS, voz sempre clara, cada efeito no quadro exato. Nada de boing, whoosh ou ding exagerados. Procurar no Openverse primeiro e criar com o Earshot o que faltar, se estiver instalado.
- Só músicas, sons e imagens do usuário ou com licença de uso, registrando origem e licença. Não executar código encontrado na internet sem inspecionar.

## 4. Conferir e entregar
1. Veja quadros do vídeo exportado: começo, cada corte, cada texto e o final. Procure texto cortado, quadro preto e assunto fora do quadro.
2. Meça duração e volume com o FFmpeg (`ebur128`).
3. Corrija o que estiver errado antes de mostrar.
4. Envie o arquivo na conversa e diga, em poucas linhas, o que foi feito, os tempos dos sons e o que ficou de fora. Lembre que você mede o som, mas não o ouve.
5. Ofereça ajustes. Se aprendeu uma preferência dele, salve na memória (o "segundo cérebro").
