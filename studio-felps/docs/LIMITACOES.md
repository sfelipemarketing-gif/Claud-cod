# Limitações conhecidas

## Ainda não existe
- Velocidade variável dentro do clipe (há velocidade constante, reverso e quadro congelado) e sequências aninhadas.
- Aplicativo instalável; hoje abre no navegador.
- Importação direta de HEIC garantida: depende do seu FFmpeg.

## Funciona com ressalvas
- **Sound design**: textos e logo que já vêm gravados na imagem de um vídeo pronto não são reconhecidos, só cortes e viradas. Viradas são medidas pela energia do áudio, não pelo sentido da fala. Ouça e ajuste.
- **Reenquadramento e detecção de fala** são heurísticos.
- **Profundidade de campo** é simulada. Cor em Rec.709; HDR vira SDR.
- Um render por vez. Sem placa de vídeo, 6 segundos em 1080×1920 levaram cerca de 90 segundos no ambiente de teste.

- **Earshot**: entende descrições em inglês (e alemão). A primeira criação leva alguns segundos. A escuta por IA (1,1 GB de modelos) não foi instalada.

## Não testado
- Escolha automática de sons no Openverse real (busca e download avulsos funcionaram; o limite diário sem chave acabou) e uso com chave do Openverse.
- Claude com chave real, transcrição e codificação por placa de vídeo: sem acesso no ambiente de desenvolvimento.
- Windows e macOS: os testes rodaram em Linux.
- Arquivos muito grandes (vários GB).

O modelo padrão da Claude exige retenção de 30 dias dos dados pela Anthropic.
