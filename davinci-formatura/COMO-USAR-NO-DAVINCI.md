# Formatura Dentistas: projeto para o DaVinci Resolve

Neste pacote:
- `Formatura_Dentistas_9x16.fcpxml`: a timeline montada (28 trechos, cerca de 70 s), com cortes, slow motion de 50% nos abraços (clipes de 60 fps) e fusões.
- `Formatura_Cinematic.cube`: o LUT com o visual cinematográfico (sombras levemente azuladas, pele quente, realces suaves).

## 1. Projeto vertical
1. Crie um projeto novo.
2. Em **File → Project Settings → Master Settings**, escolha a resolução **1080 x 1920** (vertical) e **30 fps**.
3. Em **Image Scaling**, marque **Scale entire image to fit**.

## 2. Importar a timeline
1. Coloque os 50 clipes (C1479.MP4 … C1570.MP4) juntos numa pasta.
2. Vá em **File → Import → Timeline…** e escolha `Formatura_Dentistas_9x16.fcpxml`.
3. Deixe marcado **Automatically import source clips into media pool**.
4. Se os clipes aparecerem em vermelho (offline), clique com o botão direito neles no Media Pool, escolha **Relink Selected Clips…** e aponte para a pasta dos clipes.
5. Se algum clipe aparecer deitado, selecione-o e vá em **Inspector → Transform → Rotation Angle**, digitando 90 ou -90.

## 3. Estabilizar (em cada clipe)
1. Na página **Edit**, selecione um clipe e vá em **Inspector → Stabilization**.
2. Ajuste:
   - **Mode:** Perspective (se deformar, use Similarity)
   - **Camera Lock:** desligado
   - **Smooth:** 0.35 a 0.5
   - **Strength:** 0.8
   - **Zoom:** ligado
3. Clique em **Stabilize**.

Para fazer vários de uma vez: estabilize um, copie (Ctrl+C), selecione os outros e use **Paste Attributes** (Alt+V), marcando apenas Stabilization.

## 4. Cor
1. Na página **Color**, dê **Auto Balance** se algum clipe estiver muito estourado (paredes brancas).
2. Clique com o botão direito no nó → **LUTs** e aplique `Formatura_Cinematic.cube`. Para instalar o LUT, copie-o para a pasta de LUTs do Resolve, que se abre em **Project Settings → Color Management → Open LUT Folder**, e depois clique em **Update Lists**.
3. Ajuste fino: baixe a **Key Output Gain** do nó do LUT para 0.7 a 0.85, se quiser um visual mais suave.
4. Grão de filme (opcional): **Effects → Film Grain**, com Grain Size baixo e Opacity em torno de 0.2.

## 5. Transições e música
- As fusões dos abraços já vêm na timeline. Entre as partes, troque por **Dip to Color Dissolve** (branco) ou **Flash**.
- Arraste a música para a trilha A1 e ajuste os cortes nas batidas. O áudio original dos clipes já vem mudo.
- Para exportar, vá na página **Deliver** e use **H.264, 1080x1920, 30 fps**, com qualidade **Restrict to 40000 Kb/s**.
