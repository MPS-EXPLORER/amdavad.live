import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR = 48000; T = 42.6; N = int(SR*T)
rng = np.random.default_rng(7)
t = np.arange(N)/SR
L = np.zeros(N); R = np.zeros(N)
def hz(m): return 440*2**((m-69)/12)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
cuts = [0,3.5,7,10.5,14,17.17,20.34,23.84,27.34,30.51,34.01,37.51]
# chord per shot (D dorian / kafi colour)
chords = [[50,57,62,65],[46,53,58,62],[48,55,60,64],[45,52,57,60],
          [50,57,62,65],[46,53,58,62],[43,50,55,58],[45,52,57,61],
          [50,57,62,65],[48,55,60,64],[46,53,58,62],[50,57,62,66]]
def env_seg(a, b, att=1.2, rel=1.4):
    e = np.zeros(N); i0, i1 = int(a*SR), min(N, int(b*SR))
    n = i1-i0; x = np.arange(n)/SR
    e[i0:i1] = np.minimum(1, x/att) * np.minimum(1, (b-a-x)/rel).clip(0)
    return e
# pad: detuned saws, low-passed
for k, c in enumerate(chords):
    a = cuts[k]-0.6 if k else 0; b = (cuts[k+1] if k+1 < len(cuts) else 42.6)+0.9
    e = env_seg(max(0,a), min(T,b))
    i0, i1 = int(max(0,a)*SR), int(min(T,b)*SR)
    seg = t[i0:i1]
    for m in c:
        for d, pan in ((-0.07, .3), (0.07, .7)):
            f = hz(m+d)
            s = 2*((seg*f) % 1)-1
            L[i0:i1] += s*e[i0:i1]*(1-pan)*.05; R[i0:i1] += s*e[i0:i1]*pan*.05
L = lp(L, 1400); R = lp(R, 1400)
# drone D2 + A2 (tanpura feel)
dr = (np.sin(2*np.pi*hz(38)*t) + .5*np.sin(2*np.pi*hz(45)*t) + .25*np.sin(2*np.pi*hz(50)*t))
dr *= (.7+.3*np.sin(2*np.pi*.11*t)) * np.minimum(1, t/3) * .09
L += dr; R += dr
# santoor-like plucks (Karplus-Strong)
def pluck(f, dur=1.6):
    n = int(dur*SR); p = max(2, int(SR/f)); buf = lp(rng.uniform(-1, 1, p*4), 3500)[-p:]*2; out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]; buf[i % p] = .5*(buf[i % p] + buf[(i+1) % p])*.996
    return out*np.exp(-np.arange(n)/SR*2.2)
scale = [62,64,65,67,69,71,72,74,76,77,79,81]
cache = {}
step = 0.2917
pat = [0,4,7,4, 9,7,4,2, 0,4,7,11, 9,7,4,7]
pos = 3.5; j = 0
while pos < 37.4:
    k = max(i for i, c in enumerate(cuts) if c <= pos)
    root = chords[k][2]
    m = root + [0,2,3,5,7,9,10,12,14,15][pat[j % 16] % 10] + (12 if pat[j % 16] >= 10 else 0)
    if m not in cache: cache[m] = pluck(hz(m))
    p = cache[m]; i0 = int(pos*SR); n = min(len(p), N-i0)
    vel = (.55 if j % 4 == 0 else .3) * min(1, (pos-3.5)/2.5)
    pan = .5+.3*np.sin(j*.7)
    L[i0:i0+n] += p[:n]*vel*(1-pan)*.35; R[i0:i0+n] += p[:n]*vel*pan*.35
    pos += step; j += 1
# low boom on each cut + big hit on end card
def boom(at, g=1.0, f0=70):
    n = int(1.8*SR); x = np.arange(n)/SR
    s = np.sin(2*np.pi*(f0*x + 40*(1-np.exp(-x*18))/18)) * np.exp(-x*3.2)
    s += lp(rng.normal(0, 1, n), 300)*np.exp(-x*14)*.4
    i0 = int(at*SR); m = min(n, N-i0)
    L[i0:i0+m] += s[:m]*g*.5; R[i0:i0+m] += s[:m]*g*.5
for c in cuts[1:]: boom(c, .55)
boom(38.11, 1.3, 55)
# riser into end card
i0, i1 = int(35.8*SR), int(38.11*SR); x = np.linspace(0, 1, i1-i0)
nz = rng.normal(0, 1, i1-i0); nz = lp(hp(nz, 1500), 6000)*x**3*.05
L[i0:i1] += nz; R[i0:i1] += nz
# simple reverb
ir_n = int(2.6*SR); ir = rng.normal(0, 1, ir_n)*np.exp(-np.arange(ir_n)/SR*2.4); ir = lp(ir, 5000)
ir /= np.sqrt((ir**2).sum())
L = L + .35*fftconvolve(L, ir)[:N]; R = R + .35*fftconvolve(R, ir[::-1].copy() if False else np.roll(ir, 37))[:N]
fade = np.ones(N); fi = int(1.5*SR); fade[-fi:] = np.linspace(1, 0, fi)**1.5
L *= fade; R *= fade
st = np.stack([L, R], 1); st /= np.abs(st).max()*1.05
wavfile.write('/tmp/claude-0/s/281097845495/scratchpad/music/bed.wav', SR, (st*32767).astype(np.int16))
print('ok')
