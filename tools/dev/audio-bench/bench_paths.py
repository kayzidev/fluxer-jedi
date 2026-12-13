# SPDX-License-Identifier: AGPL-3.0-or-later
"""Chemins du banc, surchargeables par variables d'environnement."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('AUDIO_BENCH_WORK', os.path.join(HERE, 'work'))
CORPUS = os.environ.get('AUDIO_BENCH_CORPUS', os.path.join(WORK, 'corpus'))
DNSMOS = os.environ.get('AUDIO_BENCH_DNSMOS', os.path.join(WORK, 'sig_bak_ovr.onnx'))
STIMULI = os.path.join(WORK, 'stimuli')
SEG = os.path.join(WORK, 'seg')
RENDER = os.path.join(WORK, 'render')
CAPTURE = os.path.join(WORK, 'capture')
RESULTS = os.path.join(WORK, 'results.jsonl')
SR = 48000

for d in (WORK, STIMULI, SEG, RENDER, CAPTURE):
    os.makedirs(d, exist_ok=True)
