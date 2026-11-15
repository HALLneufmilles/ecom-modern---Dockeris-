# Banc expérimental PAY — R6.4.3

## Sommaire

- Précontrôle statique
- Étapes non implémentées
- Conditions futures

## Suivi

| Version | Modification |
| --- | --- |
| Expérimental | Précontrôle sans Docker ni migration. |

## Précontrôle statique

Depuis la racine : `node experiments/pay-isolation/preflight.cjs`. Le code 2 signifie explicitement **bloqué**, même si les fichiers sont présents. Aucun secret ou URL n'est affiché. Le programme ne démarre aucun processus Medusa, ne lit aucun `.env`, ne contacte aucune base et ne crée ni ne supprime de ressource. La configuration construite en mémoire est une proposition de données, pas une configuration Medusa fonctionnelle. Les fonctions de contrôle sont testées avec des objets simulés ; elles ne contrôlent pas Docker automatiquement.

## Étapes non implémentées

Le banc envisagé utilise deux conteneurs neufs, images locales identifiées par digest, un réseau bridge dédié `internal`, sans port publié ni volume métier, sans socket Docker ni privilège, avec labels et noms uniques. Aucun lanceur de création, de nettoyage ou de migration n'est fourni : les preuves réelles d'identité, d'accès, de refus et de disparition restent à concevoir et exécuter. Les contrôles simulés ne constituent pas ces preuves. Les options des modules injectés, les connexions préenregistrées, le driver et les liens doivent être inventoriés avant chargement ; la liste vide de modules ne désactive pas les modules par défaut.

Une piste indépendante du drapeau `internal` est une VM jetable dédiée, avec pare-feu à l'intérieur de cette VM limitant les sorties du banc au PostgreSQL jetable, sans modifier les services existants. Sa disponibilité, son périmètre, les routes IPv4/IPv6, DNS et les refus effectifs vers hôte, services métier et Internet doivent être démontrés localement. Aucun pare-feu n'est configuré ici ; un test de refus ponctuel ne suffit pas à prouver une règle exhaustive. Une autre protection locale équivalente peut être étudiée selon l'environnement.

## Conditions futures

Avant toute proposition de migration : identité et exclusivité de toutes les ressources, environnement construit par liste blanche, fermeture de tous les chemins de connexion avant chargement, dépendances disponibles hors ligne, protection indépendante contre l'hôte et tests réseau positifs/négatifs effectifs, nettoyage par identifiants et labels de l'exécution et preuve de disparition. Tout échec, ambiguïté ou contrôle impossible bloque. Une nouvelle autorisation explicite sera ensuite nécessaire. Aucun `db:migrate` ni migration de liens dans cette tranche.
