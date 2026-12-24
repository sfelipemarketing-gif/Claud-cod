# ESTÚDIO FELPS

> Você descreve o que deseja criar. O Estúdio Felps transforma sua ideia em uma produção audiovisual editável, profissional e pronta para renderização.

Editor de vídeo, motion design, áudio e cor que roda no seu computador, com um assistente em português. Tudo o que o assistente faz vira clipes, keyframes e efeitos editáveis à mão. Seus arquivos originais nunca são alterados.

## Instalar

**No Windows:** extraia o ZIP e dê dois cliques em **Abrir Estudio Felps.bat**. Ele confere o que falta, pergunta antes de instalar, prepara o estúdio na primeira vez e abre o navegador. Em qualquer sistema, também dá para fazer à mão:

1. **Node.js 22.18 ou mais novo**: https://nodejs.org
2. **FFmpeg** no sistema: Windows `winget install Gyan.FFmpeg`, macOS `brew install ffmpeg`, Ubuntu `sudo apt install ffmpeg`
3. **Chrome, Edge ou Chromium** (usado para editar e para exportar)

Depois, dentro de `studio-felps`:

```bash
npm install
```

```bash
npm start
```

Abra http://localhost:4680.

## Usar

- **Edição inteligente**: escreva, por exemplo, "Monte um Reels de 30 segundos com transições suaves, trilha crescente e o logo no final". O assistente mostra o que fez, e um só Ctrl Z desfaz tudo.
- **Edição manual**: bibliotecas à esquerda, monitor no centro, propriedades à direita, timeline embaixo. As áreas Motion, Cor, Áudio e Exportar trocam as ferramentas. Tecla `?` mostra os atalhos.
- **Claude (opcional)**: engrenagem do Assistente → chave da API da Anthropic. O uso é cobrado na sua conta. A chave fica no servidor local. Ela também pode vir da variável `ANTHROPIC_API_KEY`.

## Sound design

Na aba **Sons → Sonorizar**, ou pedindo "faça o sound design do vídeo". Ele encontra cortes (inclusive dentro de um vídeo pronto), transições, textos, logo e viradas de energia; põe o pico de cada som no quadro do evento; ajusta o volume em relação à voz e à música; e deixa a exportação em −14 LUFS. Direto pelo terminal:

```bash
npm run sonorizar -- video.mp4 video-sonorizado.mp4
```

Opções: `--openverse` (busca no acervo aberto e cria com o Earshot o que não achar), `--earshot` (cria todos em código), `--discreto`, `--marcante`, `--musica trilha.wav`.

Para criar sons em código, instale o [Earshot](https://github.com/Leonxlnx/earshot) uma vez (Python 3.10+ e Git, cerca de 350 MB). Depois, use também a aba **Sons → Criar**:

```bash
npm run instalar-earshot
```

No Claude Code, a skill `sound-effects` (em `.claude/skills`) faz o mesmo com sons gravados reais e gera um relatório para ouvir e trocar cada som. Precisa de Python 3.10+; ela cria o próprio ambiente na primeira vez.

O Openverse permite poucas buscas por dia sem chave (10 no teste feito em 22/12/2026). As buscas repetidas vêm do seu disco. Para mais, [registre um aplicativo gratuito](https://api.openverse.org/v1/#tag/auth) e defina `OPENVERSE_CLIENT_ID` e `OPENVERSE_CLIENT_SECRET` antes de abrir o estúdio.

## Outros comandos

| Comando | Para quê |
|---|---|
| `npm run dev` | Desenvolvimento, com recarga automática |
| `npm run editar -- a.mp4 b.mp4 --pedido "..." --saida final.mp4` | Editar por texto, sem abrir a interface (`--comandos` lista tudo) |
| `npm run render -- projeto.felps saida.mp4` | Exportar sem abrir a interface |
| `npm test` | Testes de motor, render, IA, som e segurança |
| `npm run test:e2e` | Teste completo no navegador |
| `npm run skills` | Regerar o catálogo de ferramentas |

Os dados ficam em `studio-felps/dados` (mude com `FELPS_DIR`); a porta, com `PORT`.

Documentação: [arquitetura](docs/ARQUITETURA.md), [formato do projeto](docs/FORMATO-PROJETO.md), [pesquisa](docs/PESQUISA.md), [licenças](docs/LICENCAS.md), [limitações](docs/LIMITACOES.md), [skills](skills/).
