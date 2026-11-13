import json, numpy as np, soundfile as sf
D="/tmp/claude-0/-home-user-Claud-cod/3e831de2-a66a-509a-bde2-5c66c9713d7e/scratchpad/"
meta=json.load(open(D+"audio/narr.json")); sr=24000; tot=np.zeros(int(37*sr))
for m in meta:
    s,_=sf.read(D+f"audio/n{m['i']}.wav"); a=int(m['start']*sr); tot[a:a+len(s)]+=s
fr=sr//30; env=[float(np.sqrt(np.mean(tot[i*fr:(i+1)*fr]**2))) for i in range(36*30)]
mx=max(env); env=[round(min(1,e/mx*1.3),3) for e in env]
json.dump(env,open(D+"web/env.json","w")); json.dump(meta,open(D+"web/narr.json","w")); print("ok")
