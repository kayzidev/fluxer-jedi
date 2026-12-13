# Débit des salons vocaux

Les mots-clés MUST, MUST NOT, SHOULD, SHOULD NOT et MAY ont le sens du BCP 14
([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) et
[RFC 8174](https://www.rfc-editor.org/rfc/rfc8174)) uniquement en majuscules.

- À la création d’un salon vocal sans débit explicite, l’API MUST appliquer
  le débit par défaut de 96 000 bits/s.
- À la création et à la modification, l’API MUST plafonner le débit demandé
  à 128 000 bits/s si le serveur ne dispose d’aucune option de débit supérieur.
- Si plusieurs options de débit sont actives, l’API MUST appliquer le plafond
  le plus élevé autorisé, jusqu’à 384 000 bits/s.
- Les schémas OpenAPI MUST indiquer le plafond standard de 128 000 bits/s.

Ces exigences concernent les salons vocaux ordinaires. Les salons Stage
ont leurs propres limites.
