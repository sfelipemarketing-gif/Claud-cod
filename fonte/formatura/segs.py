import subprocess, sys, os
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(__file__)); from edl import EDL
D = os.path.dirname(os.path.abspath(__file__))
GRADE = ("scale=1080:1920:flags=lanczos,"
         "curves=master='0/0.04 0.2/0.21 0.5/0.54 0.78/0.83 1/0.95',"
         "colorbalance=rs=-0.04:gs=-0.005:bs=0.05:rm=0.02:bm=-0.01:rh=0.05:gh=0.015:bh=-0.04,"
         "eq=saturation=0.9:contrast=1.03,"
         "vignette=angle=PI/6,"
         "noise=alls=5:allf=t")
def job(i):
    c, a, d, sp, act = EDL[i]
    out = f"{D}/seg/s{i:02d}.mp4"
    trf = f"{D}/trf/s{i:02d}.trf"
    base = f"setpts=(PTS-STARTPTS)*{sp},fps=30,scale=1080:1920:flags=lanczos"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a), "-t", str(d), "-i", f"{D}/raw/{c}.MP4", "-an",
                    "-vf", f"{base},vidstabdetect=shakiness=7:accuracy=15:stepsize=6:result={trf}", "-f", "null", "-"], check=True)
    vf = f"{base},vidstabtransform=input={trf}:smoothing=30:optzoom=1:zoomspeed=0.25:interpol=bicubic:crop=black,unsharp=5:5:0.5,{GRADE}"
    cmd = ["ffmpeg", "-v", "error", "-y", "-ss", str(a), "-t", str(d), "-i", f"{D}/raw/{c}.MP4", "-an", "-vf", vf,
           "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", out]
    subprocess.run(cmd, check=True)
    return i
with ThreadPoolExecutor(4) as ex:
    for i in ex.map(job, range(len(EDL))): print("ok", i, flush=True)
