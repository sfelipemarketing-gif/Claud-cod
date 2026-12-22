# Arquitetura

| Pasta | Responsabilidade |
|---|---|
| `core/` | Modelo do projeto, operações da timeline, animação, comandos da IA, sound design. Sem navegador e sem Node: serve à interface, à IA, ao render e à linha de comando |
| `engine/` | Compositor WebGL2, player e mixagem Web Audio |
| `server/` | Mídia, análise, projetos, fila de tarefas, render, IA, biblioteca e Openverse |
| `ui/` | Interface React |
| `skills/` | Uma pasta por ferramenta, com origem, licença, uso e limites |

**Um só compositor.** O monitor e a exportação usam o mesmo código de imagem, em ponto flutuante de 16 bits. O monitor lê proxies leves; a exportação abre um Chrome invisível, recebe os quadros exatos dos originais decodificados pelo FFmpeg e devolve cada quadro pronto para codificar. O render não depende da interface e continua com ela fechada.

**Tempo.** A timeline usa quadros inteiros. O ponto de entrada na mídia é em segundos.

**Um só caminho de edição.** Interface, assistente e linha de comando chamam `core/ops.ts`. O assistente trabalha em uma cópia e aplica tudo como um único passo de desfazer.

**Assistente em duas camadas.** `core/director.ts` interpreta português sem internet. Com chave, a Claude usa as mesmas funções (`core/agent.ts`), com a chave guardada no servidor.

**Sound design** (`core/sound.ts`). Momentos → prioridade e espaçamento → som → pico do som medido → alinhamento ao quadro → ganho relativo à energia da voz e da música naquele instante.

## Desempenho

Proxies, miniaturas e formas de onda são gerados em segundo plano, com fila, limite de processos, cancelamento e retomada. O áudio é lido em trechos.

## Segurança

- Servidor só em `127.0.0.1`, com verificação de Host e Origin.
- FFmpeg chamado sem shell e com lista restrita de protocolos. Listas de reprodução e arquivos disfarçados são recusados pelo conteúdo.
- SVG importado nunca executa scripts.
- A chave da API nunca volta à interface.
- Openverse: o navegador envia só um id; o servidor aceita apenas CC0, domínio público e CC BY, exige HTTPS e endereço público, limita a 30 MB e valida o áudio.
- Excluir manda para a pasta `lixeira`.

## Aplicativo de mesa

Interface e servidor já são separados, o que permite embalar com Tauri depois. Ainda não foi feito.
