# SPDX-License-Identifier: AGPL-3.0-or-later
"""Génère les stimuli du banc : voix propre 48 kHz + bruits réalistes + pièce réverbérante, niveaux contrôlés."""
import json
import numpy as np
import soundfile as sf
from scipy import signal
from bench_paths import CORPUS as C, SEG, SR, STIMULI as OUT

rng = np.random.default_rng(42)

def active_rms(x, thr_db=-50):
    f = 480; n = len(x)//f; fr = x[:n*f].reshape(n, f)
    e = np.sqrt((fr**2).mean(1) + 1e-20); lvl = 20*np.log10(e)
    act = lvl > (lvl.max() - 35)
    return np.sqrt((fr[act]**2).mean())

def db(x): return 20*np.log10(x)

def colored(n, alpha):
    X = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1/SR); f[0] = f[1]
    y = np.fft.irfft(X / f**(alpha/2), n); return y/np.std(y)

def fan(n):
    y = 0.6*colored(n, 1.0) + 0.8*colored(n, 1.6)      # souffle rose/brun
    b, a = signal.butter(2, [40, 9000], 'bandpass', fs=SR); y = signal.lfilter(b, a, y)
    t = np.arange(n)/SR
    y += 0.15*np.std(y)*(np.sin(2*np.pi*50*t)+0.5*np.sin(2*np.pi*100*t)+0.3*np.sin(2*np.pi*150*t))  # ronflement secteur
    return y/np.std(y)

def keyboard(n):
    y = np.zeros(n); t = 0.0
    while t < n/SR - 0.05:
        t += rng.exponential(0.11) if rng.random() < 0.9 else rng.uniform(0.3, 0.8)  # rafales de frappe
        i = int(t*SR)
        for part, (dl, f0, bw, g) in enumerate([(0.0, 2600, 2000, 1.0), (0.035 + rng.uniform(0, .02), 1800, 1500, 0.6)]):  # appui + relâche
            L = int(SR*0.012); k = i + int(dl*SR)
            if k+L >= n: continue
            burst = rng.standard_normal(L)*np.exp(-np.arange(L)/(SR*rng.uniform(0.0015, 0.004)))
            b, a = signal.butter(2, [max(200, f0-bw), min(20000, f0+bw)], 'bandpass', fs=SR)
            burst = signal.lfilter(b, a, burst)
            thump = np.sin(2*np.pi*rng.uniform(120, 220)*np.arange(L)/SR)*np.exp(-np.arange(L)/(SR*0.004))*0.3
            y[k:k+L] += g*rng.uniform(0.6, 1.2)*(burst/np.max(np.abs(burst)) + thump)
    return y/np.sqrt((y**2).mean())

def reverb_ir(rt60=0.45, n=None):
    n = n or int(SR*rt60*1.2)
    ir = rng.standard_normal(n)*np.exp(-6.91*np.arange(n)/(SR*rt60))
    b, a = signal.butter(1, 4000, fs=SR); ir = signal.lfilter(b, a, ir); ir[0] = 3*np.abs(ir).max()
    return ir/np.sqrt((ir**2).sum())

def babble(n, other):
    s = np.concatenate([sf.read(f'{C}/{other}/{u}.wav')[0] for u in ('sentences_24_regular', 'rainbow_06_regular', 'emo_adoration_freeform')])
    s = signal.fftconvolve(s, reverb_ir(0.6))[:len(s)]  # quelqu'un d'autre dans la pièce / TV
    s = np.tile(s, int(np.ceil(n/len(s))))[:n]; return s/np.std(s)

LEAD, TAIL = 2.5, 1.5
SPEECH_DBFS = -26.0
scenes = [('calme', None, None), ('ventilo', fan, 10), ('clavier', keyboard, 15), ('voix_fond', babble, 10), ('ventilo_fort', fan, 0)]
meta = []
master = []
master_ids = []
for spk, other in (('p001', 'p002'), ('p002', 'p001')):
    clean = sf.read(f'{C}/{spk}/rainbow_03_regular.wav')[0]
    clean = clean * 10**(SPEECH_DBFS/20) / active_rms(clean)
    n = int((LEAD+TAIL)*SR) + len(clean)
    ref = np.zeros(n); ref[int(LEAD*SR):int(LEAD*SR)+len(clean)] = clean
    for name, gen, snr in scenes:
        floor = colored(n, 1.0) * 10**(-75/20)   # bruit de fond micro minimal
        if gen is None: noise = floor
        else:
            noise = (gen(n, other) if gen is babble else gen(n))
            noise = noise * 10**((SPEECH_DBFS - snr)/20) + floor
        mix = ref + noise
        peak = np.abs(mix).max(); assert peak < 0.99, (name, peak)
        sid = f'{spk}_{name}'
        sf.write(f'{OUT}/{sid}_mix.wav', mix.astype(np.float32), SR, subtype='FLOAT')
        sf.write(f'{OUT}/{sid}_ref.wav', ref.astype(np.float32), SR, subtype='FLOAT')
        sf.write(f'{OUT}/{sid}_noise.wav', noise.astype(np.float32), SR, subtype='FLOAT')
        meta.append(dict(id=sid, speaker=spk, scene=name, snr=snr, samples=n, lead=LEAD, tail=TAIL, speech_samples=len(clean)))
        master.append(mix)
        master_ids.append(sid)

def room_ir(rt60, drr_db):
    n = int(SR*rt60*1.3); t = np.arange(n)/SR
    tail = rng.standard_normal(n)*np.exp(-6.91*t/rt60)
    b, a = signal.butter(1, 5000, fs=SR); tail = signal.lfilter(b, a, tail)  # absorption des aigus
    tail[:int(0.004*SR)] = 0
    tail /= np.sqrt((tail**2).sum())
    ir = tail*10**(-drr_db/20); ir[0] += 1.0
    return ir

# pièce réverbérante (RT60 0,45 s) : la référence est ce que capte le micro dans la pièce
for spk in ('p001', 'p002'):
    ref, _ = sf.read(f'{OUT}/{spk}_calme_ref.wav')
    fan_noise, _ = sf.read(f'{OUT}/{spk}_ventilo_noise.wav')
    wet = signal.fftconvolve(ref, room_ir(0.45, 3.0))[:len(ref)]
    wet *= np.sqrt((ref**2).sum()/(wet**2).sum())
    base = next(m for m in meta if m['id'] == f'{spk}_calme')
    for name, x, snr in (('piece', wet, None), ('piece_ventilo', wet + fan_noise, 10)):
        sid = f'{spk}_{name}'
        sf.write(f'{OUT}/{sid}_ref.wav', wet.astype(np.float32), SR, subtype='FLOAT')
        sf.write(f'{OUT}/{sid}_mix.wav', x.astype(np.float32), SR, subtype='FLOAT')
        meta.append(dict(base, id=sid, scene=name, snr=snr))

# entrée numérique brute (sans navigateur), point de départ des rendus hors ligne
for st in meta:
    x, _ = sf.read(f'{OUT}/{st["id"]}_mix.wav', dtype='float32')
    x.tofile(f'{SEG}/direct__{st["id"]}.f32')
json.dump(meta, open(f'{OUT}/meta.json', 'w'), indent=1)
# fichier maître pour la capture Chrome (APM) : tous les stimuli à la suite, 16 bits
gap = np.zeros(int(0.5*SR)); offs = []; cur = 0; parts = []
for m in master:
    offs.append(cur); parts += [m, gap]; cur += len(m) + len(gap)
allx = np.concatenate(parts)
sf.write(f'{OUT}/master.wav', allx, SR, subtype='PCM_16')
json.dump(dict(offsets=offs, total=len(allx), ids=master_ids), open(f'{OUT}/master.json', 'w'))
print('ok', len(meta), 'stimuli,', round(len(allx)/SR, 1), 's de fichier maître')
