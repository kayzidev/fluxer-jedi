# Réduction du bruit du micro en appel

Les mots-clés MUST, MUST NOT, SHOULD, SHOULD NOT et MAY ont le sens du BCP 14
([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) et [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174))
uniquement lorsqu’ils sont entièrement en majuscules.

- En mode Voix, le client MUST sélectionner GTCRN par défaut pour tous les membres, nouveaux ou existants.
- En mode Personnalisé, le client MUST respecter une préférence valide, y compris la désactivation, et MUST sélectionner GTCRN si la préférence est absente ou invalide.
- En mode Studio, le client MUST NOT appliquer de réduction du bruit.
- Si GTCRN est sélectionné, le client MUST utiliser la réduction standard du navigateur en cas d’absence d’AudioWorklet ou de WebAssembly SIMD, de fréquence incompatible (autre que 16 ou 48 kHz), de graphe audio indisponible ou d’échec actif du filtre. Ce repli MUST NOT modifier la préférence enregistrée.

## Égalisation du micro

- En mode Voix, le client MUST appliquer au micro la même égalisation en appel et dans le test micro, après la réduction de bruit et la détection vocale, avant la protection contre la saturation. Le choix du filtre de bruit, y compris le repli standard, MUST NOT modifier cette égalisation.
- La chaîne MUST appliquer successivement un passe-haut Butterworth du deuxième ordre à 70 Hz, une correction de +2 dB à 180 Hz (Q de 0,8) et une correction de −1 dB à 3 500 Hz (Q de 1).
- En mode Studio ou Personnalisé, ou si les filtres biquadratiques sont indisponibles, le signal MUST contourner cette égalisation. Un changement de mode MUST actualiser le chemin audio sans cumuler les filtres.
