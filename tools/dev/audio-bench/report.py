# SPDX-License-Identifier: AGPL-3.0-or-later
"""Résume work/results.jsonl : coloration, réduction du bruit et qualité, moyennées sur les deux locuteurs.

Usage : python report.py [entrée]   (par défaut : direct)
"""
import json
import sys
import numpy as np
from bench_paths import RESULTS

rows = [json.loads(line) for line in open(RESULTS)]
inp = sys.argv[1] if len(sys.argv) > 1 else 'direct'
variants = sorted({r['variante'] for r in rows if r['entree'] == inp}, key=lambda v: (v != 'none', v))
NOISY = ['ventilo', 'clavier', 'voix_fond', 'ventilo_fort', 'piece_ventilo']
TONE = ['corps_80_250', 'chaleur_250_500', 'presence_2_5k', 'brillance_5_8k', 'air_8_16k', 'bande_passante_hz']
QUALITY = ['bruit_rel_voix_db', 'pesq_wb', 'stoi', 'SIG', 'BAK', 'OVRL']


def mean(selection, key):
    values = [r[key] for r in selection if r.get(key) is not None]
    return float(np.mean(values)) if values else float('nan')


def table(title, scenes, columns):
    print(f'\n## {title} (entrée {inp}, scènes : {", ".join(scenes)})')
    print('variante'.ljust(22) + ''.join(c[:13].rjust(14) for c in columns))
    for variant in variants:
        selection = [r for r in rows if r['entree'] == inp and r['variante'] == variant and r['scene'] in scenes]
        if selection:
            print(variant.ljust(22) + ''.join(f'{mean(selection, c):14.2f}' for c in columns))


table('Coloration de la voix (dB par rapport à 500-2000 Hz, 0 = fidèle)', ['calme', 'piece'], TONE + ['SIG', 'OVRL'])
for scene in NOISY:
    table(f'Bruit : {scene}', [scene], QUALITY)
table('Moyenne des scènes bruitées', NOISY, QUALITY)
