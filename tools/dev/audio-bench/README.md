# Banc de mesure du micro

Mesure objectivement ce que la chaîne micro de Fluxer Jedi fait à la voix : coloration (corps, chaleur, présence, air),
bruit résiduel entre les mots, intelligibilité et qualité perçue. Il passe des enregistrements de référence dans les
**vrais** débruiteurs de l'app (worklets et modèles de `fluxer_app`) et, si besoin, dans le traitement WebRTC de Chromium
(annulation d'écho, contrôle automatique du gain, réduction de bruit du navigateur).

Les réglages par défaut de DeepFilterNet (`NoiseSuppressionStrength.ts`) et le repli RNNoise viennent de ce banc.

## Préparer

Prérequis : Python 3.10+, Node, Chromium via Playwright (déjà présent dans les sessions cloud), `fluxer_app` installé
(`pnpm install`), et `ffmpeg` si tu testes Opus.

```bash
python3 -m venv work/venv && work/venv/bin/pip install -r requirements.txt
```

Données (non versionnées, à placer dans `work/`, ou ailleurs via `AUDIO_BENCH_CORPUS` et `AUDIO_BENCH_DNSMOS`) :

- **Voix** : corpus [EARS](https://github.com/facebookresearch/ears_dataset) (licence CC BY-NC 4.0), locuteurs `p001`
  et `p002`, décompressés dans `work/corpus/p001/` et `work/corpus/p002/`. Fichiers utilisés : `rainbow_03_regular`,
  et pour la voix de fond `sentences_24_regular`, `rainbow_06_regular`, `emo_adoration_freeform`.
- **DNSMOS P.835** : `sig_bak_ovr.onnx` du dépôt [microsoft/DNS-Challenge](https://github.com/microsoft/DNS-Challenge)
  (`DNSMOS/DNSMOS/sig_bak_ovr.onnx`), copié dans `work/sig_bak_ovr.onnx`.

## Lancer

```bash
work/venv/bin/python make_stimuli.py      # 7 scènes x 2 voix, niveaux contrôlés -> work/stimuli, work/seg/direct__*
node render.cjs                           # toutes les variantes de variants.json sur l'entrée numérique directe
work/venv/bin/python measure.py           # -> work/results.jsonl
work/venv/bin/python report.py            # tableaux de synthèse
```

Pour mesurer aussi le traitement WebRTC de Chromium, capturer le fichier maître via le micro factice puis le découper :

```bash
node capture.cjs voix 1 0 1               # nom, echoCancellation, noiseSuppression, autoGainControl
work/venv/bin/python segment.py voix
node render.cjs dfn_normal,gtcrn voix
work/venv/bin/python measure.py && work/venv/bin/python report.py voix
```

Une variante = une entrée de `variants.json` (`engine`: `none`, `gtcrn`, `rnnoise`, `speex`, `deep_filter` ; pour
DeepFilterNet : `attenLimDb`, `postFilterBeta`, `inputGain` facultatif, `tune` pour un réglage à chaud à 0,5 s ; `eq`
pour ajouter l'égalisation du mode Voix).

## Lire les résultats

| Mesure | Sens |
| :-- | :-- |
| `bruit_rel_voix_db` | bruit restant dans les pauses, par rapport au niveau de la voix (plus bas = plus propre) |
| `corps_80_250`, `chaleur_250_500`, `presence_2_5k`, `brillance_5_8k`, `air_8_16k` | écart de chaque bande par rapport à la référence, recalé sur 500-2000 Hz (0 = timbre fidèle) |
| `bande_passante_hz` | première bande au-delà de 3 kHz qui chute sous -20 dB (« son téléphone » si ~8 kHz) |
| `pesq_wb`, `stoi` | qualité et intelligibilité par rapport à la voix propre |
| `SIG`, `BAK`, `OVRL` | DNSMOS P.835 sans référence : voix, fond, global (1 à 5) |

Le SI-SDR est aussi calculé mais pénalise DeepFilterNet, qui modifie la phase sans dégrader l'écoute.
