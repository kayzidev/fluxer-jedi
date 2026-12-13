---
name: revue-securite
description: Revue sécurité d'un diff ou d'une zone de fluxer-jedi (autorisations, entrées, uploads, dépendances, CI).
---

# Revue sécurité

Pour un diff (`git diff origin/main...HEAD`) ou une zone donnée, vérifier :

- **Autorisations** : chaque route a `LoginRequired` + le bon garde (`StaffOnly`, permission de guilde, propriété de la ressource) et un check côté serveur ; pas d'élévation via import/claim (hiérarchie de rôles respectée).
- **Entrées** : schémas Zod, bornes de taille, pas de SSRF (URLs fournies par l'utilisateur), pas d'injection.
- **Uploads** : type réel détecté, taille/durée limitées (cf. `SoundboardAudio.ts`), stockage hors chemin exécutable.
- **Rate limiting** sur les routes d'écriture.
- **Secrets** : rien de sensible dans le code, les logs, les PR (repo public).
- **Dépendances** : `cargo deny --locked check -D warnings`, `govulncheck` par module Go, `pnpm audit` ; exceptions documentées.
- **CI/Déploiement** : pas de `pull_request_target` avec checkout de code de PR, secrets non exposés aux PR, actions épinglées par SHA.

Rendre : constats classés par gravité (critique/élevé/moyen/faible) avec `fichier:ligne`, et correctif proposé. Ne corriger que ce qui est demandé ; signaler le reste.
