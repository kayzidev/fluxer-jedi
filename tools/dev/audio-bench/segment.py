# SPDX-License-Identifier: AGPL-3.0-or-later
"""Découpe une capture (fichier maître bouclé deux fois) en stimuli alignés, sur la 2e boucle (AGC stabilisé).

Usage : python segment.py <nom de capture> [...]
"""
import json
import sys
import numpy as np
import soundfile as sf
from scipy import signal
from bench_paths import CAPTURE, SEG, SR, STIMULI

master, _ = sf.read(f'{STIMULI}/master.wav', dtype='float32')
info = json.load(open(f'{STIMULI}/master.json'))
meta = {m['id']: m for m in json.load(open(f'{STIMULI}/meta.json'))}


def best_lag(y, template, lo, hi):
    seg = y[lo:hi + len(template)]
    corr = signal.fftconvolve(seg, template[::-1], 'valid')
    norm = np.sqrt(signal.fftconvolve(seg**2, np.ones(len(template)), 'valid') + 1e-12)
    k = int(np.argmax(corr/norm))
    return lo + k, float((corr/norm)[k]/np.linalg.norm(template))


for name in sys.argv[1:]:
    y = np.fromfile(f'{CAPTURE}/{name}.f32', dtype=np.float32)
    start = int(2.6*SR)
    first, quality = best_lag(y, master[start:int(12*SR)], start - 2400, start + 4800)
    first -= start
    base = first + info['total']
    if base + info['total'] > len(y):
        print(name, 'ATTENTION : 2e boucle incomplète, la 1re est utilisée')
        base = first
    for sid, offset in zip(info['ids'], info['offsets']):
        st = meta[sid]
        lead = int(st['lead']*SR)
        template = master[offset + lead:offset + lead + 4*SR]
        lo = max(0, base + offset + lead - 2400)
        k, _ = best_lag(y, template, lo, lo + 4800)  # recalage local (dérive de la boucle de Chromium)
        y[k - lead:k - lead + st['samples']].astype(np.float32).tofile(f'{SEG}/{name}__{sid}.f32')
    print(name, 'décalage', first, 'corrélation', round(quality, 3))
