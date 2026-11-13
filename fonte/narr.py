import soundfile as sf, numpy as np, json, sys
from kokoro_onnx import Kokoro
D="/tmp/claude-0/-home-user-Claud-cod/3e831de2-a66a-509a-bde2-5c66c9713d7e/scratchpad/"
k=Kokoro(D+"tts/kokoro-v1.0.onnx",D+"tts/voices-v1.0.bin")
lines=[
 (0.35,3.5,"Você sabia que esse óculos consegue gravar o que você está vendo?"),
 (4.3,6.4,"Com uma câmera integrada, você registra momentos sem precisar tirar o celular do bolso."),
 (11.3,6.4,"E o mais interessante: você consegue ouvir músicas e atender chamadas, sem colocar fones nos ouvidos."),
 (18.3,7.3,"E com comandos de voz, você pode pedir ajuda à inteligência artificial e fazer perguntas sobre o que está vendo."),
 (26.15,4.9,"Tudo isso conectado ao seu smartphone, para configurar os recursos e acessar suas gravações."),
 (31.2,4.3,"Agora me diz: isso é só um acessório... ou uma nova forma de viver a tecnologia?"),
]
out=[]
for i,(st,maxd,t) in enumerate(lines):
    sp=1.05
    while True:
        s,sr=k.create(t,voice="pm_alex",speed=sp,lang="pt-br")
        # trim silence
        nz=np.where(np.abs(s)>0.01)[0]; s=s[max(0,nz[0]-200):nz[-1]+2000]
        d=len(s)/sr
        if d<=maxd or sp>=1.4: break
        sp+=0.05
    sf.write(D+f"audio/n{i}.wav",s,sr); out.append(dict(i=i,start=st,dur=round(d,2),speed=round(sp,2)))
    print(out[-1])
json.dump(out,open(D+"audio/narr.json","w"))
