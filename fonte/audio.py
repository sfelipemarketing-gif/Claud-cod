import numpy as np, soundfile as sf, json
from scipy import signal
D = "/tmp/claude-0/-home-user-Claud-cod/3e831de2-a66a-509a-bde2-5c66c9713d7e/scratchpad/"
SR = 48000; DUR = 36.0; N = int(SR * DUR)
rng = np.random.default_rng(3)
tt = lambda d: np.arange(int(d * SR)) / SR

def place(buf, x, t, g=1.0, pan=0.0):
    i = int(t * SR); x = x * g
    if x.ndim == 1: x = np.stack([x * np.sqrt(0.5 * (1 - pan)), x * np.sqrt(0.5 * (1 + pan))], 1) * np.sqrt(2)
    j = min(N, i + len(x)); buf[i:j] += x[:j - i]

def lp(x, f, o=2): b, a = signal.butter(o, f / (SR / 2), 'low'); return signal.lfilter(b, a, x, axis=0)
def hp(x, f, o=2): b, a = signal.butter(o, f / (SR / 2), 'high'); return signal.lfilter(b, a, x, axis=0)
def bp(x, f1, f2, o=2): b, a = signal.butter(o, [f1 / (SR / 2), f2 / (SR / 2)], 'band'); return signal.lfilter(b, a, x, axis=0)
def env(n, a, d): e = np.ones(n); na = max(1, int(a * SR)); e[:na] = np.linspace(0, 1, na); e *= np.exp(-np.arange(n) / SR / d) if d else 1; return e
def sweep_filter(x, f0, f1):  # time-varying lowpass (chunked)
    out = np.zeros_like(x); C = 1024; zi = None
    for k in range(0, len(x), C):
        f = f0 * (f1 / f0) ** (k / len(x)); b, a = signal.butter(2, min(f, SR / 2.2) / (SR / 2), 'low')
        if zi is None: zi = signal.lfilter_zi(b, a) * 0
        out[k:k + C], zi = signal.lfilter(b, a, x[k:k + C], zi=zi)
    return out

# ---------- SFX ----------
def impact(d=2.5, big=1.0):
    t = tt(d); f = 55 * np.exp(-t * 3) + 32
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.0)
    crack = lp(rng.standard_normal(len(t)), 3500) * np.exp(-t * 18)
    body = lp(rng.standard_normal(len(t)), 400) * np.exp(-t * 4) * 0.6
    return (sub * 1.0 + crack * 0.5 * big + body * 0.5) * 0.9
def whoosh(d=0.7, up=True):
    t = tt(d); n = rng.standard_normal(len(t))
    x = sweep_filter(n, 300 if up else 6000, 6000 if up else 300)
    e = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2
    return hp(x, 150) * e * 0.9
def click(f=2400, d=0.06):
    t = tt(d); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 90) + hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 300) * 0.5) * 0.6
def blip(f=1200, d=0.12, g=0.4):
    t = tt(d); return np.sin(2 * np.pi * f * t) * env(len(t), 0.003, 0.03) * g
def shutter():
    a = hp(rng.standard_normal(int(0.05 * SR)), 1500) * np.exp(-tt(0.05) * 80)
    b = hp(rng.standard_normal(int(0.08 * SR)), 900) * np.exp(-tt(0.08) * 50)
    x = np.zeros(int(0.2 * SR)); x[:len(a)] += a; x[int(0.07 * SR):int(0.07 * SR) + len(b)] += b * 0.8
    return x * 0.8
def chime(freqs, step=0.07, d=1.2, g=0.3):
    x = np.zeros(int((step * len(freqs) + d) * SR))
    for i, f in enumerate(freqs):
        t = tt(d); s = (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 2 * f * t)) * env(len(t), 0.004, 0.35)
        k = int(i * step * SR); x[k:k + len(s)] += s
    return x * g
def sonar(f=420, d=1.0):
    t = tt(d); return np.sin(2 * np.pi * f * t + 3 * np.sin(2 * np.pi * 3 * t)) * env(len(t), 0.02, 0.25) * 0.25
def riser(d=1.0):
    t = tt(d); n = sweep_filter(rng.standard_normal(len(t)), 200, 9000)
    tone = np.sin(2 * np.pi * np.cumsum(200 + 900 * (t / d) ** 2) / SR) * 0.15
    return (hp(n, 200) * 0.5 + tone) * (t / d) ** 2
def scan(d=1.2):
    t = tt(d); n = bp(rng.standard_normal(len(t)), 2000, 7000)
    return n * (0.5 + 0.5 * np.sin(2 * np.pi * 22 * t)) * np.sin(np.pi * t / d) * 0.25
def proc_blips(d=1.5, seed=1):
    r = np.random.default_rng(seed); x = np.zeros(int(d * SR)); k = 0
    while k < d - 0.1:
        b = blip(r.choice([1800, 2200, 2600, 3100]), 0.05, 0.12); i = int(k * SR); x[i:i + len(b)] += b; k += r.uniform(0.06, 0.16)
    return x

sfx = np.zeros((N, 2))
place(sfx, impact(3.0), 0.10, 1.0)
place(sfx, click(3000), 0.84, 0.7); place(sfx, click(2200), 0.45, 0.4)
place(sfx, whoosh(0.9), 2.2, 0.6, 0.2)
place(sfx, click(2600), 2.92, 0.6); place(sfx, blip(1600, 0.1, 0.25), 3.0, 1)
for c in [4, 11, 18, 26, 31]:
    place(sfx, whoosh(0.75), c - 0.45, 0.85, -0.2)
place(sfx, impact(1.2, 0.4), 4.45, 0.35)
place(sfx, click(1800), 7.75, 0.5); place(sfx, click(2600), 7.95, 0.5)
place(sfx, chime([880, 1320], 0.08, 0.6, 0.18), 8.0)
place(sfx, whoosh(0.5), 8.0, 0.5)
place(sfx, shutter(), 8.95, 1.0)
place(sfx, blip(1046, 0.12, 0.35), 9.62); place(sfx, blip(1568, 0.18, 0.35), 9.75)
k = 11.6
while k < 17.6: place(sfx, sonar(380, 1.2), k, 0.8, -0.3); k += 1.333
for k in np.arange(11.9, 17.4, 0.666): place(sfx, blip(660, 0.25, 0.06), k, 1, 0.3)
place(sfx, chime([1046], 0.05, 0.4, 0.15), 13.6); place(sfx, chime([1318], 0.05, 0.4, 0.15), 14.6)
place(sfx, chime([523, 784, 1046, 1568, 2093], 0.06, 1.4, 0.22), 18.12)
place(sfx, riser(0.4) * 0.6, 17.75)
place(sfx, proc_blips(1.6, 2), 19.0, 0.8)
place(sfx, scan(1.25), 21.4)
place(sfx, chime([1568, 2093], 0.07, 0.6, 0.2), 22.4)
place(sfx, blip(900, 0.08, 0.3), 22.0); place(sfx, blip(1200, 0.08, 0.3), 23.1)
for k in np.arange(23.25, 24.0, 0.055): place(sfx, click(3800, 0.02), k, 0.25)
place(sfx, chime([1046, 1318, 1568], 0.06, 0.9, 0.18), 24.05)
place(sfx, whoosh(0.6), 26.0, 0.5, 0.3)
place(sfx, blip(1318, 0.12, 0.3), 26.6); place(sfx, blip(1760, 0.2, 0.3), 26.72)
for i in range(9): place(sfx, blip(2000 + i * 120, 0.06, 0.18), 27.3 + i * 0.32 + 0.75)
k = 26.5
while k < 30.5: place(sfx, sonar(700, 0.6) * 0.6, k, 1, 0.2); k += 0.91
place(sfx, chime([1046, 1568, 2093], 0.05, 1.0, 0.18), 30.15)
place(sfx, riser(1.1), 30.0, 0.8)
place(sfx, impact(4.5, 1.2), 31.42, 1.1)
place(sfx, chime([440, 660, 880], 0.0, 3.5, 0.08), 31.42)

# ---------- MUSIC ----------
mus = np.zeros((N, 2)); BPM = 120; beat = 60 / BPM
chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]  # Am F C G (midi)
m2f = lambda m: 440 * 2 ** ((m - 69) / 12)
def saw(f, t): return 2 * ((f * t) % 1) - 1
# pad
for bar in range(int(DUR / (4 * beat)) + 1):
    t0 = bar * 4 * beat; ch = chords[bar % 4]; t = tt(4 * beat + 0.6)
    x = sum(saw(m2f(m) * (1 + d), t) for m in ch for d in (-0.004, 0.004)) / 6
    x = lp(x, 900) * np.clip(np.minimum(t / 0.4, (4 * beat + 0.6 - t) / 0.6), 0, 1)
    place(mus, x, t0, 0.22, 0.0)
# bass pulses from 4s, filter opening
for i in range(int((31 - 4) / (beat / 2))):
    tm = 4 + i * beat / 2; bar = int(tm / (4 * beat)); root = chords[bar % 4][0] - 24
    t = tt(beat / 2); f = m2f(root)
    x = (saw(f, t) * 0.6 + np.sin(2 * np.pi * f * t)) * env(len(t), 0.003, 0.12)
    cut = 250 + 1600 * ((tm - 4) / 27) ** 1.5
    place(mus, lp(x, cut), tm, 0.35)
# kick from 11
for i in range(int((31 - 11) / beat)):
    tm = 11 + i * beat; t = tt(0.35); f = 45 + 90 * np.exp(-t * 35)
    place(mus, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9), tm, 0.55)
# hats from 18 (offbeat), claps from 26
for i in range(int((31 - 18) / beat)):
    tm = 18 + i * beat + beat / 2; t = tt(0.06)
    place(mus, hp(rng.standard_normal(len(t)), 7000) * np.exp(-t * 70), tm, 0.18, 0.3)
for i in range(int((31 - 26) / beat)):
    if i % 2 == 1:
        t = tt(0.25); place(mus, bp(rng.standard_normal(len(t)), 900, 3500) * np.exp(-t * 18), 26 + i * beat, 0.22, -0.2)
# arp from 18
for i in range(int((31 - 18) / (beat / 4))):
    tm = 18 + i * beat / 4; bar = int(tm / (4 * beat)); ch = chords[bar % 4]
    m = ch[i % 3] + 12 * (1 + (i // 3) % 2); t = tt(0.12)
    x = np.sign(np.sin(2 * np.pi * m2f(m) * t)) * env(len(t), 0.002, 0.04)
    place(mus, lp(x, 2500), tm, 0.07, 0.4 * np.sin(i))
# ending: pad swell then fade
fade = np.ones(N); i0, i1 = int(34.0 * SR), int(36 * SR); fade[i0:i1] = np.linspace(1, 0, i1 - i0) ** 2
mus *= fade[:, None]

# reverb
ir_t = tt(1.8); ir = rng.standard_normal((len(ir_t), 2)) * np.exp(-ir_t * 3.2)[:, None]; ir = lp(ir, 5000); ir /= np.abs(ir).sum(0) ** 0.5 * 4
def rev(x, wet):
    y = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[:N] for c in range(2)], 1); return x + y * wet

# narration
meta = json.load(open(D + "audio/narr.json")); voc = np.zeros(N)
for m in meta:
    s, sr = sf.read(D + f"audio/n{m['i']}.wav")
    s = signal.resample_poly(s, SR, sr)
    i = int(m['start'] * SR); voc[i:i + len(s)] += s[:N - i]
voc = hp(voc, 80)
# light presence EQ + compression-ish
voc = voc + 0.25 * bp(voc, 2500, 6000)
voc = np.tanh(voc / np.max(np.abs(voc)) * 1.6) / np.tanh(1.6)
vst = np.stack([voc, voc], 1); vst = rev(vst, 0.06)

# ducking
e = np.abs(voc); e = lp(e, 6); e = e / e.max(); duck = 1 - 0.55 * np.clip(e * 3, 0, 1)

def norm(x, peak=0.95): return x / np.max(np.abs(x)) * peak
music = rev(mus, 0.25); fx = rev(sfx, 0.35)
music_n = music / np.max(np.abs(music)); fx_n = fx / np.max(np.abs(fx))
with_voice = vst * 0.9 + music_n[:] * 0.20 * duck[:, None] + fx_n * 0.55 * (0.75 + 0.25 * duck[:, None])
no_voice = music_n * 0.30 + fx_n * 0.6
end = np.ones(N); end[int(35.6 * SR):] = np.linspace(1, 0, N - int(35.6 * SR))
for name, x in [("mix_voice", with_voice), ("mix_novoice", no_voice)]:
    x = x * end[:, None]; x = np.tanh(x * 1.1) ; sf.write(D + f"audio/{name}.wav", norm(x, 0.92), SR)
print("ok")
