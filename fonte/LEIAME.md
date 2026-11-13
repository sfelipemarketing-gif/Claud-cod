# Vídeo "Ray-Ban Meta explicado" — código-fonte

Vídeo 100% gerado por código: cena 3D em Three.js (renderizada quadro a quadro no Chromium),
tipografia/HUD em Canvas 2D, trilha e efeitos sintetizados em Python, narração por TTS offline (Kokoro, voz pm_alex).

1. `python3 narr.py` → narração (requer kokoro-v1.0.onnx e voices-v1.0.bin em `tts/`)
2. `python3 env.py` → envelope da voz para animar a interface de IA
3. `cd web && npm i && python3 -m http.server 8765`
4. `node render.js <pasta_quadros> 0 1080 1` → 1080 quadros JPG (1080x1920, 30 fps)
5. `python3 audio.py` → mixagens com e sem voz
6. ffmpeg: quadros + áudio → MP4 (H.264, AAC, -14 LUFS)
