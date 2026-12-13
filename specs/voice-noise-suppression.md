# Réduction du bruit du micro en appel

Les mots-clés MUST, MUST NOT, SHOULD, SHOULD NOT et MAY ont le sens du BCP 14
([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) et [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174))
uniquement lorsqu’ils sont entièrement en majuscules.

- En mode Voix, le client MUST sélectionner GTCRN par défaut pour tous les membres, nouveaux ou existants.
- En mode Personnalisé, le client MUST respecter une préférence valide, y compris la désactivation, et MUST sélectionner GTCRN si la préférence est absente ou invalide.
- En mode Studio, le client MUST NOT appliquer de réduction du bruit.
- Si GTCRN est sélectionné, le client MUST utiliser la réduction standard du navigateur en cas d’absence d’AudioWorklet ou de WebAssembly SIMD, de fréquence incompatible (autre que 16 ou 48 kHz), de graphe audio indisponible ou d’échec actif du filtre. Ce repli MUST NOT modifier la préférence enregistrée.
