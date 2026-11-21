# Banc expérimental PAY — R6.4.3

## Sommaire

- [Synchronisation Stripe locale A2](#synchronisation-stripe-locale-a2)
- Précontrôle statique
- Étapes non implémentées
- Conditions futures

## Suivi

| Version | Modification |
| --- | --- |
| 18/11/2026 — A2-GUEST-CORRECTION-02 | Précontrôle invité : publication locale 5228 facultative, publication locale 9000 obligatoire. |
| 18/11/2026 — A2-GUEST-CORRECTION-01 | Synchronisation Stripe : conservation du mode invité et refus des configurations ambiguës. |
| Expérimental | Précontrôle sans Docker ni migration. |

## Précontrôle statique

Depuis la racine : `node experiments/pay-isolation/preflight.cjs`. Le code 2 signifie explicitement **bloqué**, même si les fichiers sont présents. Aucun secret ou URL n'est affiché. Le programme ne démarre aucun processus Medusa, ne lit aucun `.env`, ne contacte aucune base et ne crée ni ne supprime de ressource. La configuration construite en mémoire est une proposition de données, pas une configuration Medusa fonctionnelle. Les fonctions de contrôle sont testées avec des objets simulés ; elles ne contrôlent pas Docker automatiquement.

## Étapes non implémentées

Le banc envisagé utilise deux conteneurs neufs, images locales identifiées par digest, un réseau bridge dédié `internal`, sans port publié ni volume métier, sans socket Docker ni privilège, avec labels et noms uniques. Aucun lanceur de création, de nettoyage ou de migration n'est fourni : les preuves réelles d'identité, d'accès, de refus et de disparition restent à concevoir et exécuter. Les contrôles simulés ne constituent pas ces preuves. Les options des modules injectés, les connexions préenregistrées, le driver et les liens doivent être inventoriés avant chargement ; la liste vide de modules ne désactive pas les modules par défaut.

Une piste indépendante du drapeau `internal` est une VM jetable dédiée, avec pare-feu à l'intérieur de cette VM limitant les sorties du banc au PostgreSQL jetable, sans modifier les services existants. Sa disponibilité, son périmètre, les routes IPv4/IPv6, DNS et les refus effectifs vers hôte, services métier et Internet doivent être démontrés localement. Aucun pare-feu n'est configuré ici ; un test de refus ponctuel ne suffit pas à prouver une règle exhaustive. Une autre protection locale équivalente peut être étudiée selon l'environnement.

## Synchronisation Stripe locale A2

Depuis la racine, `& .\experiments\pay-isolation\listen-a2-checkout.ps1 -SynchronizeSecret` synchronise uniquement le secret Stripe prévu et recrée uniquement Medusa, sans construction ni téléchargement d'image. Arrêter auparavant les écouteurs Stripe avec Ctrl+C. Le mode invité est déterminé par les fichiers Compose enregistrés sur les conteneurs, jamais par la seule présence d'un fichier de secrets. Les modes Express et Medusa doivent concorder ; Express connecté peut provenir du seul `compose.yaml`.

En mode invité, la commande conserve `compose.guest-local.yaml` et le fichier protégé `%LOCALAPPDATA%\MVDW\A2-local\guest-local.env`, réutilise les contrôles d'entrée du lanceur A2 et refuse une divergence des clés, de leur attribution ou de l'isolation locale. Aucun secret invité n'est généré ni remplacé. Après recréation, elle contrôle `/health` et la conservation des secrets invités après `loadEnv`. Le lancement sans option de l'écouteur reste inchangé ; `-DiagnoseOnly` effectue les contrôles de configuration sans recréation ni écriture, avec des appels de diagnostic Docker et Stripe CLI.

Si une recréation antérieure a déjà perdu le mode invité, arrêter : la synchronisation ne répare pas silencieusement cet état. Utiliser explicitement `& .\experiments\pay-isolation\activate-a2-local.ps1 -GuestStep5` seulement après résolution de tout précontrôle bloquant. Ce lanceur recharge l'image locale et recrée les services concernés ; il ne s'agit pas d'une opération de lecture. Ne pas régénérer les secrets pour contourner un refus.

Tests rapides sans Docker, Stripe ni lecture des fichiers protégés : `powershell -NoProfile -ExecutionPolicy Bypass -File .\experiments\pay-isolation\listen-a2-checkout.test.ps1`. Cette option d'exécution est limitée au processus de test et ne modifie pas la politique Windows persistante.

Le précontrôle invité utilise la configuration Compose effective : Medusa doit publier `127.0.0.1:9000:9000` ; `127.0.0.1:5228:5173` est facultatif. Toute autre publication est refusée. La ligne 5228 reste temporairement commentée dans `compose.guest-local.yaml` ; cette mesure ne résout pas sa réservation. Le contrôle après recréation exige les publications effectivement acceptées au précontrôle. Test ciblé sans Docker ni secrets : `powershell -NoProfile -ExecutionPolicy Bypass -File .\experiments\pay-isolation\guest-local-preflight.test.ps1`.

## Conditions futures

Avant toute proposition de migration : identité et exclusivité de toutes les ressources, environnement construit par liste blanche, fermeture de tous les chemins de connexion avant chargement, dépendances disponibles hors ligne, protection indépendante contre l'hôte et tests réseau positifs/négatifs effectifs, nettoyage par identifiants et labels de l'exécution et preuve de disparition. Tout échec, ambiguïté ou contrôle impossible bloque. Une nouvelle autorisation explicite sera ensuite nécessaire. Aucun `db:migrate` ni migration de liens dans cette tranche.
