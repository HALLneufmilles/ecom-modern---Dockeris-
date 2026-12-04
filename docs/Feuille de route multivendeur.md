# Feuille de route multivendeur — E-commerce / MVDW

## 1. Table des matières

- [2. Tableau de suivi des modifications](#2-tableau-de-suivi-des-modifications)
- [3. Statut et portée](#3-statut-et-portée)
- [4. Décisions acquises et limites](#4-décisions-acquises-et-limites)
  - [Accès du personnel par boutique](#accès-du-personnel-par-boutique)
- [5. Dépendances V1 et préparation minimale](#5-dépendances-v1-et-préparation-minimale)
- [6. Plan V2 proposé](#6-plan-v2-proposé)
  - [6.1. Cadrage et décisions préalables](#61-cadrage-et-décisions-préalables)
  - [6.2. Isolation et deuxième boutique](#62-isolation-et-deuxième-boutique)
  - [6.3. Page commune et parcours entre boutiques](#63-page-commune-et-parcours-entre-boutiques)
  - [6.4. Paiements et autonomie métier](#64-paiements-et-autonomie-métier)
  - [6.5. Validation et ouverture progressive](#65-validation-et-ouverture-progressive)
- [7. Arbitrages encore ouverts](#7-arbitrages-encore-ouverts)
- [8. Modalités de validation et bilan attendu](#8-modalités-de-validation-et-bilan-attendu)
- [9. Pistes différées et décisions non retenues](#9-pistes-différées-et-décisions-non-retenues)
- [10. Références et limites des acquis](#10-références-et-limites-des-acquis)

## 2. Tableau de suivi des modifications

| Date | Statut documentaire | Description | Sections |
|---|---|---|---|
| 04/12/2026 | Première publication documentaire v1 | Consolidation des mises à jour précédentes, indépendance du personnel par boutique et commissions contractuelles. | § 3 à 7 ; suivi et sommaire |
| 03/12/2026 | En attente du prochain commit | B confirmée, alternatives conservées, comptes et lien parent validés en conception, page indépendante, commission contractuelle et historique, déploiements par SHA. | 4–10 |
| 03/12/2026 | En attente du prochain commit | Consolidation après validation utilisateur : architecture B maintenue comme référence, B+ conservée comme variante future, A reléguée au statut de piste conditionnelle ; ajout d’illustrations, clarification des déploiements, de l’usage du code source commun et des interfaces Seller. | 4 à 10 |
| 01/12/2026 | En attente du prochain commit | Concertation B-01-CONCEPTION-MULTIBOUTIQUE-06 : identifiant dédié validé, dépendances V2-02/V2-07 clarifiées, modèle simplifié proposé par Sol. | 4 à 7 |
| 01/12/2026 | En attente du prochain commit | Édition initiale de travail non publiée, B-01-CONCEPTION-MULTIBOUTIQUE-05. Transcription des décisions acquises et proposition de phases/actions V2, dépendances V1, critères ciblés et arbitrages. Reprise des acquis #175–177 et du contexte #178 sans nouvel audit. | Ensemble du document |

## 3. Statut et portée

**Version documentaire : v1 — première publication du 04/12/2026.** Les entrées antérieures retracent les éditions de travail. V2 désigne la cible fonctionnelle multiboutique.

Cette feuille complète la [Feuille de route V1](<Feuille de route.md>) ; elle ne la remplace pas. La consolidation -14 est exclusivement documentaire. La cible B est validée en conception ; l’ouverture des travaux V2 et les critères de chaque action suivent les dépendances ci-dessous. Les décisions déjà validées sont distinguées des modalités proposées et des questions encore ouvertes. Aucun développement B-01/V2, test applicatif, installation, navigateur, opération sur données/services, commit ou push n’est réalisé ou autorisé par cette rédaction.

Le terme « multivendeur » désigne ici **deux ou trois commerçants indépendants, chacun dans sa boutique**, réunis par une page commune. Il ne désigne pas un panier partagé ou une commande distribuée entre vendeurs. Une **entreprise** est l’entité commerciale stable ; un **gestionnaire** est la personne authentifiée qui agit pour elle ; une **boutique** est son périmètre applicatif et commercial. Ces notions ne doivent pas être confondues avec Customer, SalesChannel, StockLocation ou un simple champ de metadata.

## 4. Décisions acquises et limites

### 4.1 Schémas de référence

![Architecture B — boutiques indépendantes](./images/architecture/architecture-b-multiboutique.png)

![Un serveur PostgreSQL managé peut héberger deux bases distinctes](./images/architecture/postgresql-mutualise-deux-bases.png)

![V2 — page commune et boutiques indépendantes](./images/architecture/page-commune-v2-boutiques-independantes.png)

Ces schémas fixent la **référence actuelle** : la feuille de route V2 est écrite pour l’**architecture B**. Ils rappellent aussi qu’un **serveur PostgreSQL mutualisé** peut héberger **plusieurs bases** sans remettre en cause l’indépendance logique des boutiques.

| Sujet | Décision acquise | Limite ou modalité à préciser |
|---|---|---|
| Socle V1 | Seller MVDW natif, storefront JavaScript/Express et design conservés, Medusa 2.19.0, PostgreSQL, médias Medusa/R2 F-19, 30 produits F-14, un compte Administrateur magasin actif et Stripe Checkout actuel. | Pas de montée de version ou refonte imposée pour anticiper V2. |
| Phase A | Clôturée le **30/11/2026**, AUTH-02 sous surveillance passive. | Pas de réouverture générale ; seulement impacts concrets des futurs changements. |
| Architecture B | **Instances Express/Medusa séparées**, **une base PostgreSQL et un rôle SQL distincts par boutique**, **code source commun**. Infrastructure physique éventuellement mutualisée. | Plusieurs déploiements, pas plusieurs forks. La mutualisation physique n’isole pas les pannes de l’hôte ; modalités et coûts différés. **B+** reste une variante future possible (Express mutualisé, boutiques/base séparées), sans effet sur la présente feuille. |
| Alternatives historiques | **A** et **A+** restent conservées pour mémoire ou étude conditionnelle. | Elles ne servent pas de base au plan V2 actuel et ne doivent pas rouvrir la conception sans fait nouveau (coût réel, besoin client, contrainte technique démontrée). |
| Données | Catalogues, stocks, Customers, paniers, commandes et paiements indépendants. | Aucun accès interboutiques implicite ; un compte Customer reste propre à sa boutique, sans connexion unique commune présumée. |
| Identité Seller | Entreprise stable distincte du gestionnaire ; comptes précréés par l’Administrateur technique, nombre fixé au contrat ; pas d’inscription libre ni privilèges Admin au navigateur. | Identifiant dédié ; Medusa Auth + provider personnel et session opaque PostgreSQL validés en conception le 03/12 ; preuve B-01 attendue. Trois profils, un compte commercial actif livré, autres comptes selon contrat ; Service Client strictement consultatif en C. Aucun moteur générique. |
| Entrée commune | **Une seule nouvelle page commune dès le deuxième vendeur**, présentant les vendeurs et quelques produits attractifs, puis accès à chaque storefront spécifique fondé sur le code et design communs. | Sélection, alimentation et apparence de cette nouvelle page à valider ; aucune refonte des boutiques autorisée par ce besoin. |
| Paniers | Panier de chaque boutique conservé lors du changement de boutique selon les protections de session ; **jamais de panier mixte**. | Ce changement de boutique ne donne aucun droit sur le panier d’autrui et ne crée pas de fusion invité/Customer. |
| Achat | **Une Order et un paiement par achat chez un vendeur**, ajout par `variant_id` conservé. | Aucun Offers, `order_group`, découpage ou paiement réparti entre vendeurs. |
| Exploitation | Autonomie des vendeurs pour expéditions, retours et remboursements de leur boutique. | Droits précis, limites, suivi et articulation Stripe/Medusa à arrêter avant réalisation. |
| Connect | Orientation favorable **Stripe Connect Direct Charges**, intégration différée en V2. Commission optionnelle par contrat. | Compatibilité réelle **non démontrée**. Titulaire, calcul, frais, litiges et remboursement de commission à arbitrer. |
| Isolation | Isolation effective des secrets, accès SQL et médias. | Un préfixe R2 seul n’est pas une autorisation ; vérifier les droits effectifs lors de la réalisation. |
| URL | Sous-domaines proposés. | **Non validés** ; choix à arrêter avant réalisation des sessions et du routage. |
| Legacy et paniers invités | Retrait Firebase/Firestore et accès S3 directs ; abandon des données legacy autorisé sans opération externe implicite. Nettoyage des invités après **7 jours depuis la dernière activité**, hors commande ou paiement en cours. | Ne pas supprimer les produits déjà dans Medusa ; ne pas perdre la restauration du panier après fermeture du navigateur pendant la durée permise. |


### Accès du personnel par boutique

L’Administrateur technique précrée le compte Administrateur magasin de chaque boutique conformément au contrat. `/seller` donne accès à son administration commerciale. Les accès restent indépendants entre boutiques. Le Service Client utilisera en phase C un espace distinct et strictement consultatif pour les commandes, paiements, livraisons et anomalies de sa boutique. Toute intervention est transmise à l’Administrateur magasin. Les droits sensibles de ce dernier restent à préciser en C.

## 5. Dépendances V1 et préparation minimale

La phase B V1 reste mono-marchand. Ses treize références sont conservées ; les ajustements précis de critères et leurs justifications figurent dans la **traçabilité B-01 à B-13** de V1. Les phases C puis D restent en place. Ni Connect ni une preuve multi-boutiques ne deviennent des conditions de clôture B.

**Rappel d’exploitation important :** « un seul code source MVDW » ne signifie pas « un seul site ». En architecture B, **le même dépôt Git** et le même code applicatif sont **déployés plusieurs fois**, avec des configurations propres à chaque boutique (nom, médias, secrets, URL, base et éventuellement personnalisations paramétrées). Un correctif sur `server.js` se fait une seule fois dans le dépôt, puis est redéployé vers les services concernés.

| Dépendance V1 | À préparer ou terminer en V1 | Réalisation réservée à V2 |
|---|---|---|
| B-01/B-12 | Entreprise stable, gestionnaire distinct, compte Administrateur magasin précréé par l’Administrateur technique, statut et session du personnel contrôlés par le serveur. | Configurer ces identités dans chaque boutique ; plusieurs gestionnaires seulement après décision métier. |
| B-02/B-05/B-06 | Propriété des 30 produits, liste SKU autorisée, identités Medusa conservées, pages Seller comme base/repli sans réexposer les routes legacy. | Catalogues indépendants ; ne pas attribuer automatiquement ces 30 produits à tous les commerçants. |
| B-03/B-04/B-08/B-09 | Logique métier commune formulaire/CSV, variantes, publication et brouillons privés, stock physique absolu et réservations. | Réutilisation du même code et preuve d’absence d’effet sur l’autre boutique. |
| B-07/B-10 | Tags personnels de l’entreprise, même inutilisés ; propriété des médias dès leur import, File Module/R2 et F-19. | Isolation des accès aux médias et imports entre boutiques. |
| B-11/B-13 | Remplacement effectif puis retrait Firebase/Firestore/S3 direct ; bilan normal Seller/CSV et seuls parcours Customer touchés. | Réutilisation du socle nettoyé, sans réintroduire de passerelle legacy. |
| Phase C | Fonctions métier complémentaires prévues ; propriété stable des commandes et responsabilités à préciser au besoin. | Autonomie opérationnelle de chaque vendeur ; politique de remboursements et suivi financier adaptés à Connect. |
| Phase D | Déploiement/réutilisation, sécurité, sauvegardes et nettoyage des paniers invités à 7 jours avant production. | Déclinaison par boutique, migrations communes et restauration isolée ; étude détaillée à la demande de l’utilisateur. |

**Précision issue de la concertation Sol :** Une entreprise exploitante par boutique, avec un identifiant stable distinct de celui du gestionnaire. L’appartenance des ressources au périmètre de la boutique découle de sa base dédiée : la proposition de Sol est de ne pas ajouter de `company_id` redondant sur chaque produit, variante, stock ou média. Les liens natifs Medusa, le périmètre des fiches gérables et les autorisations serveur restent à respecter. Les tags personnels inutilisés restent liés au profil d’entreprise ; les médias sont rattachés à la boutique dès leur import via le registre local `managed_media`, avec droits effectifs sur R2. Les imports locaux relèvent du contexte serveur de la boutique ; session, contenu, confirmation et reprise restent contrôlés. Les commandes et références historiques restent indépendantes du gestionnaire courant ; en V2 le compte Stripe historique doit être conservé. Ce modèle simplifié était une proposition de Sol, conservée pour mémoire. Arbitrage du 03/12/2026 : conserver un lien explicite Produit–Entreprise au niveau du parent (Module Link privilégié, à qualifier en B-02/B-03), sans dupliquer systématiquement company_id sur les variantes et stocks ; relations natives et autorisations restent nécessaires.

**Contrat CSV à conserver dans chaque boutique :** un fichier et un modèle téléchargeable, aperçu avant écriture métier, une confirmation autorisée liée au contenu, bilan réel ; stock total absolu et non incrément, zéro distinct d’une cellule vide, protection des réservations et recontrôle d’un aperçu périmé ; refus des SKU dupliqués/contradictoires, aucun effacement des produits absents ; fiches incomplètes en brouillon, erreurs et reprises explicites sans doublons ni promesse de retour arrière intégral. Import initial avec descriptions et images ; mise à jour des fiches existantes limitée, dans la proposition à arrêter en B-09, aux prix de base EUR et stocks. Une ligne par variante reste un format proposé, non une nouvelle décision acquise. Images par URL fournisseur via Medusa/R2 ; dossier photos et GS1 restent différés.

**Paiements V1 :** ne pas modifier le checkout pour anticiper Connect sans nécessité établie. La préparation entreprise/gestionnaire évite une propriété financière liée à une personne ; elle n’ordonne ni migration préventive des commandes ni adaptation du provider Stripe en B.

## 6. Plan V2 proposé

Toutes les actions suivantes sont **à réaliser après validation du plan**. Leurs critères décrivent des résultats futurs, pas des capacités déjà démontrées. Les dépendances permettent d’avancer dans l’ordre utile ; elles ne donnent pas d’autorisation de travaux parallèles.

### 6.1. Cadrage et décisions préalables

| Réf. | Action proposée et prérequis | Critère de sortie | Validation proportionnée |
|---|---|---|---|
| **V2-01** | Fixer les règles d’identité et d’exploitation à partir de B-01/B-12 et de l’architecture B acquise : entreprise/compte personnel, nombre contractuel de comptes, provisionnement et URL. | Décisions nécessaires au lot suivant consignées ; Customers indépendants maintenus ; sous-domaines et gestionnaires supplémentaires non présumés. | Examen ChatGPT puis décision utilisateur sur les seuls points ouverts ; aucun audit général. |
| **V2-02** | Arrêter le cadre financier avant toute intégration Connect : titulaire, bénéficiaire, commission facultative, frais, litiges, remboursements et configuration des comptes. | Règles explicites pour commission présente ou absente, assiette, réductions, livraison, taxes, arrondis, remboursements partiels et restitution de commission ; responsabilités acceptées ; taux contractuel général et exceptions par produit/catégorie à définir, consultation par l’Administrateur magasin, modification par nouvel accord, historique daté et taux applicable à chaque vente, prévention du contournement par reclassement. | Validation métier/contractuelle par l’utilisateur ; cette rédaction ne tranche pas les responsabilités juridiques. |

**Ordonnancement confirmé par ChatGPT et Sol :** V2-02 est un prérequis de V2-07, et non de V2-03/V2-04. Les boutiques peuvent être préparées et leur isolation validée avant les arbitrages financiers ; aucune renumérotation ni autorisation de travail parallèle.

### 6.2. Isolation et deuxième boutique

| Réf. | Action proposée et prérequis | Critère de sortie | Validation proportionnée |
|---|---|---|---|
| **V2-03** | Décliner le code commun en deux ensembles Express/Medusa, bases et rôles SQL propres, secrets et accès médias isolés. Dépend de V2-01, du socle B et des choix D nécessaires, à détailler lorsque l’utilisateur le demandera. | Chaque instance utilise ses seules données/configurations ; son rôle applicatif ne lit ni ne modifie la base voisine ; aucun secret ou droit de médias global exposé aux vendeurs. **La variante B+ pourra être réévaluée plus tard si un Express mutualisé apporte un avantage clair**, sans réécrire les objectifs métiers. | Contrôles techniques ciblés des accès effectifs SQL/secrets/R2 et du routage ; mêmes noms de ressources dans deux boutiques sans collision interboutiques. Aucun coût chiffré ici. |
| **V2-04** | L’Administrateur technique enregistre l’entreprise de la deuxième boutique et précrée son compte Administrateur magasin. La boutique dispose de son propre catalogue, inventaire, dictionnaire de tags, espace médias et import CSV. Dépend de V2-03 et B-01 à B-12. | Les opérations manuelles et CSV n’affectent que la boutique concernée ; identités stables et règles B préservées ; changement de gestionnaire sans transfert implicite de propriété. | Parcours Seller représentatif par boutique, refus directs sur ressources étrangères et contrôle d’états avant/après ; réutiliser les preuves B valables, sans rejouer toute B mécaniquement. |

La séparation des bases évite d’imposer un SKU global entre commerçants. Elle ne dispense pas de contrôler les ressources de la boutique courante, les secrets et la configuration serveur. Aucun routage dynamique de bases dans une instance Medusa commune ni RLS transversal n’est requis par l’architecture retenue.

### 6.3. Page commune et parcours entre boutiques

| Réf. | Action proposée et prérequis | Critère de sortie | Validation proportionnée |
|---|---|---|---|
| **V2-05** | Ajouter la seule page commune demandée, avant ouverture du deuxième vendeur, après validation de son apparence et de la sélection/alimentation. Dépend de V2-04. | Vendeurs et quelques produits publiés présentés, liens vers la bonne boutique ; accès direct possible malgré panne de la page commune ; aucun brouillon, Customer ou contenu de gestion exposé ; storefronts existants conservés. | Validation visuelle par l’utilisateur et contrôles ciblés des liens/données publiques. Le mécanisme de sélection reste à décider ; une indisponibilité ne doit pas présenter une fausse disponibilité d’achat. |
| **V2-06** | Garantir navigation entre boutiques et conservation de chaque panier avec les sessions/origines retenues. Dépend de V2-01/V2-03/V2-05. | Retour A → B → A : paniers propres retrouvés selon session ; comptes Customer indépendants ; aucune ligne de B ajoutable au panier A ; AUTH-01 sans fusion et AUTH-02 avec preuve maintenus. | Parcours utilisateur invité puis Customer ciblé ; refus de preuve/session/identifiant provenant d’une autre boutique sur Express et Medusa, et contrôle d’absence de mutation. |

**Proposition de page commune :** utiliser seulement les références publiques nécessaires à la présentation ; aucun catalogue maître, stock commun ni accès central aux données Customer n’est nécessaire au besoin exprimé. La sélection manuelle ou son alimentation automatisée, le traitement des produits retirés et l’état d’une boutique indisponible sont à préciser avant V2-05. Une infrastructure d’agrégation supplémentaire n’est pas décidée. La page commune doit rester indépendante des parcours d’achat ; les URL directes des boutiques restent utilisables si cette page est indisponible et leurs services fonctionnent.

**Sessions :** des sous-domaines/origines distincts constituent la proposition de #177, mais leur séparation effective dépend des cookies, du stockage navigateur et du routage retenus. Ne pas partager les preuves ou élargir les cookies pour contourner un refus. Le retour Checkout doit rejoindre la bonne boutique en conservant le nom d’hôte utilisé au départ, notamment `localhost` ou `127.0.0.1` en local.

### 6.4. Paiements et autonomie métier

| Réf. | Action proposée et prérequis | Critère de sortie | Validation proportionnée |
|---|---|---|---|
| **V2-07** | Établir la compatibilité effective Connect Direct Charges puis réaliser l’intégration cohérente, après V2-02 et V2-03. | Le contexte du compte connecté accompagne toute la chaîne ; une seule Order et un paiement par achat, `variant_id` conservé ; commission conforme au contrat ou absente, taux et compte réellement utilisés conservés dans l’historique ; aucune protection financière supprimée. | Preuve isolée en mode test après autorisation : achat mono-vendeur, webhook répété, compte incohérent refusé, corrélation vérifiée et remboursement selon politique ; poursuite seulement après résultats effectifs. Un échec exige diagnostic et décision avant alternative structurante. |
| **V2-08** | Donner à l’Administrateur magasin, dans les limites arrêtées en C, l’autonomie sur ses commandes, expéditions, retours et remboursements ; réutiliser les fonctions C, compléter ce qui manque. Dépend de V2-04, de C et de V2-07 pour les remboursements Connect. | Seules ses commandes sont accessibles ; droits/limites contractuels appliqués ; historique stable après changement de gestionnaire ou suppression de produit ; états Stripe/Medusa cohérents. | Parcours métier représentatifs, refus d’accès/remboursement étranger, montant restant remboursable et reprise/rejeu ciblés. Les opérations financières suivent un scénario test explicitement autorisé. |

**Exigences de V2-07 à préserver ensemble :**

- Compte destinataire résolu depuis l’entreprise côté serveur, jamais choisi librement par le navigateur ; compte historique du paiement conservé même après changement de configuration.
- Même contexte de compte pour coupons, sessions Checkout, PaymentIntents, charges, lectures, expiration, remboursement et rapprochement.
- Webhooks vérifiés sur le corps brut avec le secret adéquat ; après validation de signature, confronter le compte de l’événement au compte attendu. Ne pas simplement supprimer le refus actuel de `event.account`.
- Preuve et corrélation entre entreprise/boutique, compte Stripe, environnement, session Checkout, Payment Session Medusa, collection, panier, montant et devise avant finalisation. Le retour navigateur n’est pas une preuve de paiement.
- Idempotence : un rejeu ne crée pas une seconde commande ni un second effet financier ; contexte compte/opération/tentative conservé, au-delà de la seule déduplication d’un `event.id`.
- Remboursement autorisé sur la bonne commande et le bon compte, montant disponible contrôlé, traitement explicite de la commission et des opérations effectuées depuis Stripe ; suivi cohérent avec Medusa.

Le constat #177 est une **incompatibilité actuelle sans adaptation**, non une validation de faisabilité complète : provider et lecteurs Stripe sans contexte Connect, refus de `event.account`, champ `stripe_account_id` existant mais insuffisant. Les protections limitées au mode test ne valent pas autorisation de production.

### 6.5. Validation et ouverture progressive

| Réf. | Action proposée et prérequis | Critère de sortie | Validation proportionnée |
|---|---|---|---|
| **V2-09** | Décliner les exigences d’exploitation de D à chaque boutique, lorsque l’utilisateur demande la conception détaillée du déploiement. Dépend de V2-03 et des parcours stabilisés V2-04 à V2-08. | Configuration, migrations du code commun, sauvegarde/restauration et reprise par boutique décrites et validées ; nettoyage invité à 7 jours sans toucher paniers actifs/commandes/paiements en cours ; procédure d’ouverture et de repli sans réexposer le legacy. | Contrôles ciblés sur environnement autorisé et données jetables pour restauration/nettoyage ; pas d’opération destructive sur les données réelles. Coûts et choix détaillés restent différés jusque-là. |
| **V2-10** | Présenter le bilan et obtenir l’autorisation d’ouvrir le deuxième vendeur avec sa page commune, puis éventuellement le troisième selon le même modèle. Dépend de V2-05 à V2-09 et des décisions ouvertes concernant la livraison. | Aucune décision bloquante non tranchée ; preuves effectives des parcours touchés et limites recensées ; accord utilisateur avant ouverture. Le troisième vendeur n’impose aucune nouvelle architecture. | Bilan par action avec résultats réussi/échoué/bloqué/non validé ; contrôler seulement les différences de configuration du troisième et les nouveaux impacts démontrés, sans rejouer une campagne déjà concluante sans fait nouveau. |

L’ouverture publique ne découle ni de la clôture A ni de la rédaction de ce plan. Le séquencement proposé n’impose pas de commencer V2 pendant B ; il identifie les dépendances à reprendre quand la réalisation V2 sera validée.

**Complément financier V2-02 / V2-07 (03/12/2026).** Remise commerciale gérée par l’Administrateur magasin et commission MVDW sont distinctes. Taux optionnel contractuel configuré par l’Administrateur technique et consultable par l’Administrateur magasin ; changement uniquement sur accord, conservation des anciennes valeurs, date d’effet et référence du contrat. Taux général et exceptions par produit/catégorie à préciser ; pas de taux réel décidé. Le taux de chaque vente est conservé, y compris en cas de modification ultérieure du catalogue. Un accès technique complet ne permet pas de promettre une impossibilité absolue de modification : traçabilité et rapprochement nécessaires. Assiette, frais, taxes, livraison, arrondis, remboursements et droits précis restent ouverts. V2-02 précède V2-07 mais ne bloque pas V2-03/04.

![Remise et commission distinctes](./images/conception/commission.png)

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*

![Accès indépendants](./images/conception/page-independante.png)

## 7. Arbitrages encore ouverts

| Question | Proposition ou limite actuelle | À trancher avant |
|---|---|---|
| Mécanisme d’authentification Seller, secrets et sessions | Identifiant dédié (et non adresse e-mail de connexion) validé le 01/12/2026 ; un acteur distinct ne suffit pas à démontrer l’indépendance `emailpass`. L’interface Seller MVDW reste la porte d’entrée prévue ; Medusa Admin n’est pas l’outil vendeur imposé. | B-01, puis application en V2-01. |
| Nombre contractuel de comptes et plusieurs gestionnaires | Distinguer une entreprise de ses gestionnaires ; ne pas interpréter le contrat comme inscription libre ou comptes illimités. Plusieurs gestionnaires restent facultatifs. | Toute création de gestionnaire supplémentaire, V2-01/V2-04. |
| URL et cookies | Sous-domaines proposés, sans décision ; choix à confronter à la conservation des paniers et à l’isolation des sessions. | V2-03/V2-06. |
| Page commune | Sélection publique limitée recommandée ; origine des données, mise à jour, indisponibilité et apparence à valider. | V2-05 ; aucune refonte des storefronts présumée. |
| Connect et commission | Titulaire de plateforme, bénéficiaire, compte connecté/configuration, activation, Dashboard, calcul complet et absence éventuelle de commission. | V2-02 puis V2-07. |
| Responsabilités et remboursements | Frais, litiges, soldes négatifs, limites des gestionnaires, remboursement de commission et synchronisation Stripe/Medusa non arrêtés. | V2-02/V2-08. |
| Déploiement et coûts | Comparaison illustrative réalisée le 02/12 (Infrastructure 14.7) ; dimensionnement réel et devis restent ouverts. | Réalisation des éléments V2-03/V2-09 qui en dépendent. |
| Réutilisation ciblée de plugin | Seulement si avantage réel sur une réalisation simple et licence vérifiée pour le composant précis ; aucune adoption globale. | Introduction éventuelle d’un composant, pas comme préalable systématique à B. |

**Divergences déjà réglées :** l’alternative instance commune versus instances séparées et le choix Customer commun versus indépendant, encore ouverts dans #177, sont tranchés en faveur de l’architecture B et de Customers indépendants. Ne pas rouvrir ces questions ni leurs audits sans fait concret. Les restrictions de rédaction #178 avaient été remplacées par l’autorisation exceptionnelle -05, désormais terminée. Le 03/12, B est confirmée, B+ reste future, A conditionnelle et A+ différée faute de solution v2 démontrée.

## 8. Modalités de validation et bilan attendu

**Aucune validation applicative exécutée dans cette mission documentaire.** Les scénarios du plan sont futurs. La compatibilité Connect, l’isolation multiboutique et les intégrations restent **non validées à l’exécution**.

Pour chaque lot effectivement réalisé, conserver les résultats acquis et sélectionner les contrôles à partir des changements réels. Distinguer inspection du code, test simulé, test technique d’intégration et validation sur site par l’utilisateur. Après modification serveur, recharger le service concerné avant validation normale ; une correction ou un contournement n’est pas un résultat validé tant que sa cause n’est pas traitée et contrôlée.

Les familles prévisionnelles recensées dans #177 restent des repères, **sans demande d’exécution maintenant** : Seller `f07` à `f13` ; F-19 et cycle `managed-media` pour médias/suppression ; authentification et paniers (`cart-customer-auth`, `stale-customer-cart`, `guest-cart-tabs`) pour retrait Firebase ; preuves et accès aux paniers (`guest-cart-proof`, `cart-access`, protections Store Medusa) pour les changements effectifs de sessions ; provider Checkout, lecteurs/corrélation Stripe, reçus, remboursements et rejeu pour Connect. Les fichiers/commandes exacts seront établis lors de l’implémentation, sur les tests alors présents, sans les inventer à partir de ce plan.

Les tests longs, visuels ou sur services non isolés restent à l’utilisateur ; les tests courts et sûrs suivent les autorisations du projet. Aucun paiement, compte ou commande persistante ne doit être créé sans scénario autorisé. AUTH-02 reste une réserve passive ; une modification effective d’authentification justifie une non-régression ciblée, pas une enquête générale sur l’échec historique.

Le bilan de chaque lot doit mentionner actions réalisées, preuves et limites, résultats **réussi / échoué / bloqué / non validé**, décisions restantes et effets sur l’autre boutique. Une preuve simulée ou un scénario ignoré ne valide pas un parcours réel. Ne pas répéter des contrôles conclusifs sans élément nouveau.

## 9. Pistes différées et décisions non retenues

La TODO demeure privée. Ses idées de dossier photos, GTIN/EAN/GS1, conversion avancée de fichiers fournisseurs, lecteurs de codes-barres et liaison ERP/caisse sont conservées comme pistes facultatives, **pas comme exigences de clôture V2**. Aucune idée n’est supprimée par cette rédaction.

Les choix étudiés #176/#177 restent tracés :

- **MercurJS complet / Bazaar complet :** non retenus pour V1/V2 ; leurs couplages et contrats Offers/`order_group` ne correspondent pas au besoin. Aucun paiement multi-vendeur ni catalogue maître ajouté.
- **Tech-Labi et fork DrunkOldDog :** non retenus globalement ; des principes ou composants peuvent être réutilisés si avantage et licence vérifiés. Les filtres de listes observés ne démontrent pas toutes les autorisations, et les patches Admin ne répondent pas directement aux pages Seller sans privilèges Admin navigateur.
- **Pevey Access / Medusa Permissions :** aucun moteur de rôles supplémentaire sans besoin concret ; une permission d’action ne définit pas la propriété d’une ressource.
- **Vendora :** référence conceptuelle Connect, pas composant Medusa intégrable ni preuve de compatibilité.
- **Instance/base commune, RLS transversal, schémas ou bases sélectionnés dynamiquement :** alternatives étudiées conservées pour mémoire, non retenues après décision architecture B ; aucune suppression de leur trace, aucun travail sur ces pistes dans le plan actuel.
- **B+ et futures évolutions Medusa :** conserver la piste d’un Express mutualisé au-dessus de boutiques séparées et réexaminer cette option si une future évolution de Medusa ou de l’hébergement managé change significativement le rapport coût/maintenance.
- **Stripe propre à chaque boutique sans Connect :** alternative évoquée dans #177 si commission et gestion Connect ne sont finalement pas nécessaires ; aucune substitution décidée à l’orientation Direct Charges. Une réorientation demanderait concertation et validation.

**Aucune idée historique n’est supprimée dans cette édition.** Si une idée devient incompatible lors de la concertation, consigner la proposition motivée et ses impacts, conserver son historique et attendre l’accord explicite avant suppression effective.

## 10. Références et limites des acquis

Cette rédaction réutilise les acquis sans nouvelle recherche technique, audit de code, installation ou test. Les observations et versions ci-dessous sont celles des rapports, **pas une vérification actualisée des projets externes**.

- [#175 — concertation initiale](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/175) et [#176 — étude préalable](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/176) : acquis repris via le contexte utilisateur et #177, sans relire intégralement ni refaire leurs analyses.
- [#177 — rapport de concertation](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/177#issuecomment-7313188226) : comparaison des solutions, dépendances V1, identité Seller, architecture et chaîne financière. Rapport consulté pour cette rédaction.
- [#178 — contexte de rédaction](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/178) : prompt consulté ; échec pour quota épuisé selon l’utilisateur, aucun résultat repris comme acquis. B-01-CONCEPTION-MULTIBOUTIQUE-05 remplace ses restrictions contradictoires ; aucune V2 locale préexistante constatée à la lecture initiale.

| Sources déjà étudiées et conservées | Résultat et limite repris de #176/#177 |
|---|---|
| [Tech-Labi manifeste](https://github.com/Tech-Labi/medusa-marketplace-plugin/blob/dev/package.json), [licence](https://github.com/Tech-Labi/medusa-marketplace-plugin/blob/dev/LICENSE), [patch Admin](https://github.com/Tech-Labi/medusa-marketplace-plugin/blob/dev/src/patch-admin.ts), [fork](https://github.com/DrunkOldDog/medusa-multistore-plugin/blob/dev/package.json) | Tech-Labi 0.66.0, Medusa ^2.22.0, Node ≥22.22.0, Apache-2.0 ; fork 0.50.0, Medusa ^2.11.1, Node ≥20. Plages de versions et code inspecté ne démontrent pas la compatibilité effective avec 2.19.0. Branches mobiles. |
| [Mercur licence 2.4.1](https://github.com/mercurjs/mercur/blob/v2.4.1/LICENSE), [configuration](https://github.com/mercurjs/mercur/blob/v2.4.1/packages/core/src/with-mercur.ts), [Offers](https://www.mercurjs.com/updates/mercur-2-2-0-release), [Bazaar licence au commit étudié](https://github.com/Cubitrek/bazaar-commerce/blob/e02290edae744f4c8322eb8adc6caf405f305a23/LICENSE) | Mercur MIT, Bazaar Apache-2.0 ; incompatibilités et couplages acquis, intégration globale écartée. Parseur CSV Bazaar identifié comme piste ciblée, sans adoption ou compatibilité démontrée. |
| [Pevey](https://pevey.com/medusa-plugin-access/), [Medusa Permissions](https://github.com/tax1driver/medusa-permissions/blob/master/package.json), [Vendora](https://github.com/kachicelestine/multi-tenant-ecommerce/blob/main/package.json) | Permissions 1.0.2 déclarait MIT/Medusa ^2.13.0 et UI 4.0.25 différente de 4.2.1 ; licences Pevey et Vendora non établies. Vendora n’utilise pas Medusa dans le manifeste inspecté. |
| [Medusa/Rigby multitenant](https://medusajs.com/blog/multi-tenant-rigby), [tutoriel RLS](https://www.rigbyjs.com/blog/multi-tenancy-in-medusa), [PostgreSQL RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) | Sales channels ≠ autorisations Seller ; RLS et propagation de contexte ne constituent pas une solution prête à intégrer. L’architecture B est désormais décidée. |
| [Stripe Direct Charges / Checkout](https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=stripe-hosted), [contexte API](https://docs.stripe.com/connect/authentication), [webhooks](https://docs.stripe.com/webhooks), [Event](https://docs.stripe.com/api/events/object), [types de charges](https://docs.stripe.com/connect/charges) | Possibilité de principe d’un paiement sur compte connecté avec commission facultative ; intégration MVDW non démontrée. #177 signalait les pages spécifiques Connect webhooks inaccessibles via l’outil et s’appuyait sur la documentation générale. Aucun contrôle nouveau ici. |

Les références n’autorisent ni l’ajout d’une dépendance ni une opération sur les services. Le bilan documentaire sera examiné avant les commits. Les travaux B et V2 n’ont pas commencé.
