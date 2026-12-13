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
- Avant de créer un compte Discord SSO, si aucune identité SSO ni adresse
  existante ne correspond, l’API MUST rechercher une connexion de profil
  OAuth vérifiée pour le fournisseur `discord`, l’empreinte de l’origine
  `https://discord.com` et le sujet exact. Elle MUST NOT tenir compte du
  pseudo, de la visibilité du profil ou des connexions non vérifiées.
  Si une ou plusieurs connexions correspondent, l’API MUST refuser la création
  et inviter le membre à confirmer depuis les méthodes de connexion de son
  compte d’origine. La confirmation MUST exiger la session Fluxer, la
  vérification sudo et une nouvelle autorisation Discord.
- Une identité SSO déjà attribuée MUST conserver la priorité. Une tentative
  de liaison depuis un autre compte MUST échouer et indiquer comment dissocier
  Discord sur le compte qui le détient. Fluxer MUST NOT fusionner les comptes
  ou déplacer leurs données automatiquement.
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
  à cette récupération. Elle MUST NOT ouvrir une session Fluxer.
  La récupération reste à confirmer par le membre et conserve les contrôles
  d’autorisation de la guilde. Le SSO Discord MUST NOT synchroniser de groupes OIDC.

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
3. Les membres qui ont déjà un compte se connectent d’abord sur le web et
   choisissent Discord dans les méthodes de connexion du compte, même si
   Discord figure déjà sur leur profil.
   Si le SSO ouvre déjà un doublon, vérifier d’abord l’accès aux deux comptes.
   Sur le doublon, ajouter si nécessaire un mot de passe ou une clé d’accès,
   puis dissocier Discord dans les méthodes de connexion. Sur le compte
   d’origine, associer Discord dans ces mêmes paramètres. Tester la connexion
   SSO avant de confirmer la récupération dans le serveur importé. Si le SSO
   est obligatoire ou si un compte est inaccessible, contacter un administrateur.
4. Tester une nouvelle identité, une reconnexion, une invitation et le retour
   desktop. Vérifier aussi l’accès administrateur avant de rendre le SSO
   obligatoire. Ce mode bloque la connexion locale et synchronise l’adresse
   vérifiée dans les instances utilisant l’e-mail.
