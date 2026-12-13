# SPDX-License-Identifier: AGPL-3.0-or-later
"""Mesures objectives d'une sortie de chaîne audio par rapport à la voix propre de référence."""
import numpy as np
import onnxruntime as ort
import soundfile as sf
from pesq import pesq
from pystoi import stoi
from scipy import signal
from bench_paths import DNSMOS, SR, STIMULI

_dns = None
TOB = [63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000]
GROUPS = {'corps_80_250': (80, 250), 'chaleur_250_500': (250, 500), 'medium_500_2k': (500, 2000), 'presence_2_5k': (2000, 5000),
          'brillance_5_8k': (5000, 8000), 'air_8_16k': (8000, 16000)}

def dnsmos(x48):
    """DNSMOS P.835 (modèle sig_bak_ovr, coefficients non personnalisés)."""
    global _dns
    if _dns is None: _dns = ort.InferenceSession(DNSMOS)
    a = signal.resample_poly(x48, 1, 3).astype(np.float32)
    L = int(9.01*16000)
    while len(a) < L: a = np.append(a, a)
    hops = int(np.floor(len(a)/16000) - 9.01) + 1
    r = []
    for i in range(hops):
        seg = a[i*16000:i*16000 + L]
        if len(seg) < L: continue
        r.append(_dns.run(None, {'input_1': seg[np.newaxis, :]})[0][0])
    s, b, o = np.mean(r, 0)
    return dict(SIG=float(np.poly1d([-0.08397278, 1.22083953, 0.0052439])(s)), BAK=float(np.poly1d([-0.13166888, 1.60915514, -0.39604546])(b)),
                OVRL=float(np.poly1d([-0.06766283, 1.11546468, 0.04602535])(o)))

def frames(x, f=960):
    n = len(x)//f; return x[:n*f].reshape(n, f)

def lvl(x): return 10*np.log10(np.mean(x**2) + 1e-20)

def analyse(y, st, with_dnsmos=True):
    ref, _ = sf.read(f'{STIMULI}/{st["id"]}_ref.wav', dtype='float64')
    y = np.asarray(y, dtype=np.float64)
    N = len(ref)
    lead = int(st['lead']*SR); spN = st['speech_samples']
    # latence : corrélation sur la zone parole
    span = slice(lead, lead + spN)
    c = signal.fftconvolve(y[:N + 8000], ref[span][::-1], 'valid')
    lags = np.arange(len(c)); ok = (lags >= lead - 200) & (lags <= lead + 8000)
    lag = int(lags[ok][np.argmax(c[ok])]) - lead
    lag = max(lag, 0)
    ya = np.zeros(N); seg = y[lag:lag + N]; ya[:len(seg)] = seg
    F = 960
    fr_r, fr_y = frames(ref, F), frames(ya, F)
    er = 10*np.log10((fr_r**2).mean(1) + 1e-20)
    act = er > er.max() - 40
    pause = (er < -150) & (np.arange(len(er))*F > 1.5*SR) & (np.arange(len(er))*F < N - F)
    Ly = lvl(fr_y[act]); Lr = lvl(fr_r[act])
    Ny = lvl(fr_y[pause])
    out = dict(latence_ms=round(lag/SR*1000, 1), niveau_voix_dbfs=round(Ly, 1), bruit_pause_dbfs=round(Ny, 1),
               bruit_rel_voix_db=round(Ny - Ly, 1))
    # SI-SDR sur la zone parole
    s = ref[span]; e = ya[span]
    a = np.dot(e, s)/np.dot(s, s); tgt = a*s
    out['si_sdr_db'] = round(10*np.log10(np.sum(tgt**2)/(np.sum((e - tgt)**2) + 1e-20) + 1e-20), 2)
    # dynamique : écart-type des niveaux de trames 20 ms en parole
    loud = er > er.max() - 20
    ly = 10*np.log10((fr_y[loud]**2).mean(1) + 1e-20)
    out['dynamique_delta_db'] = round(float((np.percentile(ly, 95) - np.percentile(ly, 20)) - (np.percentile(er[loud], 95) - np.percentile(er[loud], 20))), 2)
    out['crete_dbfs'] = round(20*np.log10(np.abs(ya).max() + 1e-12), 2)
    out['ecretage_echantillons'] = int(np.sum(np.abs(ya) >= 0.999))
    # spectre moyen à long terme sur trames parole, normalisé 500-2000 Hz
    xs_r, xs_y = fr_r[act].ravel(), fr_y[act].ravel()
    f, Pr = signal.welch(xs_r, SR, nperseg=8192); _, Py = signal.welch(xs_y, SR, nperseg=8192)
    ratio = 10*np.log10((Py + 1e-30)/(Pr + 1e-30))
    band = (f >= 500) & (f <= 2000); ratio -= np.mean(ratio[band])
    tob = {}
    for fc in TOB:
        m = (f >= fc/2**(1/6)) & (f < fc*2**(1/6))
        tob[fc] = round(float(10*np.log10(np.mean(Py[m])/np.mean(Pr[m]) + 1e-30) - np.mean(10*np.log10((Py[band] + 1e-30)/(Pr[band] + 1e-30)))), 2) if m.any() else None
    out['tiers_octave'] = tob
    for k, (lo, hi) in GROUPS.items():
        m = (f >= lo) & (f < hi)
        out[k] = round(float(10*np.log10(np.mean(Py[m])/np.mean(Pr[m])) - 10*np.log10(np.mean(Py[band])/np.mean(Pr[band]))), 2)
    # bande passante effective : 1re fréquence > 3 kHz où la réponse chute sous -20 dB sur 1/3 d'octave
    bw = 20000
    for fc in TOB:
        if fc > 3000 and tob[fc] is not None and tob[fc] < -20: bw = fc; break
    out['bande_passante_hz'] = bw
    r16 = signal.resample_poly(ref[span], 1, 3); y16 = signal.resample_poly(ya[span], 1, 3)
    try:
        out['pesq_wb'] = round(float(pesq(16000, r16, y16, 'wb')), 2)
    except Exception:
        out['pesq_wb'] = None
    out['stoi'] = round(float(stoi(ref[span], ya[span], SR, extended=False)), 3)
    if with_dnsmos: out.update({k: round(v, 2) for k, v in dnsmos(ya).items()})
    return out
