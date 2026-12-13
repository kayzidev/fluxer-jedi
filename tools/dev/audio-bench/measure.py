# SPDX-License-Identifier: AGPL-3.0-or-later
"""Mesure toutes les sorties disponibles (captures découpées et rendus) et écrit work/results.jsonl."""
import json
import os
from multiprocessing import Pool
import numpy as np
import metrics
from bench_paths import RENDER, RESULTS, SEG, STIMULI

meta = {m['id']: m for m in json.load(open(f'{STIMULI}/meta.json'))}


def tasks():
    # work/seg/<entrée>__<stimulus>.f32 : sans débruiteur ; work/render/<entrée>__<variante>__<stimulus>.f32
    for file in sorted(os.listdir(SEG)):
        if file.endswith('.f32'):
            inp, sid = file[:-4].split('__')
            yield inp, 'none', sid, f'{SEG}/{file}'
    for file in sorted(os.listdir(RENDER)):
        if file.endswith('.f32'):
            inp, variant, sid = file[:-4].split('__')
            yield inp, variant, sid, f'{RENDER}/{file}'


def work(task):
    inp, variant, sid, path = task
    st = meta[sid]
    out = metrics.analyse(np.fromfile(path, dtype=np.float32), st)
    return dict(entree=inp, variante=variant, stimulus=sid, locuteur=st['speaker'], scene=st['scene'], **out)


if __name__ == '__main__':
    with Pool(os.cpu_count() or 2) as pool:
        rows = pool.map(work, list(tasks()), chunksize=4)
    with open(RESULTS, 'w') as f:
        for row in rows:
            f.write(json.dumps(row) + '\n')
    print(len(rows), 'mesures ->', RESULTS)
