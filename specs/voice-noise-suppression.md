# Réduction du bruit du micro en appel

Les mots-clés MUST, MUST NOT, SHOULD, SHOULD NOT et MAY ont le sens du BCP 14
([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) et [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174))
uniquement lorsqu’ils sont entièrement en majuscules.

- En mode Voix, le client MUST sélectionner DeepFilterNet par défaut pour tous les membres, nouveaux ou existants.
- En mode Personnalisé, le client MUST respecter une préférence valide, y compris la désactivation, et MUST sélectionner DeepFilterNet si la préférence est absente ou invalide.
- En mode Studio, le client MUST NOT appliquer de réduction du bruit.
- Si DeepFilterNet ou GTCRN est sélectionné et indisponible (modèle en cours de chargement, absence d’AudioWorklet ou de WebAssembly SIMD, fréquence incompatible, graphe audio indisponible ou échec actif du filtre), le client MUST utiliser RNNoise s’il est utilisable, sinon la réduction standard du navigateur. Ce repli MUST NOT modifier la préférence enregistrée.

## Intensité de DeepFilterNet

- Quand DeepFilterNet est le filtre demandé, le client MUST proposer trois intensités et MUST utiliser Normal par défaut :

  | Intensité | Atténuation maximale | Post-filtre |
  | :-- | :-- | :-- |
  | Léger | 30 dB | aucun |
  | Normal | 60 dB | aucun |
  | Fort | 100 dB | 0,02 |

- Le signal MUST entrer dans DeepFilterNet et en sortir sans gain additionnel : un gain d’entrée relève le bruit au-dessus de l’atténuation maximale et retire du grave à la voix.
- Un changement d’intensité MUST s’appliquer aux filtres actifs sans recréer le graphe audio.

## Contrôle automatique du gain

- Le contrôle automatique du gain du navigateur MUST être désactivé par défaut. Le client MUST le désactiver une seule fois chez les membres existants, puis MUST respecter leur choix.

## Égalisation du micro

- En mode Voix, le client MUST appliquer au micro la même égalisation en appel et dans le test micro, après la réduction de bruit et la détection vocale, avant la protection contre la saturation. Le choix du filtre de bruit, y compris le repli standard, MUST NOT modifier cette égalisation.
- La chaîne MUST appliquer successivement un passe-haut Butterworth du deuxième ordre à 70 Hz, une correction de +2 dB à 180 Hz (Q de 0,8) et une correction de −1 dB à 3 500 Hz (Q de 1).
- En mode Studio ou Personnalisé, ou si les filtres biquadratiques sont indisponibles, le signal MUST contourner cette égalisation. Un changement de mode MUST actualiser le chemin audio sans cumuler les filtres.
