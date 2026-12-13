# Connexion Discord sur Fluxer Jedi

Les mots-clés MUST, MUST NOT, SHOULD, SHOULD NOT et MAY ont le sens du BCP 14
([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) et
[RFC 8174](https://www.rfc-editor.org/rfc/rfc8174)) uniquement en majuscules.

## Identité et accès

- L’API MUST identifier le compte par le couple `https://discord.com` et
  l’identifiant numérique renvoyé par Discord. Le compte Fluxer garde son
  identifiant interne pour les messages, les droits et les sessions.
- L’API MUST utiliser le flux OAuth2 par code avec les permissions
  `identify email`, les points d’accès fixes de Discord et le secret côté serveur.
  Elle MUST vérifier l’état à usage unique, le fournisseur et la liaison au
  navigateur. Elle MUST refuser un profil invalide, un bot, un utilisateur
  système et toute adresse absente ou non vérifiée.
- Avant toute recherche par e-mail ou création, l’API MUST résoudre le sujet
  Discord authentifié à partir de la liaison SSO ou d’une connexion OAuth
  vérifiée du fournisseur `discord`, avec l’empreinte de l’origine
  `https://discord.com` et le même identifiant numérique. Le pseudo et la
  visibilité du profil MUST NOT intervenir. Une nouvelle connexion de profil
  Discord MUST demander la vérification sudo puisqu’elle permet la connexion.
- En l’absence de liaison SSO, si un seul profil vérifié correspond, l’API MUST
  associer le SSO et ouvrir la session du compte historique sans nouvelle
  liaison manuelle, même si les adresses diffèrent ou les inscriptions sont
  closes. L’API MUST NOT créer un compte de remplacement si plusieurs profils
  correspondent, si le compte est inéligible, s’il a déjà une autre identité
  SSO ou si le membre a explicitement dissocié le SSO. Dans ces cas le membre
  peut utiliser les méthodes de connexion du compte ou demander de l’aide.
- La migration MUST respecter les restrictions réseau et de compte, et MUST
  attendre la validation du second facteur Fluxer quand il existe. Après ce
  contrôle, l’API MUST vérifier à nouveau le propriétaire de la liaison.
- En l’absence de correspondance, si la création automatique est active et les
  inscriptions ouvertes, Fluxer MUST créer le compte sans formulaire préalable
  ni mot de passe local. Le pseudo initial vient du pseudo Discord selon les
  règles de disponibilité de Fluxer, le nom affiché de `global_name` ou du pseudo.
  Les restrictions de domaine, l’approbation et la fermeture des inscriptions
  MUST rester effectives.
- Une identité déjà enregistrée MUST retrouver le même compte malgré un
  changement de pseudo ou d’adresse. Les contrôles d’accès et le second facteur
  Fluxer MUST rester actifs. Une correspondance d’adresse seule MUST NOT
  donner accès à un compte existant.
- La récupération des messages et rôles importés MUST privilégier l’identité
  SSO Discord et MUST NOT nécessiter de connexion de profil supplémentaire.
  En son absence, une ancienne connexion OAuth Discord vérifiée MAY servir
  à cette récupération. Seul un parcours SSO authentifié MAY convertir
  la liaison de profil en méthode de connexion automatique.
  La récupération reste à confirmer par le membre et conserve les contrôles
  d’autorisation de la guilde. Le SSO Discord MUST NOT synchroniser de groupes OIDC.

## Doublons et accès au Temple Jedi

- L’API MUST conserver le titulaire SSO actuel sauf si elle reconnaît un
  doublon de l’ancien parcours automatique. Un seul compte historique doit
  correspondre. Sa liaison vérifiée MUST précéder la création du doublon.
  L’attribution SSO de ce dernier MUST dater de moins d’une minute d’écart
  avec sa création. Le doublon MUST avoir cette seule identité, sans mot de
  passe, clé d’accès, authentificateur, privilège, achat ou migration déjà
  confirmée. Une liaison explicite marquée comme telle MUST rester prioritaire.
- La réattribution MUST vérifier par écriture conditionnelle le titulaire et
  la date observés. Elle MUST mettre à jour les index et les marqueurs SSO
  des deux comptes. Elle MUST NOT supprimer le doublon, fusionner ses données
  ni déplacer une récupération déjà confirmée.
- Après authentification Discord, l’API MUST tenter de rejoindre
  **Le Temple Jedi** si un unique serveur de ce nom a un import actif et que
  cet import contient le sujet Discord. Elle MUST NOT utiliser ce parcours
  si la fiche appartient déjà à un autre compte. L’adhésion MUST passer par
  les contrôles normaux de bannissement, de capacité et de compte. Un membre
  présent MUST garder ses rôles. Un échec d’adhésion MUST NOT bloquer la
  connexion. Ces règles ne nécessitent ni communauté unique ni invitation.
- L’entrée au serveur MUST NOT valider la récupération des messages, du
  profil ou des rôles à la place du membre.

## Clients

Quand Discord est disponible, le sélecteur de connexion MUST le proposer en
premier et la page d’inscription MUST proposer le même parcours. Le client
desktop MUST passer par le navigateur système puis reprendre la session
par le mécanisme de transfert existant. En mode obligatoire, le web SHOULD
lancer le SSO automatiquement une fois par session de navigation pour éviter
les boucles en cas de refus. Discord peut demander une authentification ou
un consentement. Aucun accès aux serveurs Discord n’est demandé.

## Activation et migration

1. Dans l’application du [portail Discord](https://discord.com/developers/applications),
   ajouter exactement l’URI affichée dans les paramètres SSO de Fluxer,
   `https://fluxer.kayzi.fr/auth/sso/callback` pour cette instance.
   Conserver le retour OAuth des connexions de profil s’il est utilisé.
2. Dans l’administration Fluxer, activer le SSO avec l’issuer
   `https://discord.com`, le Client ID et le Client Secret de cette application.
   Activer la création automatique, laisser le libellé personnalisé vide et
   garder le SSO facultatif pendant la transition. Les URL OAuth et les
   permissions sont imposées par l’API. Le fournisseur occupe le seul
   emplacement SSO de l’instance. Ne pas migrer les sujets d’un autre fournisseur.
3. Les membres déjà liés choisissent directement Discord. Le premier retour
   SSO migre la liaison et corrige les doublons identifiables. En cas de
   conflit, vérifier l’accès aux deux comptes avant de dissocier manuellement
   une méthode de connexion. Conserver un moyen d’accès local sur le doublon.
   Si le SSO est obligatoire, demander l’intervention d’un administrateur.
4. Tester une nouvelle identité, une reconnexion, une invitation et le retour
   desktop. Vérifier aussi l’accès administrateur avant de rendre le SSO
   obligatoire. Ce mode bloque la connexion locale et synchronise l’adresse
   vérifiée dans les instances utilisant l’e-mail.
