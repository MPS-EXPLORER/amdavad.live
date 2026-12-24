import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
# Manjha Mafia reel bed: playful Uttarayan groove, tense tail, comic stops on the punchlines
SR = 48000; T = 88.6; N = int(SR*T)
rng = np.random.default_rng(7)
t = np.arange(N)/SR
L = np.zeros(N); R = np.zeros(N)
def hz(m): return 440*2**((m-69)/12)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, a, b): return sosfilt(butter(2, [a, b], 'band', fs=SR, output='sos'), x)
def add(sig, at, g=1.0, pan=.5):
    i0 = int(at*SR); n = min(len(sig), N-i0)
    if n <= 0 or i0 < 0: return
    L[i0:i0+n] += sig[:n]*g*(1-pan); R[i0:i0+n] += sig[:n]*g*pan
BEAT = 0.6  # 100 bpm
# sections (start, end, kind)
SEC = [(0.0, 9.6, 'fest'), (9.6, 35.2, 'groove'), (35.2, 42.4, 'tail'), (43.6, 48.8, 'tail'),
       (48.8, 54.4, 'tick'), (54.4, 60.3, 'sus'), (60.3, 63.7, 'run'), (64.4, 69.8, 'soft'),
       (69.8, 74.0, 'win'), (74.0, 80.2, 'soft'), (81.2, 88.6, 'fest')]
def kick():
    n = int(.32*SR); x = np.arange(n)/SR
    return np.sin(2*np.pi*(50*x + 85*(1-np.exp(-x*32))/32))*np.exp(-x*10)
def dhol(lo=True):
    n = int(.28*SR); x = np.arange(n)/SR
    f = 95 if lo else 210
    s = np.sin(2*np.pi*(f*x + 40*(1-np.exp(-x*40))/40))*np.exp(-x*(12 if lo else 22))
    return s + bp(rng.normal(0, 1, n), 300, 2500)*np.exp(-x*45)*.25
def clap():
    n = int(.22*SR); x = np.arange(n)/SR
    return lp(hp(rng.normal(0, 1, n), 1000), 6000)*np.exp(-x*24)*.4
def shk(g=.1):
    n = int(.06*SR); x = np.arange(n)/SR
    return lp(hp(rng.normal(0, 1, n), 5000), 9000)*np.exp(-x*70)*g
def pluck(f, dur=.7, bright=4000):
    n = int(dur*SR); p = max(2, int(SR/f)); buf = lp(rng.uniform(-1, 1, p*4), bright)[-p:]*2; out = np.zeros(n)
    for j in range(n):
        out[j] = buf[j % p]; buf[j % p] = .5*(buf[j % p]+buf[(j+1) % p])*.996
    return out*np.exp(-np.arange(n)/SR*3.5)
PC = {}
def pl(m, dur=.7, bright=4000):
    k = (m, dur, bright)
    if k not in PC: PC[k] = pluck(hz(m), dur, bright)
    return PC[k]
def bass(m, dur):
    n = int(dur*SR); x = np.arange(n)/SR
    s = (np.sin(2*np.pi*hz(m)*x) + .3*np.sin(4*np.pi*hz(m)*x))*np.exp(-x*5)
    return s*.5
def pad(notes, a, b, g=.03, cut=1400):
    i0, i1 = int(a*SR), min(N, int(b*SR)); seg = t[i0:i1]; x = seg-a
    e = np.minimum(1, x/.3)*np.clip(np.minimum(1, (b-a-x)/.4), 0, 1)
    s = np.zeros(i1-i0)
    for m in notes:
        for d in (-.07, .07): s += 2*((seg*hz(m+d)) % 1)-1
    s = lp(s*e*g, cut); L[i0:i1] += s; R[i0:i1] += s
KK, CL = kick(), clap(); DL, DH = dhol(True), dhol(False)
# Bb major / G minor material
MAJ = [[46, 53, 58, 62], [41, 48, 53, 57], [43, 50, 55, 58], [39, 46, 51, 55]]   # Bb F Gm Eb
MIN = [[43, 50, 55, 58], [39, 46, 51, 55], [41, 48, 53, 57], [38, 45, 50, 54]]   # Gm Eb F D
MEL_FEST = [70, 74, 77, 74, 72, 70, 72, 74, 77, 79, 77, 74, 72, 74, 70, 65]
MEL_GROOVE = [62, 65, 70, 65, 67, 65, 62, 60]
for (a, b, kind) in SEC:
    nb = int(round((b-a)/BEAT*2))
    for i in range(nb):
        tt = a + i*BEAT/2
        if tt >= b - .05: break
        beat = i//2; off = i % 2
        bar = beat//4
        prog = MIN if kind in ('tail', 'sus', 'run', 'tick') else MAJ
        ch = prog[bar % 4]
        if kind == 'fest':
            if not off: add(DL if beat % 2 == 0 else DH, tt, .5, .45)
            else: add(DH, tt, .3, .6)
            add(shk(.09), tt+BEAT/4, 1, .7)
            if beat % 4 == 2 and not off: add(CL, tt, .35)
            add(pl(MEL_FEST[i % 16], .5, 5000), tt, .15, .3+.4*(i % 2))
            if not off and beat % 2 == 0: add(bass(ch[0]-12, .55), tt, .5)
        elif kind == 'groove':
            if not off and beat % 2 == 0: add(KK, tt, .45)
            if not off and beat % 2 == 1: add(CL, tt, .28, .45)
            add(shk(.07), tt+BEAT/4, 1, .65)
            if not off: add(bass(ch[0]-12 + (7 if beat % 4 == 3 else 0), .45), tt, .45)
            if i % 4 in (0, 3): add(pl(MEL_GROOVE[(i//2) % 8], .45, 3500), tt, .11, .35+.3*off)
        elif kind == 'tail':
            add(shk(.08), tt, 1, .6); add(shk(.05), tt+BEAT/4, 1, .4)
            if not off: add(KK, tt, .42)
            if not off and beat % 2 == 1: add(CL, tt, .22)
            add(bass(ch[0]-12 + (12 if off else 0), .28), tt, .42)
            if i % 8 == 0: add(pl(ch[2]+12, .9, 2600), tt, .12)
        elif kind == 'tick':
            add(hp(pl(96, .05, 9000), 3000), tt, .25, .5+.2*(i % 2*2-1))   # clock tick
            if not off and beat % 4 == 0: add(DL, tt, .45)
            if not off and beat % 2 == 0: add(bass(ch[0]-12, .5), tt, .35)
        elif kind == 'sus':
            if not off and beat % 4 == 0: add(DL, tt, .4)
            if not off and beat % 4 == 2: add(bass(38-12, .9), tt, .4)
        elif kind == 'run':
            add(shk(.1), tt, 1, .6); add(shk(.06), tt+BEAT/4, 1, .4)
            add(KK if not off else DH, tt, .45 if not off else .25)
            add(bass(ch[0]-12 + (12 if off else 0), .25), tt, .45)
            add(pl([67, 70, 74, 79][i % 4], .3, 5000), tt, .1, .3+.4*off)
        elif kind == 'win':
            if not off: add(KK, tt, .45)
            if not off and beat % 2 == 1: add(CL, tt, .32)
            add(shk(.08), tt+BEAT/4, 1, .65)
            add(pl([70, 74, 77, 82][i % 4], .6, 5500), tt, .14, .3+.4*off)
            if not off: add(bass(ch[0]-12, .5), tt, .45)
        elif kind == 'soft':
            if i % 4 == 0: add(pl(ch[(i//4) % 4]+24, .9, 3000), tt, .1, .4+.2*((i//4) % 2))
            if not off and beat % 4 == 0: add(bass(ch[0]-12, 1.0), tt, .32)
    # pads per section
    prog = MIN if kind in ('tail', 'sus', 'run', 'tick') else MAJ
    bt = a
    k = 0
    while bt < b - .1:
        pad(prog[k % 4], bt, min(bt+4*BEAT, b), g=.022 if kind != 'soft' else .018, cut=1200 if kind != 'win' else 2000)
        bt += 4*BEAT; k += 1
# stings and transitions
def boom(at, g=1.0, f0=52):
    n = int(1.8*SR); x = np.arange(n)/SR
    s = np.sin(2*np.pi*(f0*x + 60*(1-np.exp(-x*16))/16))*np.exp(-x*2.6)
    s += lp(rng.normal(0, 1, n), 400)*np.exp(-x*10)*.45
    s += hp(rng.normal(0, 1, n), 3000)*np.exp(-x*7)*.12
    add(s, at, g)
def riser(a, b, g=.05):
    n = int((b-a)*SR); x = np.linspace(0, 1, n)
    add(lp(hp(rng.normal(0, 1, n), 1200), 7000)*x**3*g, a, 1.0)
def zip_down(at, g=.18):   # comic slide-whistle down
    n = int(.6*SR); x = np.arange(n)/SR
    f = 1400*np.exp(-x*3.2); ph = 2*np.pi*np.cumsum(f)/SR
    add(np.sin(ph)*np.exp(-x*2.5)*np.minimum(1, x/.02), at, g)
def boing(at, g=.2):
    n = int(.5*SR); x = np.arange(n)/SR
    f = 180+90*np.sin(2*np.pi*9*x)*np.exp(-x*5); ph = 2*np.pi*np.cumsum(f)/SR
    add(np.sin(ph)*np.exp(-x*5), at, g)
def scratch(at, g=.25):
    n = int(.35*SR); x = np.arange(n)/SR
    s = bp(rng.normal(0, 1, n), 600, 3500)*(np.sin(2*np.pi*7*x)**2)*np.exp(-x*4)
    add(s, at, g)
boom(9.62, .7); riser(7.6, 9.6, .05)
boom(35.2, .8); riser(33.6, 35.2, .05)
zip_down(42.45, .2)                      # "horn mat bajana"... the music gives up too
boom(48.85, .6)
boom(54.45, .7, 46)
riser(59.0, 60.3, .07); boom(60.32, .9)
scratch(63.75, .35)                      # caught
boom(69.85, 1.0, 46); riser(68.4, 69.85, .06)
boing(80.33, .22)                        # "Popat."
boom(81.25, .8)
boom(87.0, .9, 46)
def shutter(at, g=.5):
    n = int(.12*SR); x = np.arange(n)/SR
    c = bp(rng.normal(0, 1, n), 1500, 8000)*np.exp(-x*90)
    c2 = np.zeros(n); k = int(.055*SR); c2[k:] = bp(rng.normal(0, 1, n-k), 1200, 6000)*np.exp(-(x[k:]-x[k])*120)*.7
    add(c+c2, at, g)
for st in (52.55, 53.25, 53.95): shutter(st, .55)
# reverb + master
ir_n = int(1.8*SR); ir = rng.normal(0, 1, ir_n)*np.exp(-np.arange(ir_n)/SR*3.2); ir = lp(ir, 6000); ir /= np.sqrt((ir**2).sum())
L = L + .22*fftconvolve(L, ir)[:N]; R = R + .22*fftconvolve(R, np.roll(ir, 37))[:N]
fade = np.ones(N); fi = int(1.6*SR); fade[-fi:] = np.linspace(1, 0, fi)**1.5
L *= fade; R *= fade
st = np.stack([L, R], 1); st /= np.abs(st).max()*1.05
wavfile.write('/tmp/claude-0/s/281097845495/scratchpad/manjha/bed.wav', SR, (st*32767).astype(np.int16))
print('ok')
