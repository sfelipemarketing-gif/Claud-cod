import subprocess, sys, os, json
sys.path.insert(0, os.path.dirname(__file__)); from edl import EDL
D = os.path.dirname(os.path.abspath(__file__)); out = sys.argv[1]; audio = sys.argv[2] if len(sys.argv) > 2 else None
durs = [d * sp for (_, _, d, sp, _) in EDL]
inputs, fc = [], []
for i in range(len(EDL)): inputs += ["-i", f"{D}/seg/s{i:02d}.mp4"]
prev, t = "[0:v]", durs[0]
for i in range(1, len(EDL)):
    a0, a1 = EDL[i - 1][4], EDL[i][4]
    if a1 != a0: tr, td = ("fadewhite", 0.35) if a1 != 4 else ("fadewhite", 0.3)
    elif a1 == 3: tr, td = ("fade", 0.45)
    else: tr, td = ("fade", 0.067)
    t -= td
    fc.append(f"{prev}[{i}:v]xfade=transition={tr}:duration={td}:offset={t:.3f}[x{i}]"); prev = f"[x{i}]"; t += durs[i]
total = t
fc.append(f"{prev}fade=t=in:st=0:d=0.6,fade=t=out:st={total-1.4:.3f}:d=1.4,format=yuv420p[v]")
cmd = ["ffmpeg", "-v", "error", "-y"] + inputs
if audio: cmd += ["-i", audio]
cmd += ["-filter_complex", ";".join(fc), "-map", "[v]"]
if audio: cmd += ["-map", f"{len(EDL)}:a", "-af", f"afade=t=out:st={total-2.5:.3f}:d=2.5", "-c:a", "aac", "-b:a", "256k", "-shortest"]
cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", "21", "-movflags", "+faststart", "-r", "30", out]
subprocess.run(cmd, check=True); print("total", round(total, 2))
