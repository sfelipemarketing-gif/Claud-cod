Você vai continuar a edição de um vídeo no meu computador. Leia tudo antes de começar.

## Objetivo
Editar um vídeo **9:16 (1080x1920), estilo cinematográfico, com filtro de cor que combine, SEM legendas e SEM textos na tela**, de uma **festa surpresa que as famílias fizeram para formandos de Odontologia** (os formandos viraram dentistas). O vídeo deve ter transições, **slow motion nos momentos de emoção**, música, e ser editado **100% no DaVinci Resolve**, incluindo cor e **estabilização feita pelo próprio DaVinci**.

## Onde está o material
- Clipes originais: 50 arquivos da câmera Sony (C1479.MP4 a C1570.MP4, 4K, quase todos gravados na vertical com metadado de rotação; de C1543 em diante são 59,94 fps, ideais para slow motion). Pasta do Google Drive: https://drive.google.com/drive/folders/1VlLNv6WYr_BTiHTCkKDWLFE1A0P_hyKa
  - Se ainda não estiverem no PC, baixe a pasta inteira (ou me peça para baixar pelo navegador) para uma pasta local, por exemplo `Formatura/clipes`.
- Repositório GitHub `sfelipemarketing-gif/Claud-cod`, branch `claude/video-creation-hkmvfq`:
  - `davinci-formatura/Formatura_Dentistas_9x16.fcpxml`: timeline já montada (28 trechos, cerca de 70 s, cortes, slow motion de 50% e fusões). Os caminhos estão como `file:///PASTA_DOS_CLIPES/…`, então troque pelo caminho real da pasta dos clipes ou use Relink no Resolve.
  - `davinci-formatura/Formatura_Cinematic.cube`: LUT do visual (sombras levemente azuladas, pele quente, realces suaves, saturação 0,9).
  - `davinci-formatura/COMO-USAR-NO-DAVINCI.md`: passo a passo manual.
  - `fonte/formatura/edl.py`: lista de cortes (clipe, entrada, duração, velocidade, ato).
  - `videos/formatura-dentistas-previa-sem-musica.mp4`: prévia de referência feita com ffmpeg (os cortes e a cor estão aprovados como referência; a estabilização feita com ffmpeg foi REPROVADA e já foi removida).
- **Música:** a que eu escolhi está no YouTube: https://www.youtube.com/watch?v=xP0z79b16Ns. Use o arquivo de áudio que eu fornecer (MP3/M4A). Se eu ainda não tiver fornecido, pergunte antes de prosseguir com o corte final.

## Estrutura da edição (referência)
1. **Preparação (ritmo, cortes secos):** letras "LUANA JOSIELE" (C1525), cesta com laço (C1530), jaleco bordado "Felipe Gabriel" (C1537), balão "Dra Andressa" (C1539 ~13s), balões ANDRESA (C1541), mural de fotos (C1535), cartinhas (C1557), balão "Parabéns Dr. Felipe Gabriel" (C1539 ~21s).
2. **Chegada:** C1544. Formandas no corredor (~3s, slow), grupo de jaleco vinho entrando (~16,6s), aplausos (~23,6s), Felipe sorrindo (~27s), festa (~33s).
3. **Emoção (slow motion de 50%, fusões suaves):** abraço apertado (C1545 ~3,6s), mãos no rosto (C1545 ~13,2s), abraço do pai (C1554 ~9s), lágrimas lendo a carta (C1563 ~8,9s), abraço da menina (C1560 ~2,4s), abraço sorrindo (C1555 ~1,6s), avó rindo (C1544 ~64s), mãe com a cesta (C1548 ~2,6s).
4. **Celebração:** Felipe rindo no mural (C1566 ~11,6s), jaleco revelado (C1567), beijo no filho (C1544 ~122s), letras de balão (C1570 0,3s e 5,3s), amigas posando (C1569, slow), foto em família no final (C1558, slow) com fade para preto.

## O que fazer no DaVinci Resolve
1. Verifique a versão: **Studio** permite automação por script (`DaVinciResolveScript`, com Preferences → System → General → External scripting = Local). Na **gratuita** não há script externo; nesse caso, me guie passo a passo ou opere pela interface.
2. Crie o projeto "Formatura Dentistas": timeline em 1080x1920, 30 fps, com Image Scaling em "Scale entire image to fit".
3. Importe o FCPXML (File → Import → Timeline), reconecte os clipes e corrija a rotação dos clipes que vierem deitados (Inspector → Transform → Rotation 90/-90).
4. **Estabilização no DaVinci:** em cada clipe, Inspector → Stabilization com Mode Perspective (ou Similarity, se deformar), Camera Lock desligado, Smooth entre 0,35 e 0,5, Strength 0,8 e Zoom ligado, depois Stabilize. Confira clipe a clipe; se algum ficar "flutuando" ou deformado, reduza o Smooth ou desligue a estabilização nele.
5. **Cor:** primeiro balanço e exposição (as paredes brancas estouram; recupere os realces), depois o nó com o LUT `Formatura_Cinematic.cube` (Key Output Gain entre 0,7 e 0,85), pele natural e quente, um pouco de vinheta e Film Grain leve.
6. **Slow motion:** só nos clipes de 59,94 fps, a 50% (Retime → Frame Blend ou Optical Flow, se necessário).
7. **Transições:** cortes secos nas batidas, fusões nos abraços, Dip to Color branco entre as partes e fade para preto no fim.
8. **Música:** coloque na A1, ajuste os cortes nas batidas e alinhe os slow motions com as partes mais emocionantes da música; o áudio original fica mudo (ou bem baixo em algum momento especial). A duração final segue a música (ideal entre 60 e 90 s para Reels).
9. **Exportação:** H.264, 1080x1920, 30 fps, 40 Mb/s. Salve como `Formatura_Dentistas_FINAL.mp4`.

## Regras
- Nada de legendas ou textos na tela.
- Mostre um quadro de cada parte antes de exportar a versão final.
