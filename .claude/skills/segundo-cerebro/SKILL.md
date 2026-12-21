---
name: segundo-cerebro
description: Consulta e atualiza o "segundo cérebro" do usuário (a memória persistente do Claude) — lê o que já foi aprendido antes e salva tudo o que foi aprendido na sessão atual. Use sempre que o usuário digitar /segundo-cerebro, falar em "segundo cérebro", "segundo celebro", "salva o que aprendeu", "passa pro segundo cérebro", "lembra disso", "atualiza a memória", "o que você já sabe sobre mim/o projeto", e também no início e no fim de qualquer projeto ou tarefa longa, mesmo que ele não peça explicitamente.
---

# Segundo cérebro

O usuário chama a memória persistente do Claude de **segundo cérebro**. Para ele, é obrigatório que:

1. todo projeto (no Claude e no Claude Code) **consulte** o segundo cérebro antes de trabalhar, para não precisar repetir contexto;
2. **tudo o que for aprendido** seja passado para o segundo cérebro, toda vez.

Sem isso, cada sessão começa do zero e o usuário perde tempo explicando tudo de novo. Esta skill existe para fazer esse ciclo de forma completa e consistente.

## Quais ferramentas usar

Use a memória que estiver disponível na sessão:

- **Claude Code:** ferramentas `memory_list`, `memory_read`, `memory_write`, `memory_str_replace`, `memory_append` (servidor "memory"). Cada memória é um arquivo `.md` com cabeçalho (`name`, `description`, `type`, `scope`) e um fato por memória.
- **Claude.ai (chat):** a memória do próprio Claude (ferramentas de memória do chat, se existirem).
- Se nenhuma ferramenta de memória estiver disponível, diga isso em uma linha e ofereça escrever um resumo em um arquivo (ex.: `SEGUNDO_CEREBRO.md` no projeto) para o usuário guardar.

## Passo 1 — Ler (consultar)

1. Liste todas as memórias (com prévia) e leia as que tiverem relação com a tarefa ou o projeto atual.
2. Aplique o que estiver lá: preferências, regras e decisões do usuário valem como instruções dele.
3. Se alguma memória contradiz o que você vê agora no código/projeto, confie no que vê e corrija a memória.

## Passo 2 — Coletar o que foi aprendido

Revise a conversa e o trabalho feito e separe o que vale guardar:

- **Sobre o usuário** (`user`): papel, empresa, como gosta de trabalhar, nível técnico, idioma.
- **Regras e correções dele** (`feedback`): "faça assim", "nunca faça aquilo", o que ele aprovou.
- **Projeto** (`project`): objetivo, prazos (sempre com data absoluta, ex.: 2026-12-21), decisões tomadas e o porquê, próximos passos combinados — o que o código e o git não mostram.
- **Referências** (`reference`): links, painéis, contas, onde as coisas ficam (nunca senhas ou chaves).

Não guarde: o que já está no código, no README ou no histórico do git; detalhes que só importam a esta conversa; senhas, tokens ou dados sensíveis.

## Passo 3 — Salvar

- Antes de criar, verifique se já existe uma memória sobre o assunto e **atualize-a** em vez de duplicar.
- Uma memória = um fato. Para `feedback` e `project`, inclua as linhas **Why:** e **How to apply:**.
- Escreva em português, de forma curta e clara.
- Não peça confirmação para salvar: o usuário já autorizou isso de forma permanente.

## Passo 4 — Avisar o usuário

Termine com um resumo curto, em português simples, por exemplo:

> Segundo cérebro atualizado:
> - Li 3 memórias (regra do segundo cérebro, projeto X, preferência Y).
> - Salvei 2 novas: …
> - Atualizei 1: …

Se alguma memória não pôde ser salva, diga qual e por quê. Se a memória da sessão só alcança este projeto/repositório, lembre o usuário disso em uma linha.
