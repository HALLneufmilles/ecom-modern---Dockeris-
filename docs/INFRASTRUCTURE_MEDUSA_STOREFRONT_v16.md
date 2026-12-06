# INFRASTRUCTURE MEDUSA + STOREFRONT — v16

## Table des matières

- [Suivi des modifications](#suivi-des-modifications)
1. [Rôle des composants](#1-rôle-des-composants)
2. [Les stockages à ne pas confondre](#2-les-stockages-à-ne-pas-confondre)
3. [Emails : trois notions différentes](#3-emails--trois-notions-différentes)
   - [3.1 Boîte mail professionnelle](#31-boîte-mail-professionnelle)
   - [3.2 Email transactionnel](#32-email-transactionnel)
   - [3.3 Email marketing](#33-email-marketing)
4. [Stockage médias et bande passante](#4-stockage-médias-et-bande-passante)
   - [4.1 Cloudflare R2 — choix officiel pour les médias](#41-cloudflare-r2--choix-officiel-pour-les-médias)
     - [4.1.1 Flux réel des images : Medusa → R2 → storefront](#411-flux-réel-des-images--medusa--r2--storefront)
     - [4.1.2 Configuration locale F-19](#412-configuration-locale-f-19)
     - [4.1.3 Politique d’upload actuelle](#413-politique-dupload-actuelle)
     - [4.1.4 Cycle de vie des médias gérés](#414-cycle-de-vie-des-médias-gérés)
     - [4.1.5 Validation manuelle F-19](#415-validation-manuelle-f-19)
     - [4.1.6 Limites connues et suites](#416-limites-connues-et-suites)
     - [4.1.7 Caractéristiques et coûts R2](#417-caractéristiques-et-coûts-r2)
   - [4.2 Scaleway Object Storage — alternative France / Union européenne](#42-scaleway-object-storage--alternative-france--union-européenne)
   - [4.3 Render](#43-render)
5. [Configuration production retenue pour l’étude](#5-configuration-production-retenue-pour-létude)
6. [Pourquoi le mode shared est retenu au départ](#6-pourquoi-le-mode-shared-est-retenu-au-départ)
7. [Options retenues et alternatives à conserver](#7-options-retenues-et-alternatives-à-conserver)
8. [Risque d’évolution des services tiers](#8-risque-dévolution-des-services-tiers)
9. [Projet, hébergement et archivage](#9-projet-hébergement-et-archivage)
10. [Démonstrateur commercial vs boutique client](#10-démonstrateur-commercial-vs-boutique-client)
11. [Évolution possible](#11-évolution-possible)
12. [Principes commerciaux et avantages de l’architecture](#12-principes-commerciaux-et-avantages-de-larchitecture)
13. [Propriété et réutilisation du code](#13-propriété-et-réutilisation-du-code)
14. [Socle e-commerce MVDW configurable et évolution multi-vendeur](#14-socle-e-commerce-mvdw-configurable-et-évolution-multi-vendeur)
    - [14.7 Déploiements multiboutiques et authentification](#147-déploiements-multiboutiques-et-authentification--conception-du-03122026)
      - [B-01 en service local](#b-01-en-service-local)
      - [B-02 en service local](#b-02-en-service-local)
     - [Responsabilités d’exploitation et accès du personnel](#responsabilités-dexploitation-et-accès-du-personnel)
15. [Architecture locale Docker / Docker Compose](#15-architecture-locale-docker--docker-compose)
    - [15.12 PostgreSQL : module guest-order-access et migrations](#1512-postgresql--module-guest-order-access-et-migrations)
    - [15.13 Comprendre MedusaJS, PostgreSQL, les conteneurs et les données](#1513-comprendre-medusajs-postgresql-les-conteneurs-et-les-données)
    - [15.14 Bac à sable PostgreSQL jetable — démarche et bilan R6.4.22](#1514-bac-à-sable-postgresql-jetable--démarche-et-bilan-r6422)
    - [15.14.6 Capture R6.3 : tracer les modifications dans le bac à sable](#15146-capture-r63--tracer-les-modifications-dans-le-bac-à-sable)
    - [15.14.7 Protéger la capture R6.3 : rôles et droits PostgreSQL](#15147-protéger-la-capture-r63--rôles-et-droits-postgresql)
    - [15.14.8 Laboratoire A2 réutilisable : image Linux, campagnes successives et fin du transfert massif Windows](#15148-laboratoire-a2-réutilisable--image-linux-campagnes-successives-et-fin-du-transfert-massif-windows)
    - [15.14.9 Ce que le laboratoire A2 valide désormais, et ce qu’il ne valide pas encore](#15149-ce-que-le-laboratoire-a2-valide-désormais-et-ce-quil-ne-valide-pas-encore)
    - [15.14.10 État A2 du 15/11/2026 : validation et activation locale](#151410-état-a2-du-15112026--validation-et-activation-locale)
    - [15.14.11 État A2 du 16/11/2026 : intégration invitée préparée et validations ciblées](#151411-état-a2-du-16112026--intégration-invitée-préparée-et-validations-ciblées)
    - [15.14.12 Étape 5 A2 du 16/11/2026 : mise en service technique locale et validations](#151412-étape-5-a2-du-16112026--mise-en-service-technique-locale-et-validations)
    - [15.15 Les trois environnements du projet](#1515-les-trois-environnements-du-projet)
      - [15.15.1 Le laboratoire A2](#15151-le-laboratoire-a2)
      - [15.15.2 L'infrastructure réelle locale](#15152-linfrastructure-réelle-locale)
      - [15.15.3 Comparaison et distinction avec la production](#15153-comparaison-et-distinction-avec-la-production)
    - [15.16 Validations A3-04 / SEC-01 : méthode intermédiaire sur l’infrastructure réelle locale](#1516-validations-a3-04--sec-01--méthode-intermédiaire-sur-linfrastructure-réelle-locale)
      - [15.16.1 Pourquoi ne pas utiliser systématiquement le laboratoire A2 ?](#15161-pourquoi-ne-pas-utiliser-systématiquement-le-laboratoire-a2-)
      - [15.16.2 Comptes, ressources et secrets de test](#15162-comptes-ressources-et-secrets-de-test)
      - [15.16.3 Séparation des scénarios selon leur risque](#15163-séparation-des-scénarios-selon-leur-risque)
      - [15.16.4 Répartition entre Codex, Playwright et validation humaine](#15164-répartition-entre-codex-playwright-et-validation-humaine)
      - [15.16.5 Résultats acquis au 30/11/2026 et portée exacte](#15165-résultats-acquis-au-30112026-et-portée-exacte)
      - [15.16.6 Difficultés observées et traitement approprié](#15166-difficultés-observées-et-traitement-approprié)
      - [15.16.7 Méthode à réutiliser sur les prochains projets](#15167-méthode-à-réutiliser-sur-les-prochains-projets)
16. [Paiement Stripe, webhook et création d’Order Medusa](#16-paiement-stripe-webhook-et-création-dorder-medusa)
    - [16.14 Statut du paiement invité dans la phase A](#1614-statut-du-paiement-invité-dans-la-phase-a)
    - [16.15 Accès aux Orders invitées : jetons et sessions internes](#1615-accès-aux-orders-invitées--jetons-et-sessions-internes)
    - [16.16 État du parcours Stripe Checkout A2 au 15/11/2026](#1616-état-du-parcours-stripe-checkout-a2-au-15112026)
    - [16.17 Préparation du paiement invité au 16/11/2026 : raccordements, sécurité et limites](#1617-préparation-du-paiement-invité-au-16112026--raccordements-sécurité-et-limites)
    - [16.18 Mise en service technique locale A2 au 16/11/2026 : configuration, protections et limites](#1618-mise-en-service-technique-locale-a2-au-16112026--configuration-protections-et-limites)
     - [16.18.5 Réactivation du paiement invité après recréation des services locaux](#16185-réactivation-du-paiement-invité-après-recréation-des-services-locaux)
    - [16.19 Validation du parcours d’achat invité du 18/11/2026](#1619-validation-du-parcours-dachat-invité-du-18112026)
    - [16.20 Reprise quotidienne de l’infrastructure réelle locale — validation du 20/11/2026](#1620-reprise-quotidienne-de-linfrastructure-réelle-locale--validation-du-20112026)
    - [16.21 Avancement de A2-OPERATIONNEL-01 au 20/11/2026 et clôture locale restant à réaliser](#1621-avancement-de-a2-operationnel-01-au-20112026-et-clôture-locale-restant-à-réaliser)
      - [16.21.1 Avancement des étapes 1 à 6](#16211-avancement-des-étapes-1-à-6)
      - [16.21.2 Corrections ciblées du Checkout validées le 20/11/2026](#16212-corrections-ciblées-du-checkout-validées-le-20112026)
      - [16.21.3 Étape 6.4 : verrouillage et bilan](#16213-étape-64--verrouillage-et-bilan)
      - [16.21.4 État des fonctionnalités PAY et limites de la clôture](#16214-état-des-fonctionnalités-pay-et-limites-de-la-clôture)
17. [Sources techniques principales](#17-sources-techniques-principales)

---

## Suivi des modifications

| Version | Date de publication | Modification | Chapitre / paragraphe concerné |
|---|---|---|---|
| v16 | 06/12/2026 | Qualification du Module Link Produit–Entreprise, installation locale ciblée A2, droits du rôle applicatif et mise en service B-02. | § 14.7, sommaire |
| v15 | 06/12/2026 | Accès du personnel B-01 livré, migrations ciblées, laboratoire jetable et mise en service locale sous A2. | § 14.7 ; sommaire |
| v14 | 04/12/2026 | Consolidation des travaux en attente, responsabilités d’exploitation, préparation des comptes et séparation des interfaces. | § 14.5–14.7 ; sommaire |
| v14 | 04/12/2026 | 03/12/2026 — Limitation de la largeur d’affichage des illustrations à deux tiers de la zone de lecture, proportions conservées. | Toutes les illustrations |
| v14 | 04/12/2026 | 03/12/2026 — Comparaison datée des coûts et services, déploiements communs, isolation, sessions Seller conçues et limites. | 5 ; 14.5–14.7 ; sommaire |
| v14 | 04/12/2026 | 03/12/2026 — Consolidation documentaire après validation utilisateur : architecture B confirmée comme référence, B+ conservée comme variante future, précisions sur le déploiement d’un même code source, Seller via formulaires MVDW, distinction remise/commission, illustrations architecturales et note de veille sur une future évolution de Medusa. | `14.5.1` ; `14.6` ; rappels 10 à 14 |
| v14 | 04/12/2026 | 01/12/2026 — Alignement de la cible V2 sur les instances séparées, Seller natif et identifiant dédié ; précision de l’isolation des médias, des frontières de déploiement et de Connect. Conservation des hypothèses antérieures pour mémoire, sans nouveau chiffrage ni validation. | 1 ; 4.1.6 ; 5 ; 14.5–14.6 |
| v14 | 04/12/2026 | 30/11/2026 — Conservation de la méthode de validation intermédiaire A3-04/SEC-01 : choix motivé entre laboratoire jetable et tests ciblés sur l’infrastructure réelle locale, comptes et paniers de test, gestion locale des identifiants, Playwright exécuté par Codex, séparations des scénarios sûrs/sensibles, preuves obtenues, limites et règles de réutilisation. Aucun nouveau commit ni changement de version n’est affirmé. | `15.16.1–15.16.7` ; table des matières |
| v13 | 21/11/2026 | 20/11/2026 — Complément pédagogique sur le verrouillage 6.4 : métaphore de la caisse, distinction entre fermeture du navigateur/PC client et fermeture des nouveaux paiements invités, schéma du traitement serveur indépendant du navigateur, cas attendus après verrouillage et rôle futur de PAY-03 / Resend. Distinction entre comportements attendus et preuves acquises. | `16.21.3` |
| v13 | 21/11/2026 | 20/11/2026 — Reprise réussie après veille prolongée, corrections du message d’attente de livraison et du récapitulatif Checkout en lecture seule validées dans les deux parcours. Actualisation de l’avancement A2-OPERATIONNEL-01 jusqu’à 6.3, de la situation des fonctionnalités PAY et du plan 6.4 approuvé mais non exécuté ; distinction entre clôture locale, clôture globale A2 et ouverture publique. | `15.14.12` ; `16.13` ; `16.19.4` ; `16.20.3–16.20.4` ; `16.21` ; table des matières |
| v13 | 21/11/2026 | 20/11/2026 — Autorisation explicite sur Express avec les trois fichiers Compose reconnus : correction A2-LOCAL-RESTART-CORRECTION-01, tests ciblés réussis et validation locale de l’activation, du diagnostic et de la synchronisation Stripe, puis du cycle arrêt/redémarrage sans recréation ni nouvelle synchronisation. Procédure quotidienne et limites documentées ; cause historique de la divergence Stripe inconnue. | `16.18.5` ; `16.20` ; renvois ciblés `16.7`, `16.18`, `16.19` ; table des matières |
| v13 | 21/11/2026 | 18/11/2026 — Documentation de la procédure locale de réactivation temporaire du paiement invité sur Express après recréation des services A2 : diagnostic, surcharge Compose transmise en mémoire, recréation ciblée réussie et validation fonctionnelle obtenue avec la commande nº 44. | `16.18.5 Réactivation du paiement invité` ; table des matières |
| v13 | 21/11/2026 | 18/11/2026 — Distinction entre laboratoire A2 jetable, infrastructure réelle locale et production, avec deux schémas. Correction des formulations ambiguës et renvois datés aux résultats postérieurs sans effacer les bilans historiques. Documentation des corrections de synchronisation Stripe et du contrôle du port 5228 ; validation du parcours normal invité avec la commande nº 44 et comparaison avec la nº 43. | `15.15` ; `15.14.12` ; `16.7` ; `16.14–16.18` (clarifications ciblées) ; `16.19` ; table des matières ; deux images `./images/architecture/15-15-*.png` |
| v12 | 16/11/2026 | Clôture de l'étape 5 `A2-OPERATIONNEL-01` dans son périmètre technique **local** : inventaire et sauvegarde protégée de PostgreSQL principal, ajout ciblé de deux tables de sécurité et droits minimaux, génération de trois clés distinctes hors dépôt, injection limitée aux services prévus, confinement réseau local, recréation des services et contrôles réels des communications Express–Medusa. Présentation des résultats 5.1–5.6, des scripts concernés et des limites : restauration complète non testée, Checkout invité verrouillé, achat Stripe invité et ouverture publique non validés. Conservation de l'état historique v11 et des décisions précédentes. | `15.14.12 Étape 5 A2` ; `16.18 Mise en service technique locale` ; renvois de situation depuis `15.14.11` et `16.17` ; table des matières |
| v11 | 16/11/2026 | Regroupement des modifications en attente depuis v10 : précisions du 15/11 sur les limites anti-abus de l’échange invité (seuils, compteurs PostgreSQL, IP partagées, proxys de confiance et information à prévoir pour commerçants et visiteurs). Ajout du bilan A2-OPERATIONNEL-01 : préparation inactive des raccordements Express–Medusa et du parcours Stripe invité, 32 tests techniques et 24 tests PostgreSQL jetables réussis, limites et autorisations nécessaires avant activation locale. Actualisation des formulations historiques qui ne décrivent plus l’état courant ; aucune ouverture des achats invités. | `15.14.11 État A2 du 16/11/2026` ; `16.14 Paiement invité` ; `16.15 Accès aux Orders invitées` ; `16.17 Préparation du paiement invité` ; table des matières |
| v10 | 15/11/2026 | Actualisation de l’état A2 : séparation des Payment Collections validée sur ressources jetables puis activée localement, rôle PostgreSQL restreint, synchronisation de signature Stripe CLI, commandes tests nº 40–42 et retour navigateur corrigé. PAY-01, PAY-02 et A2 restent ouverts. | `15.14.10 État A2 du 15/11/2026` ; `16.7 Développement local` ; `16.9 Retour navigateur` ; `16.16 État du parcours Checkout A2` ; table des matières |
| v10 | 15/11/2026 | 07/11/2026 — Ajout du fonctionnement du laboratoire A2 réutilisable : fin du transfert massif des dépendances Windows, réutilisation d’une image Linux locale, déroulement des deux campagnes successives, résultats validés sur le PC et limites restantes. Ajout du schéma explicatif correspondant. | `15.14.8 Laboratoire A2 réutilisable`, `15.14.9 Ce que le laboratoire A2 valide désormais`, table des matières ; image `./images/architecture/15-14-8-image-linux-reutilisable.png` |
| v10 | 15/11/2026 | 06/11/2026 — Clarification du vocabulaire « capture R6.3 » et de ses composants techniques ; explication pédagogique des rôles PostgreSQL, des comptes et mots de passe, des risques liés à la propriété des tables et de la séparation autorisée uniquement en bac à sable. | `15.14.7 Rôles et droits PostgreSQL` ; table des matières |
| v10 | 15/11/2026 | 06/11/2026 — Complément sur la capture transactionnelle R6.3 : distinction avec la restauration du schéma, triggers PostgreSQL, journal des modifications, métaphore de l’entrepôt, validation expérimentale sur sept tables et limites avant intégration durable. Clarification du caractère historique du contrôle R6.4.22. | `15.14.5 Limites de R6.4.22`, `15.14.6 Capture R6.3` ; table des matières |
| v10 | 15/11/2026 | 06/11/2026 — Ajout pédagogique sur la séparation des conteneurs MedusaJS et PostgreSQL, le serveur/la base/le schéma/les tables/les index/les archives et les migrations ; métaphores du magasin et de l’entrepôt, de la maison et de la voiture ; méthode, incidents, preuves et résultat de la restauration PostgreSQL jetable R6.4.22. | `15.13 Comprendre les composants et les données`, `15.14 Bac à sable PostgreSQL jetable` ; table des matières |
| v9 | 30/10/2026 | Documentation du module interne `guest-order-access`, des jetons/sessions invitées, des deux migrations PostgreSQL et de leur application contrôlée ; statut du paiement invité et choix futur de Resend pour les e-mails transactionnels. | `3.2 Email transactionnel`, `5.1 Configuration production`, `7. Options`, `14.4 Providers`, `15.12 PostgreSQL`, `16.14 Paiement invité`, `16.15 Orders invitées` |
| v8 | 09/10/2026 | Mise à jour de la référence de tests Playwright à 35 scénarios déclarés et documentation du reset Checkout, de la remise à zéro de la livraison entre sessions Checkout et du remplacement exclusif Standard ↔ Express. | `16. Paiement Stripe, webhook et création d’Order Medusa` — `16.13 Tests associés` |

---

> Document technique de référence pour l’infrastructure e-commerce basée sur Medusa et son storefront.
> Le `README.md` principal reste centré sur l’utilisation quotidienne, le démarrage, l’arrêt, le développement, les tests et la maintenance courante.
>
> **Version documentaire : v16 — publication du 06/12/2026.**
> **Dernière mise à jour des tarifs et choix de stockage médias : septembre 2026.**
> Les tarifs externes doivent être revérifiés avant tout devis client.
>
> **Schémas :** les images utilisées dans ce document sont stockées dans `./images/architecture/` et `./images/conception/`.

---

## 1. Rôle des composants

<img src="./images/architecture/01-medusa-overview.png" alt="Vue d’ensemble de Medusa et objectif du projet" style="max-width: 66.67%; height: auto;">

| Élément | Son rôle concret |
| --- | --- |
| **Storefront** | Le site que voit le client : accueil, catalogue, fiches produits, panier et checkout. Dans notre cas, il s’agit du front de la boutique. |
| **Serveur Medusa** | Le cerveau e-commerce côté serveur. Il expose les API et exécute la logique liée aux produits, paniers, commandes, promotions, clients, stocks et retours. |
| **Worker Medusa** | Effectue les tâches de fond qui ne doivent pas ralentir le serveur principal : traitements asynchrones, événements, automatisations et tâches planifiées. |
| **PostgreSQL** | La **mémoire permanente** de la boutique : produits, commandes, clients, stocks, promotions et paniers. C’est la donnée commerciale essentielle. |
| **PITR PostgreSQL** | *Point-In-Time Recovery*. Permet de restaurer la base à un instant précis après une erreur ou une panne, par exemple « revenir à 14 h 37 ». |
| **Redis** | Mémoire très rapide et temporaire utilisée pour le cache, les événements, les verrous et d’autres opérations techniques. **Ce n’est pas notre base commerciale principale.** |
| **S3 / Object Storage** | Stocke les images produits et autres fichiers. Medusa y accède via son File Module et un provider compatible S3 ; Cloudflare R2 est le service de stockage de référence actuel. Notre référence commerciale est **50 Go de stockage médias**. |
| **Sauvegardes** | Permettent de restaurer PostgreSQL et les autres données importantes en cas d’erreur, panne ou suppression accidentelle. |
| **Monitoring** | Surveille la disponibilité, la vitesse, les erreurs, l’utilisation CPU/RAM et les logs afin de détecter rapidement un problème. |
| **Email transactionnel / marketing** | Service d’envoi automatisé : confirmations de commande, réinitialisations de mot de passe, notifications d’expédition, remboursements, paniers abandonnés et newsletters. |
| **Boîte mail professionnelle** | Messagerie utilisée humainement par l’entreprise : `contact@maboutique.fr` ou `sav@maboutique.fr`. Elle est distincte du service d’envoi automatisé. |
| **Domaine** | `maboutique.fr`, l’adresse publique du site. Un sous-domaine comme `api.maboutique.fr` peut également être utilisé. |
| **Stripe / prestataire de paiement** | Traite réellement l’argent : carte bancaire et remboursements. Medusa lui transmet les opérations de paiement. |
| **CDN** | Distribue les fichiers depuis des serveurs proches des visiteurs afin d’accélérer le chargement et d’absorber plus facilement le trafic. |
| **Admin Medusa** | Interface native d’administration globale (produits, commandes, clients, stocks, promotions et retours) ; à distinguer de l’espace Seller MVDW, destiné au commerçant avec droits limités côté serveur. |
| **Gestion du consentement** | Affiche et applique le choix du visiteur concernant les cookies et services nécessitant un consentement. Option retenue : **Klaro**, sans licence supplémentaire. |

---

## 2. Les stockages à ne pas confondre

- **Stockage médias** : images produits, documents et autres fichiers. Référence retenue : **50 Go**.
- **Stockage PostgreSQL** : données structurées de la boutique : produits, commandes, clients, stocks et promotions.
  Le registre technique `managed_media` utilisé par F-19 y conserve aussi les `fileId` nécessaires au cycle de vie contrôlé des médias.
- **Stockage de la boîte mail professionnelle** : messages et pièces jointes de `contact@...` ou `sav@...`.
- **Stockage des sauvegardes** : copies ou journaux permettant de restaurer les données.
- **Stockage réservé** : espace disque conservé pour un service, même lorsqu’il ne consomme plus de puissance de calcul. Ce stockage peut donc rester facturé alors qu’un service est suspendu.
- **Redis** : mémoire temporaire rapide ; ce n’est pas un stockage commercial permanent.

---

## 3. Emails : trois notions différentes

### 3.1 Boîte mail professionnelle

Exemple : `contact@maboutique.fr`.

Elle sert aux échanges humains avec les clients et fournisseurs.

**Option de référence actuelle : OVHcloud Zimbra Pro**
- 1 boîte ;
- 50 Go ;
- 1,82 € HT/mois, soit 2,19 € TTC/mois au tarif affiché en septembre 2026 ;
- sauvegarde quotidienne ;
- antispam ;
- antivirus.

### 3.2 Email transactionnel

Envois automatiques générés par le site :
- confirmation de commande ;
- réinitialisation de mot de passe ;
- notification d’expédition ;
- confirmation de remboursement ;
- panier abandonné ;
- notifications de compte et de commande.

**Décision récente, distincte du budget historique :** **Resend** est retenu pour les futurs e-mails transactionnels de confirmation et de consultation des commandes, pour les invités comme pour les Customers. Ce service n'est **pas encore intégré** au parcours Phase A ; aucun lien invité n'est actuellement envoyé par Resend.

Pour l'expliquer simplement : la boîte professionnelle permet à une personne de répondre à un client, tandis que le service transactionnel agit comme un **guichet automatique** qui remet un reçu après un événement confirmé par le serveur. Ce guichet ne doit pas envoyer un reçu de commande uniquement parce que le navigateur affiche une page de retour Stripe.

### 3.3 Email marketing

Newsletters et campagnes marketing.

**Option de référence actuelle : Brevo Standard**
- jusqu’à 500 contacts au premier palier ;
- 5 000 emails/mois ;
- 17 €/mois au tarif affiché en septembre 2026 ;
- automatisation marketing ;
- rapports avancés.

**Important : Brevo n’est pas notre boîte mail professionnelle.**
Brevo est utilisé comme plateforme d’envoi automatisé et marketing. La boîte `contact@...` reste hébergée chez un fournisseur de messagerie tel qu’OVHcloud.

---

## 4. Stockage médias et bande passante

La bande passante sortante correspond aux données envoyées depuis nos services vers les visiteurs.

### 4.1 Cloudflare R2 — choix officiel pour les médias

Cloudflare R2 est le stockage objet retenu pour les images et médias du projet.

Cloudflare R2 est le **service de stockage**. Medusa ne communique pas directement avec R2 comme avec une dépendance métier : le **File Module Medusa** délègue le stockage à un **provider S3 compatible**, actuellement `@medusajs/medusa/file-s3`. R2 reste donc un provider remplaçable.

### 4.1.1 Flux réel des images : Medusa → R2 → storefront

```text
Medusa Admin
     │
     ▼
File Module Medusa
     │
     ▼
Provider S3
     │
     │ utilise R2_ENDPOINT
     ▼
Cloudflare R2
     │
     ▼
Bucket
mvdw-ecommerce-media-dev
     │
     └── uploads/
          └── image.webp
               │
               │ URL publique
               ▼
          R2_FILE_URL
               │
               ▼
          Storefront
```

Le même flux peut être résumé ainsi :

```text
Medusa ───────► R2_ENDPOINT ───────► Bucket
                                      │
                                      ▼
                                  image.webp
                                      │
                                      ▼
Storefront ◄──── R2_FILE_URL ◄────────┘
```

À retenir :

- **Cloudflare R2** = service de stockage objet ;
- **provider S3** = connecteur utilisé par Medusa pour parler à R2 via l’API compatible S3 ;
- **bucket** = conteneur de stockage dans R2 ;
- **`R2_ENDPOINT`** = adresse technique utilisée par Medusa pour envoyer, lire ou supprimer les fichiers via l’API S3 ;
- **`R2_FILE_URL`** = adresse publique utilisée par le navigateur pour afficher les images ;
- **R2 n’est donc pas le provider S3** : R2 est le stockage, le provider S3 est l’adaptateur logiciel entre Medusa et ce stockage.

### 4.1.2 Configuration locale F-19

Pour le développement actuel, le bucket utilisé est :

```text
mvdw-ecommerce-media-dev
```

Le **Public Development URL** `r2.dev` est utilisé pour les essais locaux. En production, un domaine personnalisé dédié aux médias est préférable.

Les variables suivantes sont attendues dans :

```text
medusa/apps/backend/.env
```

Ce fichier est local et non versionné. Les valeurs sensibles ne doivent jamais être copiées dans la documentation ni committées :

```env
R2_FILE_URL=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
R2_ENDPOINT=
```

Correspondance :

```text
R2_ENDPOINT
→ S3 API de Cloudflare R2
→ porte d'entrée technique utilisée par Medusa

R2_FILE_URL
→ URL publique de diffusion
→ utilisée par le storefront pour afficher les images
```

Le `.env` racine du projet ne doit pas contenir une seconde copie de ces variables R2 si le service Medusa les charge depuis `medusa/apps/backend/.env`, afin d’éviter plusieurs sources de configuration concurrentes.

### 4.1.3 Politique d’upload actuelle

Le flux F-19 utilise l’endpoint Admin natif de Medusa et le File Module. Aucun endpoint public personnalisé d’upload R2 n’est nécessaire.

Politique V1 actuelle :

- formats autorisés : JPEG/JPG, PNG et WebP ;
- taille maximale : 1 Mio par fichier ;
- maximum : 10 fichiers par opération ;
- aucun upload direct du navigateur vers R2 ;
- les médias AWS S3 legacy ne sont pas supprimés automatiquement pendant la migration ;
- le remplacement physique d’un fichier doit intervenir seulement après la sauvegarde réussie du Product qui référence le nouveau média.

### 4.1.4 Cycle de vie des médias gérés

Medusa 2.19 retourne, lors d’un upload Admin, un objet contenant notamment un identifiant de fichier et son URL publique. Le Product Medusa conserve ensuite principalement l’URL du média : l’identifiant du File Module n’est pas conservé directement dans `Product.images`.

Pour éviter de devoir reconstruire une clé de fichier en découpant une URL, F-19 ajoute un registre Medusa minimal nommé `managed_media`, stocké dans PostgreSQL.

```text
Upload Admin
   │
   ▼
POST /admin/uploads
   │
   ▼
File Module
   │
   ├── fileId exact
   └── URL publique
          │
          ▼
managed_media
status = pending
          │
          ▼
Save Product réussi
          │
          ▼
association exacte par URL
          │
          ▼
status = associated
```

Le registre `managed_media` conserve notamment :

```text
file_id
url
status
product_id
product_image_id
deletion_attempts
last_error
```

Le principe est volontairement indépendant de Cloudflare R2 : le Core connaît le File Module et le `fileId`, tandis que R2 reste un provider remplaçable.

#### Dissociation et suppression contrôlée

Lorsqu’un média géré est retiré d’un Product :

```text
ancien média associé
       │
       ▼
modification du Product dans l’Admin
       │
       ▼
Save Product
       │
       ├── échec
       │     └── ancien fichier conservé
       │
       └── succès
             │
             ▼
      vérification des références
             │
             ├── encore référencé
             │     └── retained_referenced
             │
             └── plus référencé
                   │
                   ▼
             deletion_pending
                   │
                   ▼
          deleteFilesWorkflow(fileId)
                   │
                   ▼
             deletion_requested
```

La suppression physique n’est donc demandée qu’après la réussite de la sauvegarde du Product. Le `fileId` enregistré est utilisé directement ; aucune suppression ne dépend d’un parsing de l’URL publique.

Les médias AWS S3 legacy restent hors de ce mécanisme et ne doivent pas être supprimés automatiquement par F-19.

#### Cas d’un upload non associé

Si un upload réussit mais que la sauvegarde du Product échoue, le nouveau média reste en `pending`. Il est donc identifiable comme fichier potentiellement orphelin et récupérable.

Aucun nettoyage automatique temporel des `pending` n’est actuellement activé.

### 4.1.5 Validation manuelle F-19

Le flux F-19 a été validé manuellement de bout en bout en septembre 2026.

#### Upload et affichage

```text
Medusa Admin
→ ajout d’une image
→ Save
→ objet créé dans R2 /uploads
→ Product Medusa mis à jour
→ image visible dans le storefront
→ managed_media = associated
```

Résultat : **validé**.

#### Règles d’upload

| Test | Résultat |
| --- | --- |
| JPEG / PNG / WebP ≤ 1 Mio | accepté |
| GIF | refusé |
| fichier > 1 Mio | refusé |
| plus de 10 fichiers en une opération | refusé |
| fichier refusé écrit dans R2 | non |

L’interface Admin peut encore afficher, dans certains cas de refus, un message technique du type `Field 'images, x, url' is required` au lieu d’un message utilisateur explicite.

#### Dissociation

```text
image gérée associée au Product
→ retrait dans Medusa Admin
→ Save
→ image absente du storefront
→ suppression demandée via le File Module
→ objet physiquement absent de R2
→ managed_media = deletion_requested
→ deletion_attempts = 1
→ last_error vide
```

Résultat : **validé**.

#### Remplacement d’une image

Un scénario complet A → B a également été testé :

```text
Image A
→ upload
→ R2
→ storefront
→ associated

puis

retrait de A
+ ajout de B
→ Save
→ A supprimée de R2
→ B présente dans R2
→ B visible dans le storefront
→ A = deletion_requested
→ B = associated
```

Résultat : **validé**.

Cette validation confirme le flux réel suivant :

```text
Medusa Admin
     │
     ▼
File Module
     │
     ▼
provider S3
     │
     ▼
Cloudflare R2
     │
     ▼
Product Medusa
     │
     ▼
Store API
     │
     ▼
Storefront
```

ainsi que le cycle inverse de suppression contrôlée après sauvegarde réussie du Product.

### 4.1.6 Limites connues et suites

Les limites suivantes restent connues après validation F-19 :

- les objets R2 créés avant l’introduction de `managed_media` ne sont pas automatiquement adoptés par le registre ;
- les médias AWS S3 legacy restent hors de ce mécanisme ;
- les lignes `pending` potentiellement orphelines sont conservées sans expiration automatique ;
- un média `retained_referenced` nécessite actuellement une réévaluation ultérieure si sa dernière autre référence disparaît ;
- la suppression d’un Product entier n’est pas encore couverte par ce cycle de nettoyage ;
- le statut `deletion_requested` indique que la suppression a été demandée ; lors des tests manuels, la disparition physique de l’objet a été confirmée directement dans R2 ;
- l’UX des messages de refus d’upload dans Medusa Admin peut encore être améliorée.

Le mécanisme F-19 couvre donc désormais le cycle principal :

```text
upload
→ association
→ affichage
→ dissociation
→ remplacement
→ suppression physique contrôlée
```

sans suppression destructive des médias legacy.


**Préparation V2 (01/12/2026) :** registre `managed_media` local par boutique ; proposition Sol de rattachement naturel dès l’import, même avant association au produit, sans identifiant d’entreprise redondant sur chaque fichier. Les permissions effectives du service R2 doivent isoler les opérations de chaque boutique ; un préfixe seul ne constitue pas une autorisation. Aucun changement de bucket, de provider ou de politique F-19 n’est décidé maintenant.

### 4.1.7 Caractéristiques et coûts R2

- compatible avec l’API Amazon S3 ;
- compatible avec le File Module Medusa via le provider S3 ;
- stockage R2 Standard : **0,015 $/Go/mois** ;
- **10 Go de stockage gratuits chaque mois** ;
- 1 million d’opérations de classe A gratuites chaque mois ;
- 10 millions d’opérations de classe B gratuites chaque mois ;
- **sortie Internet des données gratuite** ;
- domaine personnalisé possible, par exemple `images.maboutique.fr` ;
- cache Cloudflare utilisable devant le bucket ;
- juridiction `eu` disponible pour imposer le stockage et le traitement des objets dans l’Union européenne.

Pour notre référence de **50 Go de médias**, 10 Go sont compris dans l’offre gratuite et 40 Go sont facturés :

- 40 Go × 0,015 $ = **0,60 $/mois** ;
- soit **7,20 $/an**, hors éventuel dépassement des quotas gratuits d’opérations.

Le coût de diffusion des images vers les visiteurs ne dépend pas du volume de sortie Internet R2, car cette sortie est actuellement gratuite.

Exemple : une image de 1 Mo chargée 1 000 fois représente environ 1 Go de trafic sortant, mais R2 ne facture pas cette sortie Internet.

### 4.2 Scaleway Object Storage — alternative France / Union européenne

Scaleway reste une alternative importante lorsque la localisation précise en France est une priorité.

- compatible avec l’API Amazon S3 ;
- compatible avec le File Module Medusa via le provider S3 ;
- Standard Multi-AZ : environ **0,01606 € HT/Go/mois** ;
- requêtes incluses ;
- trafic entrant inclus ;
- **75 Go de trafic sortant inclus par mois** ;
- puis environ **0,01 € HT/Go** ;
- région `fr-par` permettant de choisir explicitement Paris, France ;
- Edge Services disponible séparément si un CDN dédié est souhaité.

Scaleway n’est pas le choix par défaut du projet, mais reste notre variante privilégiée lorsqu’un client veut une localisation précisément française des médias.

### 4.3 Render

Le workspace Hobby comprend actuellement :
- **5 Go/mois de bande passante sortante** ;
- puis 0,15 $/Go.

Les images étant récupérées directement par le navigateur depuis Cloudflare R2 et son cache, elles ne doivent normalement pas transiter par Render. Render transporte surtout les réponses API et les autres données du backend.

Architecture recherchée :

```text
                    ┌── Render
                    │   Medusa / API
Client ─────────────┤
                    │
                    └── Cloudflare R2 / cache
                        images et médias
```

---

## 5. Configuration production retenue pour l’étude

Les configurations et budgets ci-dessous concernent l’étude historique mono-boutique. Ils ne constituent pas une estimation V2 multiboutique ; étude détaillée initialement différée le 01/12/2026, puis comparaison illustrative réalisée le 02/12/2026 (voir 14.7).

### 5.1 Niveau 1 — Infrastructure Medusa « lancement sérieux » en mode shared

Le serveur Medusa et les tâches worker fonctionnent initialement dans la même instance.

| Poste | Choix de référence |
| --- | --- |
| Medusa Server + Worker shared | Render 1 CPU / 2 Go RAM |
| PostgreSQL | Render managé 1 Go RAM |
| Stockage PostgreSQL | 10 Go |
| Redis / Key Value | Render 256 Mo |
| Storefront statique | Render Static Site |
| PITR PostgreSQL | Inclus dans l’offre PostgreSQL payante Render |
| Monitoring / logs | Render |
| TLS / CDN storefront | Render |
| Stockage médias | Cloudflare R2 Standard — 50 Go de référence |
| Email transactionnel / marketing | Brevo Standard — référence budgétaire de septembre 2026 ; Resend retenu ultérieurement pour l’implémentation transactionnelle, non intégrée et non chiffrée dans ce tableau |
| Boîte mail professionnelle | OVHcloud Zimbra Pro — 50 Go |
| Domaine | OVHcloud `.fr` |
| Consentement cookies | Klaro |

**Ordre de grandeur normalisé actuel : environ 833 €/an HT**, hors dépassements de consommation, dépassements éventuels des quotas d’opérations R2 et commissions de paiement.

C’est **la configuration de référence pour l’article**. Le montant ci-dessus reste le **chiffrage historique de septembre 2026**, et n'est pas une nouvelle estimation incluant Resend. Avant un devis client, il faudra réconcilier le choix opérationnel Resend (transactionnel) avec l'offre marketing retenue et recalculer le coût correspondant. Cette mise à jour n'invente aucun nouveau tarif.

### 5.2 Niveau 2 — Infrastructure renforcée avec Worker séparé

Même architecture, mais ajout d’un Worker Medusa indépendant sur Render.

**Ordre de grandeur actuel : environ 1 095–1 100 €/an.**

Ce niveau est à envisager lorsque le trafic ou les traitements de fond le justifient. Il ne sera pas utilisé comme scénario principal dans l’article.

### 5.3 Référence WordPress.com Commerce

Pour mémoire dans le comparatif :

- **socle structurel récurrent WordPress.com normalisé : environ 581 €/an HT** ;
- **ce montant inclut déjà le RMA retenu à 79 $US/an** ;
- **écart structurel avec Medusa shared : environ 252 €/an HT, soit environ 21 €/mois HT**.

Le détail exact du comparatif WordPress doit rester dans le document éditorial dédié à l’article, pas dans le README du projet.

---

## 6. Pourquoi le mode shared est retenu au départ

Le mode shared permet de faire fonctionner le serveur Medusa et les tâches worker sur la même instance.

Ce choix est retenu pour une boutique client de taille raisonnable afin de :
- limiter le coût fixe initial ;
- conserver une architecture professionnelle ;
- éviter de payer immédiatement un Worker séparé qui n’est pas encore nécessaire ;
- garder la possibilité de séparer le Worker plus tard si le trafic ou les traitements de fond l’exigent.

Le passage à un Worker séparé est une évolution de capacité, pas une reconstruction du projet.

---

## 7. Options retenues et alternatives à conserver

| Besoin | Option de référence | Alternatives possibles |
| --- | --- | --- |
| PaaS backend | **Render** | Scalingo, Scaleway/Clever Cloud, Medusa Cloud |
| PostgreSQL | **Render managé** | Scalingo, Scaleway, OVHcloud |
| Redis | **Render Key Value** | Scalingo Redis, Redis managé chez un autre fournisseur |
| Storefront | **Render Static Site** | Scaleway, Cloudflare Pages, Netlify, Vercel |
| Médias | **Cloudflare R2** | Scaleway Object Storage `fr-par`, OVHcloud Object Storage, Render Object Storage lorsqu’il sera suffisamment mature |
| Email automatisé / marketing | **Resend : choix retenu pour les futurs e-mails transactionnels de commande** ; **Brevo Standard : référence marketing de l’étude commerciale de septembre 2026** | SendGrid, Mailchimp et autres providers adaptables |
| Boîte mail professionnelle | **OVHcloud Zimbra Pro** | Titan, Google Workspace, Microsoft 365 |
| Domaine | **OVHcloud `.fr`** | Gandi, Infomaniak, Scaleway Domains |
| Paiement | **Stripe** | autre Payment Provider compatible ou intégrable |
| Livraison | **Connecteur Chronopost intégré à notre infrastructure** | Mondial Relay, Colissimo, autre transporteur intégré |
| Consentement cookies | **Klaro** | autre CMP open source ou commerciale adaptée au projet |
| Monitoring | **Render** | Grafana Cloud, Better Stack, UptimeRobot, solution managée équivalente |
| CDN | **Render pour le storefront + Cloudflare Cache pour les médias R2** | Scaleway Edge Services, autre CDN compatible |

**Principe architectural :** si un fournisseur augmente fortement ses tarifs, réduit ses quotas, supprime une fonction, diminue son niveau de service, change de modèle économique ou ne répond plus aux besoins du client, l’architecture doit permettre d’étudier le remplacement de cette brique sans reconstruire l’ensemble du projet.

### Pourquoi Cloudflare R2 est retenu pour les médias

Cloudflare R2 est retenu comme choix officiel parce qu’il réunit :
- compatibilité S3 avec le File Module Medusa ;
- faible coût de stockage ;
- 10 Go de stockage mensuel gratuit ;
- quotas gratuits d’opérations adaptés au démarrage ;
- sortie Internet gratuite pour les images ;
- intégration naturelle au cache Cloudflare ;
- domaine personnalisé pour les médias ;
- possibilité de choisir la juridiction `eu`.

Le principal avantage de R2 pour un e-commerce est que les images sont écrites peu souvent mais lues de nombreuses fois. La gratuité de la sortie Internet réduit donc une variable de coût qui pourrait augmenter avec le trafic.

**Scaleway reste l’alternative privilégiée pour une variante “médias hébergés précisément en France” grâce à la région `fr-par`.**

Le choix du stockage reste remplaçable : Medusa communique avec un provider compatible S3, ce qui limite le verrouillage technologique et permet d’étudier un changement de fournisseur sans reconstruire le projet.

---

## 8. Risque d’évolution des services tiers

Un service ou un plugin gratuit aujourd’hui n’est pas garanti gratuit ou identique pour toujours.

Un fournisseur peut :
- augmenter son tarif ;
- réduire un quota ;
- réserver une fonction auparavant gratuite à une offre payante ;
- supprimer une fonction ;
- modifier ses conditions d’utilisation ;
- changer de propriétaire ;
- réduire son niveau de support ;
- arrêter le produit ;
- arrêter la maintenance.

Cette règle s’applique aussi bien aux plugins WordPress qu’aux services utilisés dans notre infrastructure.

**Règle de comparaison :** les coûts du tableau correspondent aux tarifs et fonctions constatés en septembre 2026. Aucun coût futur hypothétique n’est ajouté au total.

**Règle d’architecture :** lorsqu’une fonction est intégrée à notre propre infrastructure et ne dépend pas d’une licence commerciale tierce, nous réduisons le risque qu’une décision commerciale externe modifie brutalement son coût.

---

## 9. Projet, hébergement et archivage

L’hébergement fait fonctionner le projet ; il ne doit pas être confondu avec le projet lui-même.

Une archive complète doit pouvoir contenir :
- le code source ;
- les fichiers de configuration nécessaires, sans exposer les secrets ;
- un dump PostgreSQL ;
- les médias ;
- la documentation de restauration ;
- la liste des services externes utilisés ;
- les versions importantes du projet.

Pour un arrêt temporaire ou long de l’activité :
1. créer une archive complète ;
2. vérifier qu’elle est exploitable ;
3. conserver les sauvegardes dans un emplacement indépendant ;
4. suspendre ou supprimer les ressources d’hébergement devenues inutiles ;
5. conserver uniquement le stockage nécessaire à l’archive.

Cette procédure permet de conserver le projet sans maintenir toute l’infrastructure active.

---

## 10. Démonstrateur commercial vs boutique client

### 10.1 Démonstrateur commercial

Le démonstrateur utilisé pour présenter l’offre à des prospects peut être hébergé avec une configuration beaucoup moins coûteuse et éventuellement suspendu lorsqu’il n’est pas utilisé.

Ce coût est une dépense commerciale de MVDW et **ne doit pas entrer dans le comparatif de l’article**.

### 10.2 Boutique client en production

Le comparatif de l’article doit utiliser la configuration de production « lancement sérieux » en mode shared, avec services managés.

---

## 11. Évolution possible

Lorsque la boutique grossit :

1. séparer le Worker ;
2. augmenter les ressources Medusa ;
3. augmenter les ressources PostgreSQL ;
4. augmenter Redis si nécessaire ;
5. augmenter la capacité médias ;
6. augmenter le quota d’emails ;
7. augmenter la bande passante ;
8. ajouter de la haute disponibilité si le niveau d’activité le justifie.

L’objectif est de faire évoluer uniquement les briques nécessaires **sans reconstruire le projet entier**.

---

## 12. Principes commerciaux et avantages de l’architecture

Cette section sert de référence pour l’argumentaire commercial et l’article. Elle ne doit pas être présentée comme une liste de promesses absolues : chaque avantage dépend de l’architecture réellement livrée et du contrat.

1. **Personnalisation beaucoup plus poussée** : un template peut aussi servir de point de départ et non de limite imposée au projet.
2. **Gain de temps pour l’entrepreneur** : il n’a pas à apprendre, sélectionner, assembler et dépanner lui-même tous les outils nécessaires.
3. **Réduction du stress et de la charge mentale liés à la technique.**
4. **Une explication simple du système est fournie**, avec une documentation permettant de comprendre les éléments essentiels sans devenir technicien.
5. **Accompagnement humain direct**, avec accompagnement en présentiel lorsque cela est possible.
6. **Transparence des coûts dès le départ** : prix de création, infrastructure, services externes et coûts récurrents sont identifiés avant le lancement.
7. **On paie uniquement pour ce dont on a besoin**, en évitant d’ajouter des licences récurrentes lorsqu’une fonction utile est déjà intégrée à l’infrastructure.
8. **Pas de licence supplémentaire par fonctionnalité déjà intégrée** à l’infrastructure proposée.
9. **Meilleure maîtrise et prévisibilité des coûts dans le temps**, notamment grâce au choix de briques dont les règles de facturation sont identifiables à l’avance ; pour les médias, R2 évite actuellement la facturation de la bande passante sortante.
10. **Résilience face aux changements des fournisseurs pour cause de hausse tarifaire, réduction de quota, passage d’une fonction au payant, suppression de fonction, changement de propriétaire, baisse du support ou diminution du niveau de service.**
11. **Possibilité de remettre les fournisseurs en concurrence** lorsqu’une offre devient moins intéressante.
12. **Choix des prestataires** : hébergement, base de données, stockage médias, email automatisé, boîte mail professionnelle, paiement, livraison, domaine, CDN et monitoring.
13. **Choix de la localisation des données**, notamment en France ou dans l’Union européenne lorsque les services retenus le permettent.
14. **Possibilité de changer d’hébergeur sans refaire tout le projet.**
15. **Évolutivité de l’infrastructure** : augmenter ou remplacer seulement la partie qui en a besoin.
16. **Possibilité de développer une fonctionnalité réellement spécifique** lorsque l’activité du client l’exige.
17. **Moins de dépendance aux décisions commerciales et techniques d’un seul fournisseur.**
18. **Le client garde la main sur son projet et son évolution.**
19. **Portabilité et archivage du projet** : le code, les données et les médias peuvent être conservés indépendamment de l’hébergement actif.

---

## 13. Propriété et réutilisation du code

La séparation suivante doit être prévue clairement dans les contrats :

| Élément | Principe |
| --- | --- |
| **Socle e-commerce générique MVDW** | Reste réutilisable par MVDW |
| **Modules génériques réutilisables** | Restent réutilisables par MVDW |
| **Scripts et outils génériques de déploiement** | Restent réutilisables par MVDW |
| **Développements spécifiques au client** | Droits définis précisément dans le contrat |
| **Contenus, photos, catalogue et données commerciales du client** | Appartiennent au client ou à leurs ayants droit |
| **Domaine** | Doit être contrôlé par le client ou transférable au client |
| **Composants open source** | Restent soumis à leurs licences respectives |

L’objectif est de protéger le socle réutilisable de MVDW tout en permettant au client de disposer réellement de son projet, de ses contenus et de ses données selon les droits définis au contrat.
---

## 14. Socle e-commerce MVDW configurable et évolution multi-vendeur

Cette section formalise deux contraintes d’architecture qui doivent guider la suite de la migration sans obliger à tout construire immédiatement.

### 14.1 Principe général

Le futur socle MVDW doit pouvoir être pensé en quatre familles :

```text
SOCLE E-COMMERCE MVDW
│
├── Core obligatoire
├── Modules optionnels
├── Providers remplaçables
└── Extensions futures
```

Le but est d’éviter qu’une fonction optionnelle devienne une dépendance obligatoire de toute la boutique.

### 14.2 Core obligatoire

Le Core correspond aux fonctions indispensables à une boutique standard :

- catalogue ;
- variantes ;
- prix ;
- stock ;
- clients ;
- Cart ;
- checkout ;
- paiement ;
- Order.

Ces fonctions doivent rester cohérentes même lorsqu’aucun module optionnel n’est activé.

### 14.3 Modules optionnels

Exemples de capacités pouvant devenir des modules/options selon le projet client :

- wishlist ;
- recherche avancée ;
- produits similaires / recommandations ;
- retours / RMA storefront ;
- panier abandonné ;
- newsletter ;
- marketing avancé ;
- multi-vendeur.

Le fait qu’une fonction soit décrite comme « module » ne signifie pas qu’elle doit immédiatement être extraite en package indépendant. L’objectif actuel est surtout de préserver des frontières propres et d’éviter les dépendances irréversibles.

### 14.4 Providers remplaçables

Certaines fonctions reposent sur des prestataires ou providers que l’architecture doit pouvoir remplacer :

- paiement : Stripe aujourd’hui ;
- médias : Cloudflare R2 aujourd’hui ;
- email : Resend retenu pour les futurs envois transactionnels de commande (non encore intégré) ; Brevo Standard conserve son rôle de référence marketing dans l’étude commerciale de septembre 2026 ;
- transport : Chronopost ou autre intégration ;
- hébergement / base de données / cache selon l’infrastructure retenue.

Cette séparation participe à la portabilité commerciale et technique du socle.

### 14.5 Évolution multi-vendeur

**Cible validée le 01/12/2026 :** deux ou trois boutiques indépendantes, code source commun, instances Express/Medusa séparées, base PostgreSQL et rôle SQL distincts par boutique. Infrastructure physique éventuellement mutualisée, sans prétendre isoler les pannes de l’hôte. Customers, catalogues, stocks, paniers, commandes et paiements indépendants ; une page commune unique dès le deuxième vendeur, puis storefront spécifique. Secrets, accès SQL, R2 et sessions effectivement isolés. Sous-domaines et détails de déploiement restent ouverts. Stripe Connect Direct Charges envisagé en V2 avec commission facultative par contrat ; compatibilité non démontrée, décisions financières avant V2-07 mais non bloquantes pour V2-03/V2-04. Aucun changement anticipé du checkout V1. Se reporter aux deux feuilles de route.

### 14.5.1 Schémas de référence

<img src="./images/architecture/architecture-a-monobase.png" alt="Architecture A — base commune" style="max-width: 66.67%; height: auto;">

**Architecture A** : une instance Express commune, une instance Medusa commune, une base PostgreSQL commune. Ce modèle reste conservé pour mémoire et comme piste conditionnelle, mais il n’est plus la référence documentaire.

<img src="./images/architecture/architecture-b-multiboutique.png" alt="Architecture B — boutiques indépendantes" style="max-width: 66.67%; height: auto;">

**Architecture B** : même code source MVDW, mais un déploiement distinct par boutique : Express 1 + Medusa 1 + Base 1, puis Express 2 + Medusa 2 + Base 2.

<img src="./images/architecture/postgresql-mutualise-deux-bases.png" alt="Un serveur PostgreSQL managé peut héberger deux bases distinctes" style="max-width: 66.67%; height: auto;">

Cette mutualisation signifie qu’**un seul service PostgreSQL managé** peut héberger **plusieurs bases logiques** et **plusieurs rôles SQL** si l’offre le permet. Elle ne change pas le fait que, dans la cible B, chaque boutique garde **sa propre base**.

<img src="./images/architecture/page-commune-v2-boutiques-independantes.png" alt="V2 — page commune et boutiques indépendantes" style="max-width: 66.67%; height: auto;">

**B+** n’est pas la cible active, mais reste une variante future possible : même séparation boutique/base que B, avec un Express mutualisé. Cette piste n’est ni validée ni rejetée ; elle doit simplement rester traçable.

**Historique :** les hypothèses Vendor, liens individuels et paiements multi-parties ci-dessous correspondent à l’ancienne piste de marketplace commune ; conservées pour mémoire, elles ne sont plus des exigences de la cible séparée.

La **première version opérationnelle reste mono-marchand**, mais le socle ne doit pas être conçu comme si cette contrainte était définitive.

L’objectif futur est de pouvoir proposer une option limitée à **2 ou 3 vendeurs identifiés et contrôlés**, avant toute éventuelle logique de marketplace ouverte.

À anticiper dans les décisions de conception :

- possibilité de représenter un `Vendor` sans réutiliser l’ancien rôle `seller` artisanal ;
- capacité future à relier produits, stocks et lignes de commande à un vendeur ;
- permissions d’administration limitées par vendeur si cette option est développée ;
- possibilité de faire évoluer la livraison et l’attribution des commandes par vendeur ;
- possibilité future d’un mécanisme de reversement ou de paiement multi-parties.

À **ne pas construire maintenant sans besoin explicite** (liste historique concernant une marketplace générique, à distinguer du périmètre Seller V1 déjà demandé en B) :

- onboarding public de vendeurs ;
- portail vendeur complet ;
- commissions automatiques ;
- paiements multi-parties ;
- infrastructure de marketplace ouverte.

Le principe à retenir est donc :

```text
ancienne implémentation seller
→ destinée à disparaître

capacité Vendor future
→ à préserver dans l’architecture
```

### 14.6 Conséquence pour F-07 à F-13

**Actualisation du 01/12/2026 :** Seller MVDW natif en phase B, pages existantes préservées comme base/repli sans réexposer les routes legacy. Compte Administrateur magasin précréé par l’Administrateur technique, identifiant dédié et mot de passe sur `/seller`, entreprise stable distincte du gestionnaire, session distincte du Customer et droits contrôlés côté serveur. Aucun privilège Admin dans le navigateur. Une entreprise exploitante par boutique, avec un identifiant stable distinct de celui du gestionnaire. L’appartenance des ressources au périmètre de la boutique découle de sa base dédiée : la proposition de Sol est de ne pas ajouter de `company_id` redondant sur chaque produit, variante, stock ou média. Les liens natifs Medusa, le périmètre des fiches gérables et les autorisations serveur restent à respecter. Les tags personnels inutilisés restent liés au profil d’entreprise ; les médias sont rattachés à la boutique dès leur import via le registre local `managed_media`, avec droits effectifs sur R2. Les imports locaux relèvent du contexte serveur de la boutique ; session, contenu, confirmation et reprise restent contrôlés. Les commandes et références historiques restent indépendantes du gestionnaire courant ; en V2 le compte Stripe historique doit être conservé. Ce modèle simplifié était une proposition de Sol, conservée pour mémoire. Arbitrage du 03/12/2026 : conserver un lien explicite Produit–Entreprise au niveau du parent (Module Link qualifié et appliqué en B-02 pour F-14, rattachement des futurs produits à traiter dans leurs parcours de création), sans dupliquer systématiquement company_id sur les variantes et stocks ; relations natives et autorisations restent nécessaires. La liste historique suivante est à lire avec cette actualisation : Medusa Admin demeure l’outil d’administration globale, non l’espace de travail imposé à l’Administrateur magasin.

Pour la migration actuelle :

- l’ancien système public « devenir vendeur » n’est pas conservé tel quel ;
- historiquement, Medusa Admin était l’outil d’administration de référence du mode mono-marchand ; il reste l’outil global, tandis que l’**Administrateur magasin travaille depuis les formulaires et pages Seller MVDW**. Autrement dit, **le commerçant ne passe pas par `localhost:9000` pour ses tâches courantes** ; Medusa est invoqué côté serveur ;
- la création, modification, suppression, publication et classification des produits doivent passer par les capacités Medusa ;
- les choix de modèle produit et de taxonomie préservent le lien Produit–Entreprise au niveau du produit parent et les relations natives vers les variantes et le stock.
- les **remises commerciales** visibles sur les fiches produits restent un attribut du catalogue ; elles ne doivent pas être confondues avec une **commission contractuelle** future relevant d’un paramétrage technique/contractuel distinct ;
- la recherche et la sélection d’une fiche par **SKU** doivent être centralisées dans le code afin de pouvoir évoluer plus tard vers un SKU interne préfixé, une référence fournisseur distincte, ou une autre convention sans réécrire tout le storefront.

**Piste à mémoriser :** si une future version de Medusa facilite fortement certains scénarios aujourd’hui discutés (multi-base, B+, séparation d’authentification, permissions plus fines), cette évolution devra être réexaminée. Il faut conserver cette note pour ne pas oublier de recontrôler la situation lors d’une future montée de version.

---

### 14.7 Déploiements multiboutiques et authentification — conception du 03/12/2026

#### Responsabilités d’exploitation et accès du personnel

L’Administrateur technique représente MVDW : il prépare chaque boutique, exploite l’infrastructure, administre les accès et utilise Medusa Admin. Il remet à l’entrepreneur l’identifiant du compte précréé et son code temporaire ; après vérification d’identité, il assiste également la récupération. L’Administrateur magasin utilise `/seller` pour gérer le commerce. Le futur espace Service Client, envisagé en C sous `/service-client`, est réservé à la consultation. Le Socle décrit les permissions et la distinction entre remise et commission.

Architecture B confirmée : pour deux boutiques, deux services Express et deux services Medusa (mode shared serveur/worker envisagé), deux bases et rôles SQL séparés ; un serveur PostgreSQL managé mutualisé possible ou deux serveurs distincts. Un processus est un programme en exécution, un conteneur son environnement isolé, un service hébergé l’unité d’exploitation/facturation ; aucun de ces nombres ne fixe celui des machines physiques ou virtuelles. Une base est un ensemble logique de données, pas un serveur. B+ mutualiserait Express seulement ; A partage aussi Medusa et base ; A+ garde deux bases mais un Medusa commun, non démontré. Voir registre du Socle pour les raisons et alternatives. Les configurations historiques Static Site concernaient une étude antérieure : le storefront Express dynamique exige un service web ; seule une page commune purement statique pourrait utiliser Static Site. Aucun choix d’hébergement définitif ajouté.

<img src="./images/conception/deploiement.png" alt="Déploiement du même SHA" style="max-width: 66.67%; height: auto;">

**Scénario illustratif du rapport -08 du 02/12/2026**, repris sans actualisation externe : Express 7 $/mois, Medusa 25 $, PostgreSQL compute 40 $ (1 CPU/2 Go). Il s’agit du calcul, pas d’un devis ni d’une mesure de charge.

| Architecture | 2 boutiques | 3 boutiques |
|---|---:|---:|
| A | 72 $ | 72 $ |
| A+ (théorique, non démontrée) | 72 $ | 72 $ |
| B+ | 97 $ | 122 $ |
| B, serveur PG mutualisé | 104 $ | 136 $ |
| B, serveurs PG distincts | 144 $ | 216 $ |

Stockage PostgreSQL distinct du compute : disque, sauvegardes et capacité réellement nécessaires à chiffrer avant devis ; exclut aussi Redis, worker séparé, page commune, workspace, trafic, médias, domaines, taxes, haute disponibilité, Stripe et temps MVDW. R2 0,015 $/Go/mois dans l’étude, opérations et quotas distincts. Les coûts ne sont pas actualisés. Si Express mutualisé passe de 7 à 25 $, B+ coûte 115 $ pour deux boutiques et 140 $ pour trois, contre 104/136 $ pour B. Une économie théorique ne justifie donc pas un développement disproportionné. Privilégier PaaS managé, sans administration système permanente ; dimensionner selon trafic, catalogue, mémoire et budget réels. Redis éventuel pour événements, verrous, cache et tâches ; pas nécessaire aux sessions du personnel. Une séparation par préfixe Redis ou R2 seule ne constitue pas une autorisation.

Déployer le même commit sur boutique pilote puis autres boutiques ; préserver configurations et secrets locaux, vérifier migrations de chaque base seulement si changement de schéma. Automatiser autant que possible monitoring, journaux, TLS, alertes et sauvegardes ; ne pas créer une plateforme d’automatisation avant besoin. PITR restaure une instance à un instant ; restauration d’une seule boutique depuis une copie, rapprochement médias et paiements à concevoir/valider en D/V2-09. Départ d’un commerçant : export autorisé, révocation, suppression de ses données selon règles de conservation et historique financier, sans toucher un Customer de l’autre boutique. Pas de promesse de haute disponibilité si serveur partagé.

<img src="./images/conception/page-independante.png" alt="Entrée commune indépendante" style="max-width: 66.67%; height: auto;">

#### B-01 en service local

**B-01, validée localement le 06/12/2026.** Medusa Auth avec provider réservé `staff-password`, session opaque PostgreSQL, compte nominatif et rôle serveur. Express transmet la preuve, Medusa décide ; cookies distincts, HTTPS/Secure en production, HttpOnly, SameSite=Lax, pas de Domain partagé, protections CSRF, anti-abus, secrets hors journaux et dépôt. Code unique 30 min, inactivité 60 min, durée absolue 12 h. Sessions révocables et persistantes après redémarrage si base disponible, avec persistance après actualisation F5 observée sur le site local. La persistance après redémarrage demeure un comportement attendu du stockage PostgreSQL. Ne pas transmettre tous les cookies à Medusa ; conserver les Set-Cookie Customer et invité. Fermer les routes génériques du provider personnel et les alias HTML privés, sans casser les routes publiques. Pas de Redis imposé ; détails et cycle de vie dans le Socle. En B+, un routage de confiance vers le backend de la boutique serait indispensable, jamais un choix libre d’entreprise par le navigateur. En V2, secrets, rôles SQL, accès R2 et cookies isolés réellement ; une URL différente ne suffit pas à prouver l’isolation.

Medusa 2.19.0 charge le provider `staff-password` depuis `src/modules/staff-password/` et réutilise `scrypt-kdf` 2.0.1 depuis le paquet `@medusajs/medusa/auth-emailpass` déjà installé. Le provider vérifie le rattachement `staff_id`. La garde `src/api/staff-auth-boundary.ts` ferme les entrées Auth génériques destinées au personnel, tout en conservant les parcours Customer et Medusa Admin. Le module `src/modules/store-staff/` contrôle le statut, le rôle et la session pour le compte nominatif. La route `src/api/internal/staff/[action]/route.ts` est appelée par `staff-access.js` côté Express. Le secret de liaison est fourni par `MVDW_STAFF_INTERNAL_SECRET`. La surcharge `compose.guest-local.yaml` le charge depuis le fichier privé `staff-local.env` situé dans le dossier local protégé `MVDW/A2-local`.

Express contrôle l’origine des écritures, ferme les alias et entrées d’écriture Seller legacy et sert `/seller`. Medusa décide de l’accès au profil. Le cookie opaque `mvdw_staff_session`, de portée `/seller`, est HttpOnly, SameSite=Lax et Secure sous HTTPS ou en environnement de production. Les sessions et codes temporaires sont conservés sous forme d’empreintes SHA-256. La récupération assistée et le changement de mot de passe révoquent toutes les sessions du compte. La suspension et la révocation invalident également les codes. Le contrôle anti-abus utilise des compteurs PostgreSQL.

| Migration | Tables `public` |
|---|---|
| `20261205160000` | `mvdw_company`, `mvdw_staff_account` |
| `20261205161000` | `mvdw_staff_code`, `mvdw_staff_session`, `mvdw_staff_attempt` |

Les deux migrations ont été essayées sur PostgreSQL jetable, puis appliquées à la base locale `medusa`. `experiments/pay-isolation/install-b01-local.ps1` et `install-b01-local-runtime.cjs` emploient `mvdw_capture_migrator` sous `mvdw_capture_owner` avec une liste explicite de deux classes. Ils consignent les entrées dans `capture_migrations.b01_history`. Les historiques existants restent intacts. Le rôle d’exécution `mvdw_capture_app` reçoit les droits de lecture et d’insertion nécessaires sur les cinq tables, la suppression sur codes, sessions et compteurs, et la mise à jour des seules colonnes utilisées. `activate-a2-local.ps1 -StaffAccessRefresh`, avec `staff-local-operations.ps1`, recrée Medusa et `server-dev` sous les surcharges A2 et contrôle leur fonctionnement. Le rôle restreint, le conteneur PostgreSQL et l’état du checkout invité sont conservés.

Le lanceur `medusa/apps/backend/scripts/test-staff-auth-postgres.ps1` démarre un conteneur PostgreSQL 15 temporaire avec une image locale, des identifiants générés, un stockage en mémoire et un port publié exclusivement sur la boucle locale. Il contrôle l’identité du conteneur, ses montages, son port et l’adresse de la base avant les tests. La configuration Medusa de test utilise uniquement cette base. Le lanceur vérifie le marqueur de propriété avant de supprimer le conteneur. Le laboratoire valide le provider, la concurrence au provisionnement, le cycle de vie des sessions et le raccordement HTTP. La validation du parcours navigateur porte sur le site local, et la validation de production reste hors périmètre.

<img src="./images/conception/session.png" alt="Session PostgreSQL et contrôles" style="max-width: 66.67%; height: auto;">

Les protections F-19 déjà validées restent acquises ; l’import Seller et la suppression du produit entier sont des extensions à réaliser, pas des résultats acquis. Le registre local porte le périmètre des médias dès import ; vérifier les références avant suppression et les droits R2 en V2. Références : Socle, rapports -08/-09/-12/-13 archivés et feuille V2. Aucun test, déploiement, service ou configuration modifié dans cette édition.


#### B-02 en service local

**B-02, validée localement le 06/12/2026.** L’entreprise existante possède désormais son catalogue de 30 produits F-14 indépendamment de la personne qui l’administre. La mise en service a ajouté le lien de propriété et les lectures sécurisées du catalogue, sans recréer les produits ni modifier leurs données commerciales.

**Comment fonctionne le lien Produit–Entreprise ?**

Le module `store-staff` contient notamment les informations de l’entreprise et de ses comptes. Une configuration de jointure ciblée (la déclaration qui permet à Medusa de retrouver l’entreprise par son identifiant) expose la clé de l’entreprise existante à Medusa. Le Module Link `company-product` relie ensuite cette entreprise au produit parent, c’est-à-dire la fiche principale. Les variantes et les autres données commerciales conservent leurs relations natives Medusa.

| Élément PostgreSQL | Rôle concret |
|---|---|
| `public.mvdw_company_product` | Table de liaison contenant les 30 associations F-14. Chaque association relie un produit parent à son entreprise. |
| `mvdw_company_product_one_active_owner` | Index partiel d’unicité : un même `product_id` ne peut figurer qu’une fois parmi les liens actifs (`deleted_at` nul). Il empêche deux propriétaires actifs pour un même produit, sans imposer cette unicité aux anciens liens inactifs. |
| `mvdw_capture_app` | Rôle PostgreSQL utilisé par l’application. Sur cette table de liaison, il dispose uniquement de `SELECT` (lecture), sans autorisation d’ajout, de modification ou de suppression. |

**Exemple :** les 30 fiches peuvent appartenir à la même entreprise, mais PostgreSQL refuse qu’une fiche ait simultanément deux propriétaires actifs. Changer de gestionnaire n’exige donc pas de reconstruire le catalogue. Le droit `SELECT` porte sur cette table seulement : il ne décrit pas l’ensemble des droits de l’application sur les autres tables.

**Contrôle des accès.** Express transmet la preuve de session du personnel. Medusa identifie l’entreprise depuis le compte, vérifie les droits et contrôle le rattachement pour la liste du catalogue et la lecture privée du produit, y compris l’ouverture directe du formulaire. Le secret interne B-01 reste côté serveur. Aucun privilège Medusa Admin n’est transmis au navigateur.

<img src="./images/architecture/b02-acces-catalogue.png" alt="B-02 : session du personnel, contrôle de propriété et lectures autorisées ou refusées" style="max-width: 66.67%; height: auto;">

**Qualification et installation sous A2 : deux environnements différents.**

Le laboratoire PostgreSQL jetable sert à essayer les changements sur des données de test, sans toucher à la base habituelle. La base locale persistante `medusa` contient, elle, le catalogue réel du démonstrateur. Le succès du laboratoire ne vaut pas autorisation d’intervenir sur la base persistante : le point d’arrêt A2 reste obligatoire.

<img src="./images/architecture/b02-qualification-a2.png" alt="B-02 : qualification isolée, autorisation A2, installation ciblée et validation locale" style="max-width: 66.67%; height: auto;">

1. **Qualification.** Le mode `-Catalogue` du lanceur `medusa/apps/backend/scripts/test-staff-auth-postgres.ps1` utilise le conteneur PostgreSQL jetable décrit ci-dessus. Il a permis de valider l’attribution de 30 produits de test utilisant les références F-14, la réexécution sans doublon, la règle d’un propriétaire actif au maximum, le prix Medusa et les refus d’accès. Le conteneur jetable a ensuite été supprimé.
2. **Installation A2.** Après autorisation explicite, `experiments/pay-isolation/install-b01-local.ps1 -Catalogue -Inspect` a contrôlé en lecture seule le moteur Docker local, le service Medusa, la base `medusa`, les rôles A2 et les 30 cibles. Le même lanceur en mode `-Catalogue`, sans `-Inspect`, a créé de façon ciblée le lien, son index, les 30 associations et le droit de lecture. Il utilise `install-b02-local-runtime.cjs`. Les historiques Medusa, A2 et B-01 contrôlés sont restés intacts. Ces commandes décrivent l’opération réalisée ; elles ne sont pas des commandes de démarrage quotidien. Les règles A2 de ciblage, de protection des accès et d’autorisation avant intervention persistante restent applicables.
3. **Remise en service.** `activate-a2-local.ps1 -StaffAccessRefresh` a reconstruit l’image Medusa hors ligne et recréé Medusa et `server-dev` sous A2 pour que les services exécutent le code actualisé.

| Contrôle après remise en service | Résultat et signification |
|---|---|
| Medusa `/health` | `200` : le service répond. |
| Express `/seller` | `200` : la page est servie. Cela ne donne pas en soi accès au catalogue privé. |
| Liste du catalogue et formulaire sans session | `401` (`Unauthorized`) : le serveur refuse l’accès privé. |
| Ancien alias `/addProduct.html` | `404` (`Not Found`) : l’ancien accès n’est plus disponible. |

F-08 (interface Seller avec réponses simulées), F-14 (chargement du catalogue public Medusa) et le parcours manuel sur le site local ont réussi. L’ouverture du formulaire, les quatre commandes temporairement indisponibles et le refus d’accès après déconnexion sont validés. La validation en production reste à réaliser.

## 15. Architecture locale Docker / Docker Compose

Cette section conserve les explications détaillées qui ne doivent pas encombrer le README mais restent utiles pour comprendre le fonctionnement du projet.

<img src="./images/architecture/02-local-architecture.png" alt="Architecture locale du projet" style="max-width: 66.67%; height: auto;">

### 15.1 Docker Desktop, Docker Engine, Docker CLI et Docker Compose

```text
Docker Desktop
│
├── Docker Engine
│   ├── construit les images
│   ├── crée et exécute les conteneurs
│   ├── gère les volumes
│   └── gère les réseaux
│
├── Docker CLI
│   └── reçoit les commandes docker ...
│
└── Docker Compose
    ├── lit compose.yaml
    └── orchestre les services
```

`compose.yaml` est un fichier de configuration ; ce n’est pas Docker Compose.

### 15.2 Service Compose, image, Dockerfile et conteneur

Un service Compose est une fiche qui décrit comment un élément doit être préparé et exécuté.

Une image est l’environnement préparé.

Un conteneur est une instance réellement exécutée à partir d’une image.

<img src="./images/architecture/03-docker-build-flow.png" alt="Du Dockerfile au conteneur" style="max-width: 66.67%; height: auto;">

Le `Dockerfile` est la recette utilisée par Docker Engine pour construire une image lorsqu’un service possède `build:`.

### 15.3 `build:` et `--build`

Dans `compose.yaml` :

```yaml
build:
  context: .
```

décrit **comment** l’image peut être construite.

Dans le terminal :

```powershell
docker compose up -d --build medusa
```

demande de reconstruire l’image **maintenant** avant le démarrage.

### 15.4 Image PostgreSQL et `postgres:15-alpine`

PostgreSQL utilise une image déjà préparée :

```yaml
postgres:
  image: postgres:15-alpine
```

```text
postgres:15-alpine
    │      │
    │      └── variante basée sur Alpine Linux
    │
    └── PostgreSQL version 15
```

Alpine Linux est une distribution Linux légère utilisée comme base de nombreuses images.

Lorsque Docker Engine affiche :

```text
Image postgres:15-alpine Pulled
```

`Pulled` signifie que l’image a été téléchargée depuis le registre configuré.

### 15.5 Ce que fait `docker compose up -d postgres`

Lors d’une première exécution, Docker Compose peut demander à Docker Engine de :

```text
docker compose up -d postgres
              │
              ├── récupérer postgres:15-alpine si nécessaire
              ├── créer le volume postgres-data
              ├── créer le conteneur PostgreSQL
              └── démarrer PostgreSQL
```

Le statut :

```text
healthy
```

signifie que le healthcheck défini pour le service a réussi.

### 15.6 Projet Compose, service, image et conteneur

Il faut distinguer :

```text
projet Compose : ecom-modern-dockerise
│
├── service server-dev
├── service server-prod
├── service medusa
└── service postgres
```

Docker Desktop peut regrouper les conteneurs de ce projet sous un même groupe Compose. Ce groupe n’est pas lui-même un conteneur.

### 15.7 `server-dev` et `server-prod`

Ce sont deux manières de lancer la même application storefront :

```text
server-dev
→ développement

server-prod
→ exécution locale de type production
```

En travail courant, `server-prod` n’a généralement pas besoin de tourner en même temps que `server-dev`.

### 15.8 Ports

Convention :

```text
port du PC : port du conteneur
```

Exemple :

```text
localhost:5000
→ port 5000 de server-dev
```

Les services peuvent également communiquer entre eux sur le réseau Compose sans exposer tous leurs ports au PC.


#### Cas particulier Medusa Admin / Vite HMR sous Windows

Sur cette machine de développement, Windows réserve actuellement la plage TCP `5128–5227`. Le port `5173`, utilisé en interne par Vite pour l’Admin Medusa, ne peut donc pas être publié directement sur le même port côté Windows.

Le mapping local retenu est :

```text
Medusa API / Admin
localhost:9000
→ conteneur :9000

Vite / HMR Medusa Admin
Windows :5228
→ conteneur :5173
```

Dans le conteneur, Vite continue donc d’utiliser `5173`, tandis que le navigateur utilise `5228` comme `clientPort` HMR. Cette adaptation évite de modifier les exclusions de ports Windows et conserve le fonctionnement interne attendu par Medusa.


### 15.9 Volume PostgreSQL

Le montage :

```yaml
volumes:
  - postgres-data:/var/lib/postgresql/data
```

permet de conserver les données indépendamment du cycle de vie du conteneur.

```text
conteneur PostgreSQL
        │
        ▼
volume postgres-data
        │
        ▼
données PostgreSQL
```

Le volume n’est pas un dossier du dépôt Git.

Sous Windows avec Docker Desktop / WSL2, les données physiques sont conservées dans l’espace Linux géré par Docker Desktop. Il ne faut pas modifier directement les fichiers internes PostgreSQL.

### 15.10 `down` et `down -v`

```powershell
docker compose down
```

supprime les conteneurs et le réseau Compose mais conserve normalement les volumes nommés.

```powershell
docker compose down -v
```

ou :

```powershell
docker compose down --volumes
```

supprime également les volumes du projet et peut donc effacer la base PostgreSQL locale.

### 15.11 Local et production

Le volume local `postgres-data` ne devient pas automatiquement la base de production.

Principe cible :

```text
Storefront
    │
    ▼
Medusa
    │
    ▼
PostgreSQL managé en production
```

La persistance de production est fournie par l’infrastructure de production, pas par le volume local Docker Desktop.

### 15.12 PostgreSQL : module `guest-order-access` et migrations

Pour sécuriser la consultation future des commandes passées sans compte Customer, nous avons ajouté un **module interne Medusa** `guest-order-access`. Ce module possède deux tables PostgreSQL :

| Table | Rôle | Image mentale |
| --- | --- | --- |
| `guest_order_access` | Conserver l'empreinte du jeton principal permettant d'accéder à une Order invitée | Registre des **clés d'accès délivrées** |
| `guest_order_session` | Conserver l'empreinte d'une session temporaire liée à un jeton principal | Registre des **badges temporaires** |

Le serveur stocke des **empreintes SHA-256**, et non les jetons secrets en clair. En cas de consultation, il compare l'empreinte du justificatif présenté à celle enregistrée. Le numéro d'Order, l'e-mail et le `cartId` ne remplacent jamais cette preuve d'accès.

Le module possède deux migrations de schéma :

- `Migration20261026120000` : création du registre `guest_order_access`, déjà appliquée précédemment.
- `Migration20261027160000` : création additive de `guest_order_session` (9 colonnes, 5 index explicites et une clé primaire), **appliquée à la base locale `medusa` le 30/10/2026**, et enregistrée seule sous l'identifiant d'historique `184`.

Les champs `order_id` et `access_id` sont des **références contrôlées par le service**, sans clés étrangères PostgreSQL : la vérification du parent, de l'Order et de la révocation reste à la charge de la logique applicative. Ce choix ne doit pas être confondu avec une intégrité référentielle garantie par la base elle-même.

#### Pourquoi une migration nécessite-t-elle des précautions ?

Une migration ressemble à une **modification des plans d'un entrepôt en service** : ajouter un rayonnage ne doit pas déplacer ou détruire les marchandises déjà présentes. Le code de migration définit les changements de structure ; son application modifie réellement la base PostgreSQL, qui n'est pas enregistrée dans Git.

Dans Medusa 2.19.0, la commande `db:migrate` peut aussi lancer des scripts applicatifs historiques, synchroniser des *links* et traiter Search. Plusieurs scripts historiques locaux ne sont pas enregistrés comme exécutés et peuvent toucher au catalogue, aux stocks ou à la configuration Stripe. Il ne faut **jamais** lancer `medusa db:migrate` sans audit préalable.

La commande protégée **utilisée après vérification des modules actifs et des migrations réellement en attente** était :

```powershell
docker compose exec -T -w /medusa/apps/backend medusa ../../node_modules/.bin/medusa db:migrate --skip-scripts --skip-links --skip-search --all-or-nothing
```

Ses options signifient :

- `--skip-scripts` : ne pas exécuter les scripts historiques applicatifs ;
- `--skip-links` : ne pas synchroniser les links ;
- `--skip-search` : ne pas traiter Search ;
- `--all-or-nothing` : demander une exécution transactionnelle globale lorsque le migrateur le permet.

**Attention :** cette commande n'est **pas ciblée sur un fichier**. Elle peut appliquer **toutes les migrations de schéma réellement en attente**. Elle ne doit donc être réutilisée qu'après avoir vérifié la base cible, les modules actifs, l'état des migrations et l'absence de migration inattendue ; l'option transactionnelle ne remplace pas ce contrôle.

Après la migration du 30/10/2026, les vérifications en lecture seule ont confirmé les neuf colonnes, les cinq index métier/techniques et la clé primaire de `guest_order_session`, l'absence d'autre migration appliquée, l'historique `script_migrations` inchangé, `guest_order_access` inchangée et `/health` Medusa à `200`.

Les tests d'intégration avec **une base PostgreSQL temporaire** ont réussi avant l'application locale. Cela ne signifie pas qu'une nouvelle suite complète a été exécutée après l'application à `medusa` ; la vérification post-migration portait sur le schéma et la santé du service.

### 15.13 Comprendre MedusaJS, PostgreSQL, les conteneurs et les données

Cette partie est une explication de l’architecture **déjà en place**, et non une proposition pour la reconstruire. La confusion principale à éviter est la suivante : **MedusaJS n’est pas à l’intérieur de PostgreSQL, et PostgreSQL n’est pas à l’intérieur du conteneur MedusaJS.** Ce sont deux logiciels différents, utilisés dans deux conteneurs distincts, qui communiquent sur le réseau.

#### 15.13.1 Qui fait quoi ? Deux conteneurs séparés

```text
PC de développement — Docker Engine
│
└── Projet Docker Compose ecom-modern-dockerise
    │
    ├── Conteneur MedusaJS
    │   └── Backend e-commerce : API, paniers, règles métier,
    │       gestion des produits, stocks, commandes et paiements
    │
    └── Conteneur PostgreSQL principal
        └── Serveur PostgreSQL
            └── Base de données « medusa »
                ├── Tables et relations
                ├── Colonnes et types
                ├── Index et contraintes
                └── Données commerciales enregistrées

Communication : MedusaJS ⇄ PostgreSQL, par le réseau.
Aucun de ces deux conteneurs n'est contenu dans l'autre.
```

Le **conteneur** est l’environnement dans lequel s’exécute un logiciel. Le **serveur PostgreSQL** est le logiciel de gestion de bases de données exécuté dans son conteneur. Une **base de données** est un ensemble organisé d’objets et de données administré par ce serveur ; ce n’est pas un conteneur supplémentaire. Un même serveur PostgreSQL peut gérer plusieurs bases de données.

De même, le **schéma de la base utilisée par MedusaJS** n’est pas une copie du programme MedusaJS : c’est l’organisation des objets PostgreSQL dont MedusaJS a besoin. Dans le vocabulaire SQL, `public` désigne aussi un *schéma* au sens strict, c’est-à-dire un espace de noms à l’intérieur d’une base. Dans cette section, « structure » ou « schéma de la base » désigne plus largement les tables, colonnes, contraintes, index et autres objets décrits par l’archive.

#### 15.13.2 Métaphore du magasin et de l’entrepôt

Imaginons **deux bâtiments séparés**, reliés par une route :

- **Le magasin, c’est MedusaJS.** Il organise le commerce : préparer un panier, calculer un total, enregistrer une commande et suivre son état.
- **L’entrepôt, c’est PostgreSQL.** Il conserve les informations dont le magasin a besoin. Le magasin lui demande de retrouver ou de ranger des informations ; l’entrepôt ne décide pas à sa place comment conduire une vente.
- **La route, c’est la communication réseau** entre les deux conteneurs.
- **Le plan de rangement de l’entrepôt, c’est la structure de la base PostgreSQL utilisée par MedusaJS.** Les marchandises et les dossiers rangés représentent les données.

Ce n’est **pas** un magasin qui contient un entrepôt, ni un entrepôt qui contient le magasin. Les bâtiments sont autonomes, mais collaborent. Cette image explique pourquoi nous conservons un conteneur MedusaJS et un conteneur PostgreSQL séparés.

#### 15.13.3 Métaphore de la maison : plan, structure et contenu

Pour comprendre ce qu’est une archive de *schéma*, imaginons une maison :

- **Les plans** décrivent les pièces, les portes et les ouvertures : c’est la **structure de la base**, avec ses tables, colonnes, types, contraintes et index.
- **Les meubles et les objets** correspondent aux **données** : produits enregistrés, clients, paniers, commandes, etc.
- **Une archive du schéma seul** ressemble à un dossier contenant les plans de construction, **sans les meubles**.
- **Restaurer le schéma** revient à reconstruire la structure de la maison sur un autre terrain, sans transporter les biens de ses occupants.

Cette métaphore concerne **uniquement la base PostgreSQL**. Elle ne signifie pas que le logiciel MedusaJS est une maison installée dans PostgreSQL. La métaphore du magasin et de l’entrepôt reste la référence pour la séparation des logiciels.

#### 15.13.4 Petit dictionnaire PostgreSQL, avec des exemples

| Notion | Définition accessible | Image mentale |
| --- | --- | --- |
| **Table** | Ensemble d’informations d’une même famille, par exemple les commandes. | Une feuille de calcul avec des lignes et des colonnes. |
| **Colonne** | Type d’information défini pour chaque ligne, par exemple un identifiant ou une date. | Une colonne « Date » sur une feuille de calcul. |
| **Ligne** | Enregistrement particulier contenu dans une table. | Une commande inscrite sur une ligne. |
| **Relation** | Terme PostgreSQL employé pour différents objets, notamment tables, index, vues et séquences selon le contexte ; à ne pas confondre automatiquement avec « table ». | Le catalogue des différents éléments du bâtiment. |
| **Index** | Structure complémentaire qui aide PostgreSQL à retrouver ou classer efficacement des lignes selon certains critères. | L’index d’un livre : on cherche un sujet sans relire toutes les pages. |
| **Contrainte** | Règle imposée aux données ou aux relations entre tables. | Une règle de classement que personne ne peut ignorer. |
| **Catalogue système** | Tables internes de PostgreSQL décrivant les objets et leurs propriétés. | Le registre technique de l’entrepôt. |
| **Archive / dump** | Sauvegarde produite dans un format permettant une restauration ; elle peut contenir les données ou seulement la structure selon les options choisies. | Un dossier de plans, éventuellement accompagné de son inventaire. |
| **TOC** (*Table of Contents*) | Inventaire des objets d’une archive PostgreSQL ; une entrée TOC n’est pas forcément une table. | La liste détaillée des éléments à reconstruire. |
| **Restauration** | Opération qui recrée des objets PostgreSQL à partir de l’archive. | Construire sur un terrain d’essai à partir des plans. |
| **Migration** | Modification contrôlée de la structure d’une base existante ; lorsqu’elle est appliquée, elle agit sur la base cible. | Réaménager un bâtiment en service, en conservant ce qui doit l’être. |
| **Empreinte SHA-256** | Résumé cryptographique utilisé pour vérifier qu’un fichier n’a pas changé par rapport à une référence connue. | Un scellé de contrôle sur le dossier de plans ; ce n’est pas un mot de passe. |

**Un index n’est ni une table de commandes ni une copie du programme MedusaJS.** Un index *B-tree* organise des clés dans une structure en arbre pour accélérer certaines recherches et tris ; il ne garantit pas que toutes les requêtes l’utiliseront. Par exemple, l’index `IDX_workflow_execution_updated_at_retention_time` aide PostgreSQL à utiliser certains critères portant sur les exécutions de workflows. Il porte sur les colonnes `updated_at` et `retention_time` et ne retient que les lignes répondant à un prédicat, notamment des états déterminés et des conditions sur les valeurs `NULL`. Cette structure permet au moteur de rechercher plus efficacement des lignes concernées, mais sa définition doit rester correcte.

Une **migration** n’est pas une restauration : elle modifie le bâtiment existant. Une **restauration de schéma dans un conteneur jetable** construit une copie de sa structure ailleurs. La prudence nécessaire pour appliquer des migrations au PostgreSQL principal reste décrite en **15.12** ; le bac à sable ci-dessous ne remplace pas ces précautions.

### 15.14 Bac à sable PostgreSQL jetable — démarche et bilan R6.4.22

#### 15.14.1 Pourquoi cette expérience ? Métaphore de la voiture et de l’atelier

La mission A2, notamment PAY-01 / PAY-02, doit préparer des contrôles concernant les paiements Stripe, leur rapprochement avec les Orders Medusa et les situations d’échec. Avant de tester ces mécanismes, il fallait disposer d’une façon fiable de reproduire et de vérifier **la structure PostgreSQL réelle** sans prendre de risque pour la base principale.

Imaginons notre application e-commerce comme une **voiture en service**, dont nous voulons contrôler le freinage :

- **La voiture principale** représente notre application existante et ses données, qu’il ne faut pas endommager.
- **L’atelier d’essai** représente l’environnement temporaire et isolé où l’on peut effectuer des contrôles.
- **Le banc d’essai PostgreSQL** reproduit une partie précise du système : l’organisation de la base de données.

**Nous n’avons pas reconstruit une deuxième voiture entière.** Pour R6.4.22, nous avons créé **un conteneur PostgreSQL jetable uniquement**, puis une base temporaire à l’intérieur. **Aucun conteneur MedusaJS jetable n’a été créé ; le backend MedusaJS existant n’a pas été réécrit ni remplacé.**

```text
ENVIRONNEMENT EXISTANT (conservé)
┌─────────────────────────┐       ┌───────────────────────────┐
│ Conteneur MedusaJS      │  ⇄    │ Conteneur PostgreSQL      │
│ Backend e-commerce      │ réseau│ principal : base « medusa »│
└─────────────────────────┘       └───────────────────────────┘
                                               │
                                               │ archive de STRUCTURE
                                               ▼
                                 ┌───────────────────────────┐
                                 │ Archive du schéma seul    │
                                 │ Pas de données métier     │
                                 └───────────────────────────┘
                                               │
                                               ▼
BAC À SABLE (créé seulement pendant la vérification)
┌───────────────────────────────────────────────────────────┐
│ Conteneur PostgreSQL JETABLE                             │
│   └── Serveur PostgreSQL                                  │
│       └── Base de données temporaire                      │
│           └── Structure restaurée et comparée            │
└───────────────────────────────────────────────────────────┘
                  │
                  ▼
     Suppression et vérification du nettoyage
```

Le conteneur jetable **ne remplace pas** le conteneur PostgreSQL principal. Le fait de restaurer le schéma ne signifie pas que MedusaJS s’exécute dans ce nouveau conteneur. C’est **une préparation technique aux futurs tests de paiement**, et non la preuve que ces tests de paiement ont été exécutés.

#### 15.14.2 Comment avons-nous procédé ?

**Périmètre :** expérience de validation R6.4.22, archive de schéma PostgreSQL 15.19, sans copie des lignes commerciales ni simulation de paiement Stripe.

1. **Préparer une archive de référence.** L’archive `schema.dump` décrit les objets du schéma. Elle est accompagnée de `review.sql` (définitions SQL), `source-inventory.json` (inventaire de référence), `toc.txt` (sommaire des objets) et `manifest.json` (identifiants techniques et références). Tous ces éléments sont conservés dans `experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/`.
2. **Vérifier avant toute restauration.** Le processus compare les empreintes SHA-256 approuvées, contrôle la cohérence de l’inventaire et de l’archive, puis vérifie l’identité de Docker Engine, de l’image et du conteneur visés. Une correspondance manquante doit interrompre l’opération.
3. **Créer une cible réellement temporaire.** Le programme `experiments/pay-isolation/schema-copy.cjs` crée, via Docker Engine, **un nouveau conteneur PostgreSQL**, avec une identité propre et un nom `mvdw-schema-pg-…`. La base créée à l’intérieur porte un nom temporaire `mvdw_schema_it_…`.
4. **Isoler cette cible.** Le conteneur de test utilise le réseau `none`, sans port publié ; un stockage temporaire `tmpfs` est contrôlé. Le processus vérifie l’identité et les montages de la cible. Il ne réutilise ni le conteneur principal ni son volume persistant.
5. **Restaurer uniquement la structure.** PostgreSQL reconstruit les objets définis dans l’archive. Ce n’est pas l’installation d’un nouveau backend MedusaJS et ce n’est pas une migration sur la base `medusa` principale.
6. **Relever et comparer.** Le processus vérifie le catalogue du PostgreSQL jetable, ses objets, les définitions SQL réexportées et les propriétés de l’index concerné. Le script `workflow-index-evidence.sql` fournit les métadonnées techniques nécessaires ; la comparaison doit rester stricte.
7. **Supprimer puis confirmer.** Le programme réinspecte l’identité du conteneur temporaire, le supprime par son identifiant complet, puis confirme auprès de Docker Engine qu’il n’existe plus. L’absence du message de nettoyage interdit de considérer la validation comme terminée.
8. **Vérifier l’intégrité du dépôt.** `validate-workflow-index.ps1` contrôle à nouveau l’état Git et les empreintes SHA-256 des fichiers de référence et des fichiers de code surveillés. Les journaux de l’expérience sont conservés dans le dossier ignoré prévu à cet effet.

La connexion exceptionnelle au **PostgreSQL principal** a été limitée à **une collecte de métadonnées en lecture seule**, exécutée manuellement après examen du SQL et de la commande. Les données métier n’ont pas été consultées. La restauration ultérieure a utilisé le conteneur jetable : elle n’a nécessité aucune nouvelle collecte sur la source. Cette exception ponctuelle ne constitue **pas** une autorisation générale d’interroger la base principale.

#### 15.14.3 Les problèmes rencontrés et leurs solutions

**A. Un seul index bloquait une restauration pourtant très proche de la référence.**

La comparaison stricte repérait une seule différence dans l’inventaire : `relations.155.indexes.7`, correspondant à `public.workflow_execution` et à l’index `IDX_workflow_execution_updated_at_retention_time`. Les deux définitions SQL n’étaient pas textuellement identiques. Le programme refusait donc d’approuver la restauration : c’était **une protection qui fonctionnait**, pas une raison de supprimer le contrôle.

**Métaphore de la maison :** deux équipes ont construit un même élément en suivant des instructions écrites différemment. Avant de déclarer les deux constructions équivalentes, il faut mesurer les dimensions et vérifier les matériaux, et non simplement effacer la différence dans le rapport.

**B. Pourquoi les définitions de l’index semblaient différentes.**

Le **prédicat** est la condition `WHERE` qui décide quelles lignes appartiennent à cet index ; `NULL` signifie qu’une valeur est absente. Une **conversion de type** (*cast*) change la représentation de type attendue par SQL, par exemple de `varchar` (texte de longueur variable) vers `text` (texte).

Le prédicat compare l’état de l’exécution aux valeurs `done`, `failed` et `reverted`. Dans l’expression source, PostgreSQL représente une conversion du tableau `varchar[]` vers `text[]` par `ARRAYCOERCEEXPR`. Dans l’expression restaurée, il représente chaque conversion `varchar` vers `text` par `RELABELTYPE`, puis construit le tableau final avec `ARRAYEXPR`.

Ces deux écritures pourraient être différentes dans d’autres circonstances : il fallait donc **démontrer** leur équivalence pour **cet index précis**, et non décréter que toutes les expressions SQL qui se ressemblent sont interchangeables. Les relevés ont confirmé les trois mêmes constantes et leur ordre, une conversion binaire sans fonction, le même tableau final `text[]`, le même opérateur d’égalité `texteq`, la même collation, les mêmes tests `IS NULL` / `IS NOT NULL`, les mêmes colonnes et propriétés B-tree. Les écarts de `location` correspondent aux positions des éléments dans le texte SQL ; `relabelformat` décrit la présentation explicite ou implicite de la conversion, sans changer ici sa valeur.

**Métaphore de l’index d’un livre :** deux éditions peuvent présenter différemment la liste des rubriques. Avant de les considérer équivalentes, on vérifie qu’elles renvoient exactement aux mêmes sujets. L’apparence seule ne suffit pas.

**C. Comment la preuve a été obtenue, sans affaiblir les contrôles.**

La collecte sur la source a établi que sa définition actuelle concordait avec l’archive approuvée. Elle a aussi relevé les propriétés internes de l’index : types, classes d’opérateurs, collations, prédicat, validité et options. La collecte correspondante sur le PostgreSQL jetable a permis de comparer ces propriétés. Le correctif de `schema-copy.cjs` reconnaît **uniquement** les deux représentations démontrées pour **cette archive et cet index**, après vérification des empreintes attendues, dont celle du relevé technique de la cible. Il adapte la comparaison **en mémoire** ; il ne modifie pas la base principale et ne rend pas le comparateur globalement permissif.

**D. Un premier essai PowerShell s’est arrêté sur un avertissement.**

Une commande de collecte utilisait `PGPASSFILE=/dev/null` : PostgreSQL signalait que `/dev/null` n’était pas un fichier ordinaire. Sous Windows PowerShell, cet avertissement sur la sortie d’erreur de la commande native a été traité comme une erreur bloquante. Une commande de collecte corrigée a ensuite réussi. **Ce premier arrêt ne démontrait aucun défaut de l’index PostgreSQL.**

**E. Une inquiétude portait sur les journaux et le contrôle Git.**

Le script crée notamment `validation-r6422-<id>.log`, `restored-<nonce>.json` et `index-evidence-<nonce>.json`. Nous avons envisagé qu’ils puissent fausser le résultat Git. La vérification a établi que la règle `/schema-artifacts/` de `experiments/pay-isolation/.gitignore` couvre ces sorties : **aucun correctif n’était nécessaire**. La comparaison Git garde la détection des autres fichiers non suivis.

**F. L’avertissement Git concernant `LF` et `CRLF`.**

Un avertissement indiquait que les fins de ligne de `medusa/apps/backend/medusa-config.ts` pourraient être converties lors d’une future opération Git. Le contrôle final a néanmoins confirmé `GIT_ET_SHA256_INCHANGES=True` ; cet avertissement n’a pas empêché la validation et n’a pas conduit à modifier le fichier dans ce chantier.

#### 15.14.4 Ce qui a été réellement validé

Après la correction ciblée, **35 tests techniques ciblés du comparateur et du nettoyage ont réussi**, sans échec ni test ignoré. **Ce ne sont pas les 35 scénarios Playwright du storefront présentés en 16.13 : ce sont deux ensembles de tests différents.**

Le **06/11/2026**, une nouvelle restauration réelle a ensuite été lancée manuellement sur le PC, avec le comparateur corrigé. Le journal a confirmé :

| Contrôle | Résultat observé |
| --- | --- |
| Version PostgreSQL de la cible | `150019` (PostgreSQL 15.19) |
| Tables restaurées et vérifiées | **148** |
| Objets répertoriés dans le TOC | **882 entrées** |
| Inventaire global | **156 relations**, **304 types**, **1 extension** ; comparaison conforme |
| Définitions SQL réexportées | Concordantes après la seule équivalence ciblée et démontrée |
| Index `IDX_workflow_execution_updated_at_retention_time` | Propriétés comparées et exception spécifique reconnue |
| Conteneur PostgreSQL jetable | Suppression effectivement vérifiée |
| État Git et empreintes surveillées | Inchangés |

Messages conclusifs du contrôle local :

```text
Schema catalogs, 882 TOC objects and SQL definitions match; tables: 148
Disposable container removal verified.
SUCCESS: real schema restoration and disposable cleanup completed.
RESULTAT=RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI
GIT_ET_SHA256_INCHANGES=True
```

Le message intermédiaire `restored index evidence; not equivalence approval` indiquait seulement que le programme **recueillait** les preuves avant sa décision finale. Le résultat final positif a été confirmé par l’exécution réelle.

#### 15.14.5 Ce que cette réussite ne valide pas encore

**R6.4.22 :** le contrôle de restauration du schéma, de comparaison et de nettoyage est réussi dans les conditions locales testées. **La mission R6.4 complète et la mission A2 / PAY-01 / PAY-02 restent à poursuivre et à valider sur leurs propres critères.**

En particulier :

- Aucun **conteneur MedusaJS jetable** n’a été créé lors de R6.4.22 ; les tests n’ont pas utilisé un backend MedusaJS temporaire complet.
- Aucun **paiement Stripe de bout en bout** n’a été simulé ou validé par cette restauration.
- Aucun **trigger de capture** ou test métier n’a été installé sur la cible pendant **ce contrôle de restauration R6.4.22** ; le journal le précise explicitement. La capture R6.3 a été testée **ensuite**, lors d’une autre exécution du bac à sable (voir 15.14.6).
- La vérification du schéma ne prouve pas, à elle seule, le bon traitement d’une Order absente après paiement confirmé, ni d’un remboursement ou d’une compensation en échec.
- Les métadonnées relevées sur la source correspondent à la collecte effectuée ; l’archive ne peut pas prouver à elle seule l’absence de recréation intermédiaire de l’index à définition identique.

**À l’issue de R6.4.22 :** utiliser ce banc d’essai comme fondation validée, puis déterminer séparément les composants et les validations nécessaires aux scénarios de paiement. La première utilisation expérimentale de ce banc pour la **capture R6.3**, réalisée par la suite, est décrite en 15.14.6. L’éventuel lancement de MedusaJS dans un futur environnement de test reste une étape distincte, à décider et sécuriser ; **il n’a pas été réalisé ici**.

**Références de travail pour retrouver les preuves :** `experiments/pay-isolation/validate-workflow-index.ps1`, `experiments/pay-isolation/schema-copy.cjs`, `experiments/pay-isolation/workflow-index-evidence.sql`, les artefacts de `experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/`. Ces scripts décrivent une procédure contrôlée : **ne pas les exécuter sur la base principale ou hors de leur périmètre d’isolation sans nouvelle validation.**

#### 15.14.6 Capture R6.3 : tracer les modifications dans le bac à sable

**Après avoir validé la reconstruction du schéma avec R6.4.22, nous avons utilisé ce même principe de conteneur PostgreSQL jetable pour tester la capture R6.3 sur les véritables tables de la base utilisée par MedusaJS.** C’est une seconde étape, distincte de la restauration. L’expérience R6.3 est validée **dans le périmètre testé** ; son installation durable dans la base principale n’a pas encore été autorisée.

##### Deux mécanismes à ne surtout pas confondre

| Mécanisme | À quoi sert-il ? | Ce que nous avons fait |
| --- | --- | --- |
| **Archive et restauration du schéma — R6.4.22** | Reconstruire la **structure** PostgreSQL dans un conteneur de test : tables, colonnes, contraintes et index. | Restaurer et comparer les 148 tables, puis vérifier le nettoyage. |
| **Capture transactionnelle — R6.3** | **Tracer des modifications effectuées dans certaines tables** en alimentant un journal, afin de disposer de preuves pour les rapprochements et reprises étudiés dans A2. | Installer temporairement le mécanisme de capture sur sept tables restaurées, effectuer des opérations fictives, puis contrôler les traces et les réactions aux incidents. |

Le mot « capture » ne signifie donc **ni copier MedusaJS, ni recopier le schéma vers le bac à sable, ni enregistrer automatiquement tous les événements Stripe**. Dans cette expérimentation, il s’agit d’un mécanisme PostgreSQL **destiné à accompagner les traitements de MedusaJS**. MedusaJS et PostgreSQL restent deux logiciels séparés, dans leurs conteneurs respectifs ; **aucun conteneur MedusaJS jetable n’a été créé**.

##### Métaphore de l’entrepôt : installer un registre des mouvements

Avec R6.4.22, nous avions reconstruit un **entrepôt d’essai** en suivant les plans de l’entrepôt principal : les mêmes rayonnages, sans les véritables marchandises. Avec R6.3, nous installons **un registre de mouvements** dans cet entrepôt d’essai.

- Une nouvelle marchandise est enregistrée : le registre garde la trace de l’ajout.
- Une information est modifiée : le registre garde la trace de la modification.
- Une entrée est supprimée : le registre garde la trace de la suppression, selon les opérations couvertes.
- Une opération est annulée avant sa validation : les modifications et leurs traces sont annulées ensemble.

Techniquement, des **triggers PostgreSQL** (*déclencheurs*) réagissent aux insertions, mises à jour et suppressions surveillées. Ils alimentent un **journal de modifications** dans la même transaction. Une *transaction* est un ensemble d’opérations que PostgreSQL valide ensemble (*commit*) ou annule ensemble (*rollback*).

```text
BAC À SABLE : conteneur PostgreSQL JETABLE
│
├── Base temporaire : schéma Medusa restauré et vérifié
│    └── Sept tables surveillées (données FICTIVES)
│          │
│          └── INSERT / UPDATE / DELETE
│                     │
│                     ▼
│                Triggers R6.3
│                     │
│                     ▼
│                Journal des modifications
│
└── Tests et contrôles, puis suppression vérifiée du conteneur

À DISTINGUER : le conteneur MedusaJS existant et le conteneur
PostgreSQL principal ne sont pas remplacés ni modifiés par ce test.
```

**Pourquoi faire échouer l’écriture métier lorsque le journal échoue ?** Si une opération est enregistrée mais que le registre ne parvient pas à la tracer, le suivi devient incomplet. La capture expérimentale préserve l’**atomicité** : l’échec du journal provoque l’annulation de la modification métier appartenant à la même transaction. C’est une garantie de cohérence **locale à PostgreSQL** ; elle ne suffit pas à annuler un paiement déjà confirmé par Stripe, qui est un système extérieur. Ce risque reste à traiter pour PAY-01 / PAY-02.

##### Comment l’expérience a été réalisée et validée

Le premier prototype R6.3 utilisait **sept tables simplifiées**. Pour vérifier son comportement avec les contraintes réelles de Medusa, Astra a adapté ses données de test aux sept tables correspondantes de l’archive restaurée :

- `cart` et `order` : ajout de `currency_code` dans les données fictives ;
- `payment_collection` : champs `currency_code`, `amount`, `raw_amount` et état initial `not_paid` ;
- `payment_session` : champs obligatoires renseignés, provider fictif `manual` et vérification du refus d’une valeur `NULL` interdite ;
- `cart_payment_collection`, `order_cart` et `order_payment_collection` : liens et identifiants conformes aux contraintes réelles, avec suppressions explicites lorsque les cascades ne sont pas prévues.

L’adaptation a utilisé le lanceur `experiments/pay-isolation/capture-real.cjs`, appelé par `schema-copy.cjs` **seulement après** la restauration et la comparaison strictes du schéma. La commande locale utilisée était :

```powershell
& .\experiments\pay-isolation\validate-workflow-index.ps1 -CaptureR63
```

L’expérience conservait les protections du bac à sable : réseau `none`, aucun port publié, identité du conteneur vérifiée, stockage temporaire contrôlé, comparaisons des catalogues et des empreintes SHA-256, puis suppression du conteneur vérifiée. Elle utilisait des **données entièrement fictives**, sans paiement ni remboursement Stripe et sans modification de la base PostgreSQL principale.

Les scénarios expérimentaux couvraient notamment **commit/rollback, mises à jour, suppressions logiques ou physiques, cascades prévues par le schéma, concurrence, snapshot, reprise idempotente, erreurs SQL et échec d’écriture du journal**. *Idempotent* signifie qu’une opération rejouée ne doit pas produire un résultat en double.

**Résultats du 06/11/2026 :** Astra a indiqué **39 tests ciblés réussis** lors de la préparation, puis l’exécution réelle sur le PC a retourné :

```text
CAPTURE_R63_REAL_SCHEMA=SUCCESS
Disposable container removal verified.
SUCCESS: real schema restoration and disposable cleanup completed.
RESULTAT=RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI
GIT_ET_SHA256_INCHANGES=True
```

Le journal affichait aussi, **avant le lancement des scénarios de capture**, un ancien message laissant croire qu’aucun trigger ne serait installé. Astra a expliqué que ce message concernait la phase de restauration et a corrigé ensuite son libellé ; le marqueur `CAPTURE_R63_REAL_SCHEMA=SUCCESS` était émis **après les assertions des scénarios**. Cela évite de confondre la validation historique de R6.4.22, sans capture, et cette seconde validation, **avec capture expérimentale**.

##### Ce que cette validation ne prouve pas encore

Deux limites techniques ont été identifiées : les **identifiants successifs du journal ne garantissent pas l’ordre réel des commits**, et les triggers **par ligne** ne capturent pas la commande SQL `TRUNCATE` (qui vide une table). Ces limites ne doivent pas être masquées par le succès des autres tests.

L’étape suivante de la mission A2 consiste à **préparer l’intégration durable** du journal et des triggers, mais **ils ne sont pas installés dans la base PostgreSQL principale**. Il reste notamment à décider et valider la stratégie de droits : distinguer un rôle propriétaire chargé des migrations d’un rôle applicatif MedusaJS non propriétaire, pour éviter qu’un compte applicatif puisse désactiver la protection des triggers. Le blocage de `TRUNCATE` sur les sept tables est envisagé pour la capture durable, mais **pas encore validé sur la base principale**.

Enfin, cette expérience **ne démontre pas à elle seule PAY-01 ou PAY-02** : il reste à prouver la récupération d’une Order si Stripe confirme un paiement mais qu’une écriture Medusa échoue, ainsi que le traitement d’un remboursement ou d’une compensation en échec. Les simulations locales de ces incidents restent distinctes des essais de capture sur PostgreSQL. **R6.4 et A2 demeurent ouvertes.**

#### 15.14.7 Protéger la capture R6.3 : rôles et droits PostgreSQL

##### Un vocabulaire stable : une fonction, plusieurs composants

**Capture R6.3** est le nom retenu pour l’ensemble du mécanisme de traçabilité étudié dans A2. Son rôle est de conserver la trace de certaines insertions, modifications et suppressions réalisées dans les sept tables PostgreSQL surveillées. Nous ne devons pas confondre cette fonction avec **la restauration du schéma** (R6.4.22), qui sert seulement à reconstruire la structure de la base dans le bac à sable.

La capture R6.3 utilise deux éléments techniques complémentaires :

- Un **trigger PostgreSQL** (*déclencheur*) : une règle exécutée automatiquement lorsque certaines opérations ont lieu sur une table. Il déclenche la capture R6.3 ; ce n’est pas un deuxième système de capture.
- Un **journal de modifications** : les enregistrements où la capture R6.3 conserve la trace de ces opérations. C’est le résultat enregistré, pas un autre mécanisme indépendant.

**Métaphore de l’entrepôt :** la capture R6.3 est **le dispositif de suivi des mouvements**. Le trigger est le détecteur qui réagit à un mouvement, et le journal est le cahier dans lequel le mouvement est inscrit. Ces mots désignent des parties du même dispositif.

##### Pourquoi deux rôles PostgreSQL ?

Un **rôle PostgreSQL** représente une identité ou un ensemble de permissions à l’intérieur du serveur PostgreSQL. Un rôle autorisé à se connecter peut servir de **compte technique** à une application. Il ne s’agit ni d’un compte client de la boutique ni d’un utilisateur de l’interface Medusa Admin.

L’analyse préparatoire d’Astra a signalé que la configuration actuelle utilise le même utilisateur PostgreSQL pour l’initialisation et la connexion applicative ; **les privilèges effectifs de ce compte n’ont pas encore été vérifiés**. Or, un rôle propriétaire d’une table peut notamment désactiver ses triggers : si MedusaJS se connecte avec des droits trop élevés, la capture R6.3 peut ne pas être suffisamment protégée.

Dans notre métaphore, c’est comme donner à la personne qui range les marchandises **la clé permettant aussi d’éteindre le détecteur de mouvements**. Nous voulons que cette personne puisse travailler sans pouvoir neutraliser le suivi.

| Rôle envisagé | Utilisation | Droits recherchés |
| --- | --- | --- |
| **Rôle de migration / administration** | Créer ou faire évoluer les objets PostgreSQL, notamment ceux de la capture R6.3. | Posséder les droits nécessaires aux migrations et à l’entretien contrôlé des triggers. |
| **Rôle applicatif MedusaJS** | Connexion habituelle du backend MedusaJS au serveur PostgreSQL. | Lire et écrire les données métier autorisées, mais **ne pas être propriétaire** des tables surveillées et ne pas pouvoir désactiver les triggers de la capture R6.3. |

Cette séparation concerne **des permissions PostgreSQL**, pas deux nouveaux conteneurs : le conteneur MedusaJS et le conteneur PostgreSQL principal restent des logiciels séparés, comme expliqué en **15.13**.

##### Deux rôles signifient-ils deux mots de passe ?

**Pas obligatoirement.** Si deux rôles sont utilisés comme comptes capables de se connecter (`LOGIN`), ils doivent avoir **des identifiants distincts et des secrets de connexion distincts**. Le backend MedusaJS utilise alors automatiquement son compte applicatif : l’administrateur de la boutique n’a pas à saisir un second mot de passe dans Medusa Admin.

PostgreSQL permet également qu’un rôle soit seulement propriétaire d’objets, sans connexion directe (`NOLOGIN`). **Un tel rôle ne nécessite pas de mot de passe pour se connecter**, puisqu’il ne peut pas ouvrir lui-même de session. Une autre identité autorisée peut assurer les opérations d’administration selon des droits explicitement définis. Le schéma exact des rôles et de leurs identifiants **reste à concevoir et à tester** ; aucun mot de passe ni nom de compte supplémentaire n’est décidé dans ce document.

Les secrets éventuels devront rester dans la configuration sécurisée des services : **jamais dans Git, les journaux de test ou ce document**. Cette séparation ne change pas les identifiants des clients de la boutique.

##### Où en sommes-nous et que faut-il démontrer ?

**Décision validée :** préparer et tester la séparation des rôles **uniquement dans le conteneur PostgreSQL jetable**. Ce travail n’autorise pas la modification des comptes, des mots de passe, des droits ou des connexions de la base PostgreSQL principale, ni l’application d’une migration durable.

Les essais devront démontrer que les opérations normales des sept tables restent possibles avec le rôle applicatif, que les triggers de la capture R6.3 enregistrent les changements attendus, que le rôle applicatif ne peut pas désactiver ces triggers ni contourner silencieusement le suivi par `TRUNCATE`, et que les éventuelles fonctions privilégiées du journal ne créent pas de nouvelle faille. Le nettoyage du conteneur jetable devra être vérifié.

**État au 06/11/2026 :** l’adaptation expérimentale de la capture R6.3 a réussi sur le schéma PostgreSQL restauré ; les **21 tests unitaires** portant sur les simulations d’incidents Stripe et MedusaJS ont aussi réussi localement (**2 suites sur 2**). En revanche, **la séparation des rôles n’a pas encore été testée ni appliquée**, et ces 21 tests ne prouvent pas la résolution de bout en bout de PAY-01 / PAY-02. **R6.4 et A2 restent ouvertes.**


#### 15.14.8 Laboratoire A2 réutilisable : image Linux, campagnes successives et fin du transfert massif Windows

Après la validation du **PostgreSQL jetable**, un nouveau blocage est apparu pour A2 : le lanceur devait encore **repartir du projet côté Windows** et relire / préparer un très grand nombre de fichiers avant chaque essai Medusa. Dans notre cas, cela représentait environ **39 400 fichiers** à relire, préparer puis transférer pour reconstruire l’environnement d’exécution.

Autrement dit, nous avions bien un **atelier d’essai PostgreSQL**, mais pas encore un **atelier complet réutilisable** pour Medusa + PostgreSQL.

##### 15.14.8.1 Le problème concret à résoudre

**Métaphore de l’atelier :** au lieu de garder un établi déjà prêt avec les bons outils, nous revidions un grand carton de pièces Windows à chaque tentative, puis nous reconstruisions l’établi avant même de commencer le vrai test.

Le schéma ci-dessous résume ce problème et la solution retenue.

<img src="./images/architecture/15-14-8-image-linux-reutilisable.png" alt="Pourquoi une image Linux évite le transfert de milliers de fichiers Windows" style="max-width: 66.67%; height: auto;">

À retenir :

- **Avant**, le coût principal venait de la **préparation répétée** de milliers de fichiers côté Windows ;
- **Maintenant**, ce travail lourd est déplacé **en amont**, dans une **image Linux réutilisable** ;
- Les campagnes suivantes ne reconstruisent plus cet environnement depuis zéro : elles **redémarrent dessus**.

##### 15.14.8.2 Ce que nous avons vérifié avant de réutiliser l’image

Avant de nous appuyer sur une image Linux existante, nous avons vérifié qu’elle correspondait bien au projet courant.

Les contrôles manuels réalisés sur le PC ont établi les points suivants :

| Contrôle | Résultat |
| --- | --- |
| Image locale `ecom-modern-dockerise-medusa:latest` | Présente |
| Image de base `node:22.23.2-bookworm-slim` | Présente |
| Système / architecture | `linux / amd64` |
| Version de Node dans l’image | `22.23.2` |
| Version de Medusa dans l’image | `2.19.0` |
| `package-lock.json` du dépôt et de l’image | **SHA-256 identiques** |
| Module natif SWC | Chargement réussi |
| Module natif esbuild | Transformation JavaScript réussie |

Ces vérifications ont montré que nous **n’avions pas besoin de relancer un nouveau `npm ci` ni de reparcourir les `node_modules` Windows** pour préparer le laboratoire A2.

##### 15.14.8.3 Ce qui a été construit pour que cela fonctionne

Pour rendre le laboratoire réutilisable, Codex a préparé un nouveau chemin d’exécution dans `experiments/pay-isolation`.

**Fichiers ajoutés :**
- `dependencies.Dockerfile`
- `validate-a2-reusable.ps1`

**Fichiers adaptés :**
- `medusa-isolated.cjs`
- `medusa-isolated-runtime.cjs`
- `medusa-isolated-cleanup.cjs`
- `medusa-isolated.test.cjs`
- `validate-workflow-index.ps1`

Le principe n’est plus de recopier les dépendances depuis Windows à chaque essai. Le lanceur :

1. vérifie les **empreintes** et l’**identité** des artefacts attendus ;
2. prépare ou réutilise une **image de dépendances Linux** ;
3. crée un **PostgreSQL jetable** neuf ;
4. crée un **runtime Medusa jetable** à partir de cette image ;
5. exécute la restauration, la migration de capture et les contrôles prévus ;
6. supprime les conteneurs temporaires et vérifie le nettoyage.

##### 15.14.8.4 Nouveau déroulement d’une campagne A2

Le flux réel devient le suivant :

```text
PRÉPARATION EN AMONT (une fois, puis réutilisation)
┌────────────────────────────────────────────────────────────┐
│ Image Linux réutilisable                                  │
│ - base Node 22 Linux                                      │
│ - Medusa 2.19.0                                           │
│ - dépendances déjà installées                             │
│ - contrôles d’intégrité / scripts utiles                  │
└────────────────────────────────────────────────────────────┘
                         │
                         │ réutilisée telle quelle
                         ▼
CAMPAGNE A2 (à chaque essai)
┌───────────────────────────────┐      ┌──────────────────────────────┐
│ PostgreSQL jetable            │      │ Medusa jetable              │
│ - conteneur neuf              │◄────►│ - runtime créé depuis       │
│ - base neuve                  │      │   l’image Linux             │
│ - schéma restauré             │      │ - pas de transfert massif   │
└───────────────────────────────┘      └──────────────────────────────┘
                  │                                   │
                  └──────────────┬────────────────────┘
                                 ▼
                    Contrôles de la campagne
                    - restauration du schéma
                    - capture-migration + replay
                    - opérations natives Medusa
                    - intégrité / isolement / nettoyage
                                 │
                                 ▼
                   Suppression des deux conteneurs
                   et vérification du nettoyage
```

Le point important est le suivant : **le conteneur n’est pas l’image**.

- **L’image** est le **modèle prêt à l’emploi**, construit une fois puis réutilisé ;
- **Le conteneur** est l’**instance temporaire** lancée à partir de ce modèle.

On peut l’imaginer comme un **moule** et l’**objet moulé** : on garde le moule, puis on produit une nouvelle pièce propre à chaque essai.

##### 15.14.8.5 Ce qui a bloqué au premier essai, puis la correction

Le premier lancement du nouveau laboratoire a franchi l’image de dépendances, la restauration du schéma et l’isolement réseau, mais il a échoué pendant `capture-migration`.

La cause identifiée était précise : le lanceur tentait de lire `@medusajs/framework/package.json` via un chemin non exporté par Medusa 2.19.0. L’erreur interne réelle était masquée par une assertion générique.

La correction a consisté à :

- lire les manifestes réellement installés **directement dans l’image** ;
- vérifier explicitement leur **nom** et leur **version** ;
- faire remonter plus clairement la **phase** et le **code** d’une éventuelle erreur interne.

Après cette correction, le même lanceur a pu être relancé localement.

##### 15.14.8.6 Validation réelle sur le PC : deux campagnes successives

La commande locale exécutée a été :

```powershell
& .\experiments\pay-isolation\validate-a2-reusable.ps1
```

Le résultat final a été :

```text
A2_CAMPAIGN=1 SUCCESS ELAPSED_SECONDS=12.1286812
A2_CAMPAIGN=2 SUCCESS ELAPSED_SECONDS=10.5612546
A2_REUSABLE_LAB=SUCCESS
```

Les deux campagnes ont réutilisé **la même image de dépendances** :

```text
DEPENDENCY_IMAGE=sha256:36fe57183ffc713f3f171bdc8d777c9668ee99fd48b795a9b0cf74d27e428cd6
```

Leurs vérifications communes ont notamment affiché :

```text
OFFLINE_ARTIFACT_INTEGRITY=SUCCESS
NETWORK_BARRIER=SUCCESS
CAPTURE_MIGRATION_AND_REPLAY=SUCCESS
MEDUSA_ISOLATED=SUCCESS
NATIVE_MODULE_OPERATIONS=SUCCESS
GIT_ET_SHA256_INCHANGES=True
```

Autrement dit, **le laboratoire A2 réutilisable a bien fonctionné deux fois de suite** sur deux environnements jetables distincts, tout en conservant la même base d’image Linux.

#### 15.14.9 Ce que le laboratoire A2 valide désormais, et ce qu’il ne valide pas encore

##### Ce que nous pouvons considérer comme validé

À ce stade, les éléments suivants sont validés localement :

| Élément | Statut |
| --- | --- |
| Réutilisation d’une image Linux locale pour A2 | Validée |
| Fin du transfert massif des dépendances Windows à chaque essai | Validée |
| Création d’un PostgreSQL jetable neuf pour chaque campagne | Validée |
| Création d’un runtime Medusa jetable depuis l’image | Validée |
| Restauration du schéma PostgreSQL réel (148 tables) | Validée |
| `capture-migration` et sa réexécution (`replay`) | Validées |
| Chargement des modules natifs Linux utiles (SWC, esbuild) | Validé |
| Vérification du nettoyage des conteneurs | Validée |
| Contrôle Git / SHA-256 inchangés après exécution | Validé |
| Laboratoire A2 réutilisable (`A2_REUSABLE_LAB=SUCCESS`) | Validé |

##### Ce que cela ne valide pas encore

Cette réussite **ne signifie pas** que toute la mission A2 est terminée.

Le journal montre encore :

```text
PAY_NATIVE_WORKFLOW=NOT_VALIDATED
```

Il reste donc à démontrer, dans ce laboratoire désormais opérationnel, les scénarios métier liés à **PAY-01 / PAY-02**, par exemple :

- la récupération correcte si Stripe confirme un paiement mais qu’une écriture Medusa échoue ;
- l’unicité de création d’Order en cas de reprise ou de répétition ;
- la prévention du double remboursement ou des compensations incohérentes ;
- les règles métier finales de reprise après interruption.

De la même façon, la **séparation durable des rôles PostgreSQL** évoquée en **15.14.7** reste un sujet distinct : le laboratoire permet maintenant de la tester proprement, mais sa validation n’est pas implicite.

##### Résumé pédagogique

On peut résumer l’avancée ainsi :

- **Avant**, nous avions un laboratoire PostgreSQL jetable, mais le lancement Medusa restait freiné par la relecture et le transfert de milliers de fichiers Windows ;
- **Maintenant**, nous avons un laboratoire A2 **réutilisable**, qui s’appuie sur une **image Linux locale déjà préparée** ;
- **Conséquence pratique** : nous pouvons relancer des campagnes jetables rapidement, proprement et de manière beaucoup plus fiable ;
- **Mais** il reste encore à utiliser ce laboratoire pour prouver les comportements métier attendus de PAY-01 / PAY-02.


### 15.14.10 État A2 du 15/11/2026 : validation et activation locale

Les paragraphes 15.14.6 à 15.14.9 relatent les étapes et limites **aux dates des expériences** (6–7 novembre). Le présent état est plus récent et ne doit pas être confondu avec ces bilans historiques.

**Progrès constatés et validés :**

- Le laboratoire A2 utilisant PostgreSQL et Medusa **jetables** a validé le scénario de compensation suivie d'un nouvel achat sur le **même Cart**, avec une **Payment Collection distincte** : `PAY_COLLECTION_COMPENSATED_FIXTURE=SUCCESS` et `PAY_COLLECTION_RETRY_ISOLATION=SUCCESS`. La nouvelle commande test du laboratoire a obtenu le statut natif `captured` ; la suppression des deux conteneurs temporaires a été vérifiée.
- L'installation locale contrôlée des protections A2 (rôles PostgreSQL séparés, migration et capture R6.3) a été réalisée au cours des travaux postérieurs aux expériences du 6 novembre. L'activation de la correction dans le backend local a ensuite réussi avec `activate-a2-local.ps1` : `A2_LOCAL_RESTRICTED_RUNTIME=SUCCESS`, `A2_LOCAL_RESTART=SUCCESS` et `A2_LOCAL_ACTIVATION=SUCCESS`. **Cette activation n'a pas relancé de migration.**
- Le problème de secret de signature du relais Stripe CLI a été résolu localement par synchronisation vérifiée : `A2_SIGNING_SECRET_SYNC=SUCCESS`, `ACCOUNT_MATCH=True`, `BACKEND_HEALTH=SUCCESS`, puis `A2_CHECKOUT_LISTENER=READY`, `SIGNATURE_CONFIG_MATCH=True`. Aucun secret n'est reproduit ici.

**Limites :** ces validations ne prouvent pas la clôture de tous les scénarios PAY-01/PAY-02 ni d'A2. La commande nº 40 (ancien paiement compensé et nouveau paiement associés à une collection historique commune) conserve son affichage `Refunded` incorrect ; par décision utilisateur, **aucune réparation de ses données n'a été réalisée**. Le correctif de séparation est prospectif : il protège les prochains achats, sans réécrire l'historique financier.

### 15.14.11 État A2 du 16/11/2026 : intégration invitée préparée et validations ciblées

Ce bilan complète, **sans remplacer**, celui du 15/11/2026 au § 15.14.10. Les **étapes 1 à 4 de `A2-OPERATIONNEL-01` sont achevées dans leur périmètre approuvé** : code préparé et validations ciblées obtenues, mais **aucune activation opérationnelle du paiement invité**, même en local.

**Ce qui a été livré :**

- Raccordement du premier accès à un stockage **PostgreSQL transactionnel**, avec verrous, vérification de la preuve financière et de la correspondance panier–session Stripe–commande, contrôle de l’historique d’accès et reprise après interruption sans révocation involontaire.
- Préparation des adaptateurs HTTP **Express ↔ Medusa** : requêtes internes signées, vérification des octets du corps, protection contre le rejeu et limitations persistantes ; les routes refusent l’accès si la configuration requise manque.
- Préparation du **Stripe Checkout invité**, du retour navigateur et de la consultation limitée de commande. L’endpoint actif conserve le refus des paiements invités ; le contrôleur navigateur prévu n’est pas chargé par une page.
- Conservation des règles déjà décidées : **90 jours** pour l’accès principal, **24 heures** pour la session, protection des accès Customer et de la commande nº 40. Aucun secret opérationnel n’a été configuré.

**Validations reçues le 16/11/2026 :**

| Vérification | Résultat et portée |
| --- | --- |
| Nouveaux tests techniques et contrôles de syntaxe | **32 tests distincts réussis**, aucun échec signalé. Les scénarios HTTP utilisent des serveurs éphémères réels, mais simulent les services métier. |
| Première remise invitée sur PostgreSQL jetable | **24 tests réussis sur 24**, une suite sur une. Transactions, concurrence, reprise, vérifications financières et refus des accès invalides validés dans ce laboratoire. |
| Portée des tests PostgreSQL | Tables financières minimales de test, **pas** l’application Medusa complète ni sa base principale. |

**Ce qui reste expressément non validé :** le parcours **Stripe invité de bout en bout sur le véritable site local**, le fonctionnement des services principaux après rechargement et la configuration opérationnelle des nouveaux composants. Le succès des tests isolés ne constitue pas leur mise en service.

**Étapes suivantes, soumises à des accords distincts :**

1. **Étape 5 — mise en service locale contrôlée :** examiner puis autoriser les objets et droits PostgreSQL à ajouter sur la base principale, la configuration des secrets distincts, le rechargement des services et les conditions réelles d’un accès strictement local.
2. **Étape 6 — validation du parcours local :** autoriser séparément un achat invité Stripe en **mode test**, vérifier la finalisation côté serveur puis l’accès limité à la commande. Cet essai créerait des données persistantes de test.
3. **Ouverture publique :** décision ultérieure, distincte de l’essai local ; PAY-03 / Resend, les exigences restantes de sécurité et les informations destinées aux visiteurs ne sont pas considérés comme réalisés.

Les mécanismes et limites techniques sont détaillés au **§ 16.17**. Les scénarios financiers globaux **PAY-01 / PAY-02** et la mission A2 complète ne sont pas déclarés clôturés par ces seules validations.

**Mise à jour ultérieure du même jour :** cet état décrit la **fin des étapes 1 à 4**. L'étape 5 a ensuite été exécutée et validée sur les services locaux ; son bilan distinct figure au **§ 15.14.12** et au **§ 16.18**. Le Checkout invité n'a pas été déverrouillé.

### 15.14.12 Étape 5 A2 du 16/11/2026 : mise en service technique locale et validations

Après les étapes 1 à 4, l'utilisateur a approuvé l'**étape 5 de `A2-OPERATIONNEL-01`** : rendre opérationnels, **uniquement en local**, les raccordements techniques invités, sans autoriser encore de paiement invité. Les opérations persistantes sur la base `medusa` ont été exécutées sur le PC, séparément des contrôles réalisés auparavant avec des ressources jetables.

| Phase | Opération réellement réalisée et preuve rapportée |
| --- | --- |
| **5.1 — Inventaire** | Contrôle en lecture seule du Docker Engine local, du projet Docker Compose, de la base PostgreSQL principale `medusa`, des migrations, des objets et des rôles : `GUEST_STEP_5_READ_ONLY_INVENTORY=SUCCESS`. Les **184 migrations Medusa** et les **4 migrations A2** précédemment installées ont été retrouvées ; pas de réinstallation. |
| **5.2 — Sauvegarde** | Sauvegarde protégée, conservée **hors dépôt**, avec contrôle de lecture de l'archive et empreinte SHA-256 : `GUEST_STEP_5_2_BACKUP=SUCCESS` et `ARCHIVE_LIST_AND_SHA256=SUCCESS`. **Une restauration complète n'a pas été testée.** |
| **5.3 — Schéma et permissions** | Installation transactionnelle et ciblée des deux nouvelles tables techniques, avec droits minimaux : `GUEST_STEP_5_3_SCHEMA=SUCCESS` et `TWO_TABLES_AND_MINIMAL_EFFECTIVE_PRIVILEGES=SUCCESS`. Les migrations anciennes et les commandes commerciales n'ont pas été rejouées ni corrigées. |
| **5.4 — Configuration et chargement** | Trois clés de sécurité distinctes créées dans un fichier protégé hors Git : `GUEST_STEP_5_4_SECRETS=SUCCESS`. Injection réservée aux services prévus, publications réseau limitées à la boucle locale, image source Medusa préparée et services recréés : `GUEST_STEP_5_4_CONFIGURATION=SUCCESS`, `GUEST_RECREATION_AND_LOOPBACK_PUBLICATIONS=SUCCESS`, `GUEST_SECRETS_TARGETED_NO_PROD_INJECTION=SUCCESS` et `GUEST_SERVICES_HEALTH=SUCCESS`. |
| **5.5 — Validation technique réelle** | Backend et rôle PostgreSQL chargés, canal HTTP signé, refus non signé, contrôle des octets exacts, anti-rejeu, quotas et médiateur Express–Medusa : `GUEST_LOADED_BACKEND_AND_ROLE=SUCCESS`, `GUEST_HTTP_SIGNED_UNSIGNED_EXACT_BYTES_REPLAY=SUCCESS`, `GUEST_HTTP_TECHNICAL_LIMITER=SUCCESS`, `GUEST_SIGNED_HTTP_BYTES_REPLAY_AND_BFF=SUCCESS`. Les sondes utilisent des références fictives et peuvent écrire dans les deux tables techniques. |
| **5.6 — Bilan** | Le lanceur local a conclu `GUEST_STEP_5=SUCCESS`, avec `GUEST_CHECKOUT=DISABLED_STEP_6_NOT_STARTED`. Codex a ensuite rendu son bilan de l'étape 5 dans le rapport nº 90. |

Les protections du lanceur ont aussi été contrôlées : **cinq cas de refus simulés**, puis **six cas de refus de configuration**, et les deux contrôles ciblés d'inventaire des sources et de préparation du lanceur. Les erreurs PowerShell rencontrées pendant ces essais ont été corrigées puis **revalidées sur le PC**. Les **32 tests techniques** et **24 tests PostgreSQL jetables** des étapes 1 à 4 restent acquis ; ils n'ont pas été relancés sans motif.

**Portée exacte :** l'étape 5 valide les **services et protections techniques dans l'environnement local rechargé**, pas un paiement Stripe invité. La **restauration complète** de la sauvegarde n'est pas validée (`RESTORE_REHEARSAL=NOT_VALIDATED`) ; les contrôles d'intégrité réussis ne sont pas une preuve de restaurabilité. Les risques et décisions liés à l'ouverture publique, notamment les proxys et les IP partagées, restent distincts. Le parcours **Customer** et les protections financières A2 sont à préserver ; la commande nº 40 demeure inchangée et les critères globaux PAY-01/PAY-02 ne sont pas déclarés clôturés.

La configuration des tables, des secrets, des ports et des routes est détaillée au **§ 16.18**. **À la clôture de l'étape 5 (16/11/2026), l'étape 6 nécessitait un nouvel accord**, notamment parce que le futur achat invité Stripe en mode test créerait de nouvelles données de commande. Cet accord a depuis été donné pour les essais locaux décrits au § 16.19. L'avancement des sous-étapes 6.1 à 6.4 est actualisé au § 16.21.

### 15.15 Les trois environnements du projet

Cette distinction, explicitement confirmée le 18/11/2026, évite de confondre une expérience isolée avec une validation sur notre véritable application. **A2 désigne aussi une mission et des protections techniques : leur présence dans une configuration locale ne signifie pas que celle-ci est le laboratoire A2 jetable.**

#### 15.15.1 Le laboratoire A2

<img src="./images/architecture/15-15-1-laboratoire-a2.png" alt="Laboratoire A2 : image Linux réutilisable, MedusaJS et PostgreSQL jetables" style="max-width: 66.67%; height: auto;">

Le **laboratoire A2** est l'environnement expérimental construit pour réaliser des tests sans mettre en danger l'infrastructure principale. Il s'appuie sur une image Linux réutilisable préparée à partir des ressources déjà disponibles sur le PC (voir § 15.14.8).

- Réutilisation d'une image Linux locale, avec dépendances préparées.
- Conteneurs MedusaJS et PostgreSQL jetables, distincts des services principaux.
- Reproduction de la structure de notre véritable base de données dans une base temporaire.
- Utilisation de données fictives pour les expériences isolées, sans réutilisation du volume PostgreSQL principal.
- Suppression des conteneurs et vérification du nettoyage après les campagnes de tests ; l'image réutilisable est conservée.

C'est cet environnement que nous appelons **le laboratoire A2**. Les premières expériences R6.4.22 et R6.3 utilisaient un PostgreSQL jetable seul ; le laboratoire réutilisable complet a ensuite ajouté MedusaJS jetable (§ 15.14.8). Le bac à sable d'exécution de Codex est encore une autre notion : il ne désigne pas ce laboratoire applicatif.

#### 15.15.2 L'infrastructure réelle locale

<img src="./images/architecture/15-15-2-infrastructure-reelle-locale.png" alt="Infrastructure réelle locale : storefront Express, MedusaJS principal, PostgreSQL persistant et relais Stripe CLI" style="max-width: 66.67%; height: auto;">

C'est notre véritable projet fonctionnant sur le PC de développement : le navigateur accède au storefront, Express (`server-dev`) dialogue avec le backend MedusaJS principal, et celui-ci utilise la base PostgreSQL principale `medusa`. Le volume persistant conserve les données indépendamment des recréations ordinaires des conteneurs, tant qu'il n'est pas supprimé. Stripe CLI relaie les webhooks de Stripe en mode test vers Medusa (voir § 16.7).

C'est cette infrastructure, et non le laboratoire jetable, qui a servi aux achats invités nº 43 et 44 du 18/11/2026. Les commandes y sont effectivement enregistrées, les stocks réellement réservés par Medusa, et les données de test persistent. **Le paiement est simulé financièrement par Stripe en mode test ; le parcours applicatif et les écritures dans notre base locale sont bien réels.** Il ne s'agit ni d'une vente commerciale réelle ni d'une validation en production.

Les scripts et surcharges Compose spécifiques à A2 renforcent les protections de notre infrastructure réelle locale pendant les essais. Ils ne la transforment pas en environnement jetable. Une recréation de conteneur n'est pas une suppression des données conservées dans le volume PostgreSQL.

#### 15.15.3 Comparaison et distinction avec la production

| Caractéristique | Laboratoire A2 | Infrastructure réelle locale |
| --- | --- | --- |
| MedusaJS | Conteneur jetable | Conteneur principal |
| PostgreSQL | Base temporaire | Base principale `medusa` |
| Données | Fictives et temporaires | Persistantes, y compris les données d'achat de test |
| Objectif | Expérimenter en isolation | Valider le véritable projet |
| Fin des tests | Suppression des conteneurs jetables | Conservation des données dans le volume persistant |
| Commandes nº 43 et 44 | Non | Oui |

**Vocabulaire de référence pour la suite :**

- **Laboratoire A2 :** environnement expérimental jetable, distinct des services principaux.
- **Infrastructure réelle locale :** notre projet fonctionnant sur le PC, avec les services principaux, éventuellement sous configuration locale A2 pour les essais.
- **Infrastructure de production :** future boutique hébergée, accessible publiquement, qui nécessitera sa propre configuration, ses secrets, ses mécanismes de persistance et ses validations. Le volume local ne devient pas la base de production (§ 15.11).

**Bilan du 18/11/2026 :** le parcours normal d'achat invité a été validé sur l'infrastructure réelle locale avec la commande nº 44, et Stripe en mode test. C'est une validation sur l'application véritable, complémentaire des essais isolés, mais qui ne remplace ni les scénarios d'incident restants ni les validations de production. Le bilan détaillé figure au § 16.19.

### 15.16 Validations A3-04 / SEC-01 : méthode intermédiaire sur l’infrastructure réelle locale

**Décisions et résultats du 30/11/2026.** Cette section documente une méthode de test **réutilisable sous conditions**, mise en œuvre pour vérifier l’appartenance des paniers, des checkouts et des commandes à leur propriétaire. Elle complète les § 15.14 et 15.15 sans en modifier les choix. À cette date, les contrôles **SEC-01** décrits ci-dessous sont validés dans leur périmètre ; **la clôture globale d’A3-04 reste à examiner selon la feuille de route et à approuver par l’utilisateur**.

#### 15.16.1 Pourquoi ne pas utiliser systématiquement le laboratoire A2 ?

Trois choses sont distinctes :

| Moyen | Données et fonctionnement | À quoi sert-il ? |
| --- | --- | --- |
| **Simulation / test unitaire** | Dépendances ou réponses fictives, sans opération sur les véritables services métier. | Vérifier une règle ou une garde, notamment lorsqu’une erreur pourrait déclencher une opération sensible. |
| **Méthode intermédiaire A3-04 : essais ciblés sur l’infrastructure réelle locale** | Vrais services Express et Medusa, base `medusa` principale et **données persistantes**, mais **ressources de test expressément autorisées** et scénarios strictement limités. | Vérifier les véritables refus/permissions HTTP sans reconstruire un laboratoire pour chaque scénario. |
| **Laboratoire A2 jetable (§ 15.14.8)** | Medusa et PostgreSQL temporaires, données fictives, nettoyage contrôlé ; image Linux réutilisable. | Expérimenter des opérations à effets de bord importants, notamment financières, destructives ou nécessitant une isolation forte. |

**Le choix intermédiaire n’est pas un quatrième environnement.** Il s’agit d’une **méthode de validation sur l’infrastructure réelle locale déjà décrite au § 15.15.2**, et non d’un bac à sable indépendant ou de la production. Une requête qui réussirait à contourner une protection peut **modifier durablement** les paniers de test présents dans PostgreSQL ; aucune annulation ou suppression automatique n’est présumée. C’est pourquoi les comptes, les données et le type d’opération doivent être approuvés **avant** l’exécution.

**Décision de cette campagne :** ne pas créer un nouveau laboratoire pour les lectures et les modifications de **paniers de test** autorisées, ni de nouvelle commande pour les contrôles de lecture. En revanche, ne pas lancer de véritables opérations sensibles de checkout/paiement/finalisation sous prétexte qu’elles *devraient* être refusées : si la protection régressait, le test pourrait déclencher un effet réel. Employer des simulations ciblées pour ces gardes. Le laboratoire reste disponible lorsque le risque identifié le justifie ; aucune règle générale n’impose ou n’interdit son usage pour les projets futurs.

#### 15.16.2 Comptes, ressources et secrets de test

La campagne a réutilisé deux comptes distincts de **test**, déjà disponibles sur la boutique locale :

- **Customer A = User2** ; panier de test contenant un article au moment de la validation.
- **Customer B = User3** ; panier de test distinct, approvisionné avec un article avant la reprise du scénario.
- **Invité** ; contexte HTTP autonome, sans emprunter la connexion Customer A ou B.
- **Commande existante nº 42 de User2** ; appartenance confirmée à l’identité Customer renvoyée par l’API avant les lectures d’accès. Les commandes historiques n’ont pas été modifiées et la nº 40 remboursée n’a pas été utilisée.

Les deux Customers ont été reconnectés manuellement avec les identifiants du même fichier local utilisé pour les essais automatisés. Les sessions ouvertes dans Chrome et Firefox **ne deviennent pas** les sessions de Playwright : chaque acteur du test emploie son propre contexte HTTP et s’authentifie indépendamment. Deux sessions sur un même compte ne sont pas, par elles-mêmes, une erreur ; il faut distinguer **l’identité connectée**, **le panier courant retrouvé côté serveur** et **les données réellement présentes**.

**Fichier de secrets dédié aux tests :** `.env.local`, à la racine du dépôt local. Dans ce projet, `.gitignore` contient déjà `.env.local` et `.env.*.local`. La présence d’une règle d’exclusion **ne prouve pas** qu’un fichier existait auparavant ; elle évite de suivre ce nom dans Git, mais ne constitue pas un chiffrement ou une protection complète contre toute divulgation. Ne jamais copier ce fichier dans le dépôt, une issue GitHub, une conversation, un rapport Codex, une capture ou un journal. Utiliser uniquement des mots de passe de comptes de test, distincts des comptes personnels/de production.

**Noms des variables attendues, sans leurs valeurs :**

```dotenv
SEC01_EMAIL_A=
SEC01_PASSWORD_A=
SEC01_EMAIL_B=
SEC01_PASSWORD_B=
```

Les programmes de test doivent **charger explicitement** les variables dans leur processus : Playwright ne charge pas automatiquement tous les fichiers `.env.local`. Avec **Node 22** sur ce projet, un chargement adapté peut employer `node --env-file=.env.local` pour transmettre les variables **au processus** sans recopier leurs valeurs sur la ligne de commande ; il faut conserver le mécanisme effectivement utilisé par le lanceur local. Les tests ne doivent révéler ni identifiants, ni cookies, ni jetons, ni corps de réponse contenant des données privées. Les identifiants techniques des paniers et commandes sont récupérés en mémoire après connexion, sans les fixer ou les divulguer dans la documentation.

**À reproduire dans un autre projet :** choisir le fichier local et le mécanisme de chargement réellement supportés par son outillage ; vérifier les règles d’exclusion Git avant d’y saisir des secrets ; ne pas supposer que `.env.local` est automatiquement chargé. L’autorisation d’utiliser des comptes de test est **propre à leur projet et à leur périmètre**, et ne vaut jamais permission d’utiliser des comptes de vrais clients.

#### 15.16.3 Séparation des scénarios selon leur risque

**Constat initial (#162–#163) :** des tests d’intégration préexistants mélangeaient des **GET** de lecture avec des **PATCH/POST** pouvant créer ou modifier des paniers, choisir des modes de livraison, démarrer Stripe Checkout ou terminer une commande. Les lancer en bloc sur la base locale principale aurait été risqué : une assertion de refus ne garantit pas que le serveur refusera réellement la requête. Même un GET de statut Stripe pouvait avoir un effet sur les métadonnées du panier courant.

Pour SEC-01, Codex a donc séparé les scénarios :

| Catégorie | Méthode retenue | Autorisation / limite |
| --- | --- | --- |
| **Lectures Express de paniers et checkout** | Six requêtes HTTP exécutées manuellement puis consignées ; assertions conservées pour une future non-régression. | Ne pas les répéter sans fait nouveau. |
| **Mutations croisées de lignes de panier Express** | Playwright ciblé, comparaison des paniers **avant et après** chaque refus ; acteurs A/B distincts. | Uniquement les paniers de test A/B expressément autorisés à être modifiés si la protection échoue. Un simple `404` ne suffit pas à prouver l’intégrité des données. |
| **Lectures REST Medusa directes** | Scénario Playwright indépendant : propriétaire A admis, B et invité refusés ; accès réel à Medusa. | Lectures sûres, sans mutation ni nouveau panier. |
| **Accès aux Orders existantes** | Scénario Playwright indépendant : commande nº 42, contrôle positif du propriétaire et refus de B/invité via Express **et** Medusa ; examen des réponses de refus. | Lecture seule, aucune commande créée, modifiée, annulée ou remboursée. |
| **Gardes de checkout et finalisation sensibles** | Trois tests unitaires avec dépendances simulées. | Aucun POST réel vers shipping, Stripe Checkout ou complete. Ces simulations ne prouvent **pas** une exécution réelle de ces POST. |
| **Preuve signée des paniers invités** | Conserver les protections et assertions déjà présentes dans les tests existants. | Elles n’ont pas été réexécutées lors de cette campagne ; ne pas transformer leur présence en nouvelle preuve d’exécution. |

Les fichiers SEC-01 concernés sont `tests/phase-a-customer-ownership.integration.test.js` (séparation des lectures/mutations et opérations sensibles historiques mises sous activation explicite), `tests/sec01-existing-customers.spec.js` (scénarios Playwright indépendants) et `tests/sec01-checkout-ownership.unit.test.js` (gardes simulées). **Aucun code métier, aucune protection ni aucun élément de design/UX n’a été modifié dans ce travail.** Les tests d’intégration plus larges tels que `cart-access.integration.test.js` et `stale-customer-cart.integration.test.js` n’ont pas été lancés en bloc : ils créent ou modifient des ressources réelles.

#### 15.16.4 Répartition entre Codex, Playwright et validation humaine

**Répartition effectivement retenue pour A3-04 :**

1. **L’utilisateur** définit le périmètre et autorise explicitement la manipulation éventuelle des seuls paniers de test ; il confirme les comptes, renseigne `.env.local` **sur son PC** et réalise les observations simples dans les navigateurs habituels. Il conserve les tests visuels, longs, coûteux ou risqués sous sa responsabilité.
2. **Codex** vérifie que le scénario sélectionné est sûr et que ses prérequis sont satisfaits ; il peut lancer lui-même **Playwright en mode headless** (*sans fenêtre visible*), avec des connexions indépendantes A, B et invité, si son environnement accède à l’application locale. Il n’a pas besoin de connaître les mots de passe : le processus Node charge les variables locales, sans les afficher.
3. **ChatGPT** examine les rapports, distingue une preuve obtenue d’un test ignoré ou non exécuté, préserve les décisions acquises et demande un arbitrage humain lorsqu’une opération dépasse le périmètre autorisé.
4. **Si Codex ne peut pas accéder au site** (par exemple `ERR_NETWORK_ACCESS_DENIED`) : ne pas contourner les permissions, modifier l’application ni relancer à l’identique ; fournir la commande exacte pour une exécution locale par l’utilisateur dans VS Code.
5. **Si un scénario échoue sur un prérequis** : ne pas conclure à une régression de sécurité et ne pas le compter comme réussi. Faire établir le prérequis manquant, puis reprendre seulement ce scénario lorsqu’un fait nouveau justifie sa reprise.

**Sélection ciblée :** utiliser `tests/sec01-existing-customers.spec.js` avec l’option Playwright `--grep` sur le **nom exact du scénario** concerné. N’exécuter ni toute la suite Playwright, ni l’intégration complète, ni les scénarios financiers pour une simple validation de droits. Un lancement qui sélectionne **zéro test** n’est pas un succès. Les tests gardent la possibilité de non-régression ultérieure, mais une validation déjà obtenue ne doit pas être rejouée automatiquement.

#### 15.16.5 Résultats acquis au 30/11/2026 et portée exacte

| Preuve / référence du Pont | Résultat effectif |
| --- | --- |
| **Six GET Express — contrôles manuels** | **PASS :** A → panier A `200` ; B → panier A `404` ; invité → panier A `404` ; A → panier B `404` ; A → checkout A `200` ; B → checkout A `404`. |
| **#164 — Checkout simulé** | **3 tests unitaires PASS**, sans appel sensible aux services principaux. Les scénarios réels n’étaient alors pas encore exécutés. |
| **#165 — Premier lancement mutations croisées** | **Prérequis absent / non validé :** le panier courant de A n’a pas été retrouvé. L’accès à l’application et le chargement des variables étaient fonctionnels ; aucune mutation croisée n’a été exécutée à cette étape. |
| **#166 — Reprise mutations croisées** | **PASS :** deux tentatives A↔B refusées, paniers restés inchangés. Le mapping des variables A/B était correct ; la cause de l’absence antérieure du panier courant A reste indéterminée. |
| **#168 — Lectures REST Medusa directes** | **PASS :** scénario isolé exécuté en Playwright headless, accès propriétaire A autorisé, B et invité refusés. Aucun paiement, commande ou mutation Medusa. |
| **#169 — Commande existante nº 42** | **PASS :** appartenance réelle à A confirmée, puis A autorisé, B et invité refusés **sur Express et Medusa directs** ; réponses de refus vérifiées sans divulgation de données de commande. Scénario Playwright ciblé exécuté avec succès. |

**Conclusion technique de SEC-01 :** les droits examinés sont validés **dans les conditions et le périmètre décrits**, sans nouveau paiement ni nouvelle commande. **Cela ne valide pas** tous les POST sensibles contre les véritables services, toute la suite Playwright, une boutique en production ni tous les critères de clôture d’A3-04. Les autres étapes et protections restent régies par la feuille de route ; le retrait de Firebase demeure à son jalon prévu, sans anticipation.

#### 15.16.6 Difficultés observées et traitement approprié

- **Panier « absent » lors du premier essai (#165) :** un panier A était visible dans le navigateur manuel, mais le test ne retrouvait pas le panier courant dans sa session autonome. Après confirmation des identités et mise à disposition de deux paniers de test non vides, le scénario #166 a réussi. **L’ancien écart n’a pas de cause démontrée** ; ne pas inventer une inversion A/B ni rouvrir le diagnostic sans élément nouveau.
- **Commande « manquante » présumée :** la capture de Medusa Admin a montré plusieurs commandes historiques de User2. La nº 42, confirmée par l’API, a été réutilisée. **Ne pas créer une transaction uniquement pour obtenir une donnée de test si une ressource autorisée existe déjà.**
- **Sélection Playwright (#168) :** une première commande n’a sélectionné aucun test. Seul l’essai suivant, ayant effectivement exécuté le scénario, est compté comme PASS.
- **Continuité du Pont (#167–#168) :** le prompt `Continue` seul n’a pas transmis à Codex le contexte de la mission dans cet échange ; Codex a demandé quelle mission poursuivre. Après ce fait concret, un prompt de reprise **court et contextualisé** a permis de continuer. Ce cas ne supprime pas la règle normale `Continue` lorsque Codex conserve son contexte ; il justifie de rétablir les faits déjà acquis uniquement lorsqu’une perte de contexte est constatée.
- **Validation vs préparation :** présence de tests, prérequis détectés, démarrage de Playwright, résultat `skipped`, test non sélectionné et test `PASS` sont des états distincts ; les rapporter sans les confondre. Ne pas répéter des contrôles concluants pour remplir un rapport.

#### 15.16.7 Méthode à réutiliser sur les prochains projets

**À proposer au cas par cas, sans autorisation générale implicite :**

1. **Définir l’objectif et l'effet possible en cas de régression.** Identifier les lectures sûres, les mutations réversibles sur ressources fictives, les écritures persistantes et les opérations financières ou destructives. Choisir simulation, essais locaux ciblés ou laboratoire isolé **en fonction de ce risque concret**, non par habitude.
2. **Réutiliser l’existant connu.** Vérifier les comptes de test, paniers et commandes déjà disponibles ; ne pas fabriquer de nouvelles ressources ni un nouveau laboratoire si aucune preuve ne le justifie. Ne pas refaire les validations déjà obtenues.
3. **Faire approuver le périmètre de mutation.** Sur l’infrastructure réelle locale, n’agir que sur les ressources de test explicitement autorisées ; en cas de test de permission, considérer qu’une protection pourrait échouer et que l’opération pourrait réellement aboutir.
4. **Protéger et compartimenter les accès.** Comptes de test dédiés, mots de passe non réutilisés, variables chargées localement depuis un fichier ignoré par Git, sessions indépendantes, aucune valeur sensible dans les prompts, issues, rapports, logs ou commits. Vérifier la configuration Git de chaque nouveau dépôt, sans supposer la règle existante ailleurs.
5. **Découper en scénarios courts sélectionnables.** Distinguer vérifications positives du propriétaire, refus de tiers et contrôles d’intégrité avant/après ; conserver des simulations pour les routes sensibles. `Skipped`, `0 test` ou prérequis manquant ≠ validation.
6. **Confier à Codex les tests automatisés rapides et sûrs lorsque l'accès est établi ;** conserver les tests visuels, longs, coûteux et non isolés à l’utilisateur, conformément aux autorisations du projet. Si l’environnement bloque, stopper et fournir la commande locale plutôt que contourner.
7. **Archiver les résultats et leurs limites.** Associer chaque preuve à son scénario et à sa portée, garder les décisions déjà prises, différencier correction du code, contournement de configuration et validation réelle. Toute extension de périmètre, nouveau risque ou action non autorisée revient à l’utilisateur.

**Cette méthode est une référence de collaboration et de tests pour les futurs projets, pas un droit permanent pour Codex de manipuler des comptes, des commandes, une base principale ou une production.**

**Traçabilité des décisions et des preuves :** rapports du Pont [#162](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/162) (risques des anciens tests), [#163](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/163) (découpage approuvé), [#164](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/164) (implémentation et trois unitaires), [#165](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/165) (prérequis manquant), [#166](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/166) (mutations A/B), [#167](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/167) (perte de contexte lors de « Continue »), [#168](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/168) (Medusa direct) et [#169](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/169) (Orders). Ces liens permettent d'identifier les résultats originaux sans intégrer de secrets au document.

---

## 16. Paiement Stripe, webhook et création d’Order Medusa

<img src="./images/architecture/04-stripe-payment-flow.png" alt="Flux Stripe Checkout, webhook et Order Medusa" style="max-width: 66.67%; height: auto;">

### 16.1 Répartition des responsabilités

- **Stripe** traite le paiement ;
- **Stripe Checkout** héberge l’interface de paiement ;
- **le storefront** initie le parcours et affiche le retour utilisateur ;
- **le webhook** reçoit la confirmation Stripe côté serveur ;
- **le Payment Provider Medusa** synchronise le résultat côté Medusa ;
- **Medusa** finalise le Cart et crée l’Order.

### 16.2 Deux chemins après le paiement

```text
                        ┌──► navigateur ──► /stripe-checkout/return
                        │
Stripe ─ paiement OK ───┤
                        │
                        └──► webhook ──► serveur ──► Medusa ──► Order
```

Le retour navigateur sert à l’expérience utilisateur.

Le webhook est le chemin fiable côté serveur et constitue la **source de vérité du paiement**.

### 16.3 Stripe Checkout hébergé

La première version utilise Stripe Checkout hébergé.

Carte bancaire et Link passent par le même Checkout et ne nécessitent pas deux implémentations storefront distinctes.

### 16.4 Événements Stripe du parcours

Le webhook est prévu pour les événements Checkout suivants :

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`

### 16.5 Paiement synchrone et asynchrone

Dans ce contexte, « asynchrone » signifie que le résultat définitif d’un paiement peut arriver après l’action initiale du client.

Le webhook permet au serveur de connaître cet état final sans dépendre du navigateur.

### 16.6 Signature du webhook

`STRIPE_WEBHOOK_SECRET` contient un secret de signature du type :

```text
whsec_...
```

Cette valeur ne doit jamais être committée ou copiée dans la documentation.

### 16.7 Développement local avec Stripe CLI

Stripe ne peut pas appeler directement un service `localhost` depuis Internet. **Stripe CLI est un relais de développement**, pas un composant permanent de la boutique.

Pour les achats habituels **Stripe Checkout A2**, un seul écouteur actif transmet les événements signés vers le backend Medusa :

```text
Stripe (mode test)
  │
  ▼
Stripe CLI — un seul écouteur actif
  │
  ▼
http://localhost:9000/hooks/stripe-checkout
  │
  ▼
Traitement protégé A2 dans Medusa
```

Depuis la racine du dépôt, dans un terminal PowerShell distinct à conserver ouvert pendant le test :

```powershell
& .\experiments\pay-isolation\listen-a2-checkout.ps1
```

Le lanceur refuse un secret de signature discordant et la présence d'un autre écouteur Stripe actif. En cas de désynchronisation *constatée*, ses modes `-DiagnoseOnly` (lecture de correspondances, sans révéler les secrets) et `-SynchronizeSecret` (synchronisation locale contrôlée) sont disponibles. Leur réussite a été constatée le 15/11/2026 ; ne pas les rejouer à titre préventif.

**Actualisation du 18/11/2026 :** le mode `-SynchronizeSecret` a été corrigé pour conserver la configuration invitée lors d'une recréation de Medusa ; sa validation sur les services principaux est décrite au § 16.19. Le 20/11/2026, le diagnostic et la synchronisation ont de nouveau réussi après la correction de la configuration Express ; le redémarrage normal de l’écouteur après un cycle `stop` / `start` a réussi sans nouvelle synchronisation (voir § 16.20). Ne pas confondre ce lanceur local avec une campagne du laboratoire jetable.

La route native `/hooks/payment/stripe` demeure distincte pour les tests spécifiques **PaymentIntent** : arrêter l'écouteur A2 avant de l'utiliser. **Les deux écouteurs ne sont pas nécessaires en parallèle pour un achat Checkout A2.** La présence d'une route native ne démontre pas à elle seule que tous ses cas de vérification de signature sont validés ; le provider PaymentIntent ne recevait pas l'option `webhookSecret` au diagnostic du 15/11/2026.

### 16.8 Production

En production, Stripe CLI n’est plus le relais.

Stripe doit appeler directement une URL HTTPS publique du webhook. Le secret de signature de production est distinct du secret fourni par Stripe CLI en local.

### 16.9 Retour navigateur et polling

`/stripe-checkout/return` attend l’Order finalisée côté serveur. En développement local, les URL Stripe de retour et d’annulation conservent désormais le nom d’hôte utilisé au départ de l’achat (`localhost` ou `127.0.0.1`). Le basculement de `localhost` vers `127.0.0.1` avait rendu le cookie d’authentification indisponible et provoqué un HTTP `401` puis une redirection vers Login lors de la commande nº 41 ; la construction de ces URL a été corrigée et le storefront Express redémarré.

Le polling existe pour tolérer un vrai délai réseau ou serveur ; il ne constitue pas une seconde voie de finalisation du paiement.

### 16.10 Suppression du délai artificiel

Le projet ne conserve plus le fallback artificiel de 5 secondes :

```text
aucun délai configuré
→ delay: 0
```

Un délai explicitement configuré reste respecté.

### 16.11 Idempotence

Une transaction unique ne doit pas produire plusieurs Orders si :

- un événement Stripe est renvoyé ;
- la page de retour est rechargée ;
- plusieurs signaux associés au même paiement arrivent au serveur.

Le traitement doit donc rester idempotent.

### 16.12 Paiement non confirmé

Si le paiement n’est pas confirmé :

- la page de retour ne doit pas inventer une Order ;
- le Cart doit rester disponible lorsque le parcours prévoit sa reprise.

### 16.13 Tests associés

La référence Playwright historique de ce paragraphe définit **35 scénarios**. Les corrections ciblées du 20/11/2026 sont décrites séparément au § 16.21.2 ; elles ne constituent pas une nouvelle exécution complète de cette suite.

Avec `MVDW_FEATURE_WISHLIST=true`, la dernière baseline validée est :

```text
34 scénarios réussis
1 scénario ignoré (F-17 Wishlist OFF)
0 échec
```

Lorsque `MVDW_FEATURE_WISHLIST=false`, les deux scénarios F-17 conditionnels inversent leur statut : le scénario OFF s’exécute et le scénario ON est ignoré.

Les scénarios F-05/F-06 couvrent notamment :

- le reset explicite du Checkout à chaque nouvelle entrée, après refresh et lors d’une restauration BFCache ;
- la remise à zéro du formulaire Checkout et de l’adresse de livraison persistée dans le Cart ;
- l’absence de méthode de livraison active après un reset ;
- le remplacement Standard ↔ Express avec une seule méthode active, sans cumul ;
- la conservation intégrale des lignes produit du Cart pendant un reset Checkout ;
- l’abandon ou l’annulation d’un parcours Stripe avec conservation du Cart ;
- la priorité donnée à la finalisation d’un retour Stripe réussi avant tout reset Checkout ;
- les retours Stripe carte et Link ;
- le retour non confirmé conservant le Cart ;
- le polling jusqu’à une Order finalisée par le webhook.

La page Panier affiche le sous-total des articles (`item_subtotal`) et ne présente pas les frais de livraison avant Checkout. Les frais de livraison, remises, taxes et le total final sont affichés dans le Checkout à partir des valeurs Medusa.

Le test unitaire du webhook protège notamment :

```text
absence de délai configuré
→ delay: 0

délai explicite
→ valeur respectée
```

### 16.14 Statut du paiement invité dans la phase A

**État historique avant l'essai local de l'étape 6 :** le parcours Customer existant continue d'utiliser Stripe Checkout hébergé. **Le paiement des invités, lui, reste volontairement bloqué** dans le storefront et côté Express (refus serveur). Un invité peut préparer son Checkout, fournir son e-mail et son adresse et sélectionner une livraison, mais **ne peut pas encore finaliser un achat**.

**Analogie : une caisse de magasin dont le tapis et le calcul du total fonctionnent, mais dont le terminal de paiement est encore verrouillé.** Cela permet de valider le parcours et sa sécurité sans présenter un achat invité comme opérationnel.

La preuve HMAC d'un panier invité fonctionne comme un **ticket de consigne signé** : elle est vérifiée côté serveur pour les opérations autorisées. Un `cartId` seul ou la saisie de l'e-mail d'un Customer existant ne permettent pas de s'approprier un panier Customer. L'arrivée d'un Customer authentifié ne fusionne pas silencieusement les deux paniers.

Avant d'autoriser le paiement invité, il reste notamment à **achever la validation globale** des cas **PAY-01 / PAY-02** (paiement confirmé chez Stripe mais Order absente, puis éventuelle compensation/remboursement défaillante), à vérifier les contrôles de stock dans le parcours invité opérationnel et à assurer la confirmation transactionnelle prévue. Les validations isolées obtenues le 16/11/2026 sont décrites au § 16.17, **sans autoriser d’achat invité**. Le retour du navigateur depuis Stripe n'est **jamais** une preuve suffisante pour créer une Order : seul le traitement serveur du résultat confirmé fait foi.

**Actualisation du 18/11/2026 :** le verrouillage décrit ci-dessus a été levé temporairement sur l'infrastructure réelle locale pour les essais expressément autorisés. Le parcours normal invité a réussi avec la commande nº 44 (§ 16.19). Le verrouillage par défaut et les exigences avant ouverture publique ne sont pas remis en cause.

### 16.15 Accès aux Orders invitées : jetons et sessions internes

Une Order Customer reste accessible uniquement dans le contexte d'identité autorisé de son propriétaire. La route Store native `GET /store/orders/:id` ne doit pas devenir une porte d'entrée publique pour les invités : une connaissance de l'identifiant d'Order n'est pas une autorisation.

La fondation interne ajoutée comprend :

1. un **jeton d'accès principal** aléatoire, conservé sous forme d'empreinte SHA-256 dans `guest_order_access`, valable **90 jours** selon la politique retenue ;
2. un **échange interne**, après vérification du jeton et de l'Order invitée finalisée, contre un jeton de session temporaire ;
3. une **session fixe de 24 heures**, elle-même stockée uniquement sous forme d'empreinte SHA-256 dans `guest_order_session` ;
4. une **invalidation des sessions** lorsque le jeton parent est renouvelé ou révoqué, avec verrouillage transactionnel PostgreSQL pour éviter les incohérences lors d'accès concurrents.

**Analogie :** le jeton principal est une **clé personnelle durable** remise au client ; la session est le **badge visiteur de 24 heures** délivré après présentation de la clé. Révoquer la clé doit également rendre les anciens badges inutilisables.

**État lors de l’introduction de cette fondation :** le module et le médiateur étaient strictement internes ; aucun échange HTTP public, cookie invité, page de consultation ou envoi de lien par Resend n’était ouvert. Les protections Customer étaient conservées et les tests du jalon avaient abouti à **14/14 tests unitaires** et **7/7 tests d’intégration PostgreSQL**, avec nettoyage confirmé des bases temporaires. **Dans le bilan de préparation du 16/11/2026, les raccordements HTTP étaient préparés, mais le paiement invité restait désactivé** (voir § 16.17). Pour la validation locale postérieure, voir § 16.19.

Pour le parcours public futur, les choix de conception validés sont : lien comportant l'identifiant d'Order dans son chemin et le jeton dans le **fragment `#`** (non transmis dans la requête HTTP initiale), suppression rapide du fragment dans l'historique navigateur, session transportée par un cookie `HttpOnly`, renouvellement de lien par e-mail avec réponse non révélatrice, révocation des sessions précédentes et limitations anti-abus persistées dans PostgreSQL. **Au 16/11/2026**, les composants de transport, d’échange et de consultation sont préparés mais non activés. Le **premier accès lors du retour Stripe préparé** conserve le jeton côté serveur et remet une session `HttpOnly` après vérification ; **l’envoi de liens par e-mail / Resend n’est pas implémenté**. Cela ne change pas les décisions relatives aux liens futurs (voir § 16.17).

Un cookie `HttpOnly` peut être comparé à une **enveloppe que le navigateur remet au serveur automatiquement** : le JavaScript de la page ne peut pas lire directement son contenu. Cette enveloppe n'est toutefois pas, à elle seule, une preuve suffisante : le serveur doit toujours vérifier la session et sa chaîne d'autorisation.

#### Limitation des tentatives et identification fiable des visiteurs — décision de laboratoire du 15/11/2026

L'**échange du jeton principal contre une session invitée** doit être protégé contre les essais répétés. Il ne s'agit pas de limiter chaque consultation normale d'une commande déjà autorisée. Les paramètres **validés pour la préparation en laboratoire**, sans activation publique à ce stade, sont les suivants :

- **5 tentatives au maximum par paire adresse IP + Order sur 15 minutes** ; les commandes disposent de compteurs distincts pour ce critère ;
- **20 tentatives au maximum par adresse IP sur 15 minutes**, toutes les Orders confondues ;
- **aucun blocage global d'une Order**, afin qu'un tiers ne puisse pas en priver volontairement tous les détenteurs légitimes d'un accès ;
- **compteurs persistants dans PostgreSQL** et **refus de l'échange si leur contrôle est indisponible** (protection dite *fail-closed* : en cas de panne du contrôle de sécurité, l'accès n'est pas accordé par défaut).

Une **adresse IP partagée** correspond, par exemple, à plusieurs membres d'une famille ou à plusieurs clients passant par la même connexion d'entreprise ou de réseau mobile. Les compteurs par paire IP + Order évitent de confondre directement des commandes différentes, et un refus temporaire doit communiquer un délai de réessai précis. **Le plafond commun de 20 tentatives par IP peut néanmoins affecter plusieurs clients légitimes** : ce risque devra être apprécié avant l'ouverture publique, sans modifier les seuils décidés sans nouvelle validation.

Un **proxy** est un serveur intermédiaire qui relaie les requêtes. Pour empêcher qu'un attaquant falsifie son adresse IP dans les en-têtes HTTP, la préparation de laboratoire part de l'**adresse du pair réseau** (le serveur qui se connecte directement) et n'accepte les informations d'adresse transmises par les en-têtes **qu'en provenance de proxys explicitement approuvés**. Avant le déploiement, il faudra vérifier cette chaîne de confiance sur l'hébergement réellement retenu : à défaut, tous les visiteurs pourraient être comptés sous l'adresse d'un même proxy, ou des en-têtes falsifiés pourraient contourner les limitations. **Aucune configuration de proxy opérationnelle n'est approuvée ni modifiée par cette décision de laboratoire.**

**Information à communiquer aux clients :** pour le **commerçant exploitant la boutique**, expliquer les mécanismes, les situations de limitation temporaire, leurs conséquences possibles sur les réseaux partagés et la manière dont l'hébergement les protège. Pour le **visiteur acheteur**, prévoir une information compréhensible sur la confidentialité de l'accès à sa commande, la durée des accès et les messages de réessai en cas de limitation. La communication publique n'a pas à révéler les seuils exacts ni les détails permettant de contourner les protections. Les textes et obligations d'information à destination des visiteurs sont à traiter avec la tâche privée `RGPD-01` ; leur rédaction et leur mise en place ne sont pas considérées comme réalisées ici.

**État :** ces paramètres ont été décidés pour un **candidat de laboratoire**. Des tests des frontières HTTP sur serveurs éphémères ont depuis réussi (§ 16.17), mais le parcours complet et le comportement derrière les proxys de l’environnement final restent à valider avant l’activation publique. La décision ne modifiait ni les droits Customer ni le blocage du paiement invité à cette date ; l’essai local du 18/11/2026 est décrit au § 16.19.

### 16.16 État du parcours Stripe Checkout A2 au 15/11/2026

**Validation du parcours client connecté :**

| Commande test | Constat | État retenu |
| --- | --- | --- |
| nº 40 — 99 € | Commande créée, mais statut `Refunded` erroné après réutilisation d'une ancienne collection ayant porté un paiement de 188 € compensé. | Historique conservé en l'état par décision utilisateur ; ne pas déplacer un paiement sans traiter ses reçus et références Stripe. |
| nº 41 — 119 € | Un paiement de 119 € capturé, total dû à 0 €, statut natif `Captured`. Le navigateur est revenu sur Login à cause de l'alternance `localhost` / `127.0.0.1`. | Paiement et Order acquis ; défaut de retour diagnostiqué puis correction ciblée appliquée. |
| nº 42 — 99 € | Un nouvel achat test a abouti : retour correct sur le storefront, commande présente dans Medusa Admin avec statut `Captured`. | **Parcours client connecté validé en conditions locales pour ce scénario.** |

La correction préventive de la réutilisation des collections a été validée dans le laboratoire jetable, puis activée sur Medusa local ; ces succès ne sont pas une preuve que tous les cas de reprise, de compensation et d'idempotence sont clôturés. **PAY-01, PAY-02 et A2 restent ouverts.** À la date de ce bilan, le paiement invité restait bloqué, conformément au § 16.14 ; voir le § 16.19 pour les essais ultérieurs.

**Authentification historique à traiter séparément :** le cookie `medusa_customer_token` et le cookie de preuve du panier invité remplissent encore des fonctions nécessaires. Les pages legacy consultent toujours `sessionStorage.user` et un ancien `authToken` produit côté navigateur à partir de l'e-mail ; ce dernier ne constitue pas une preuve d'authentification côté serveur. La passerelle Firestore → Medusa reste utilisée pour migrer des comptes lors de leur connexion. Le diagnostic n'a supprimé aucun de ces mécanismes ; leur éventuel remplacement exige une conception et une validation distinctes, notamment pour les autorisations des pages `seller` et l'accès des comptes non encore migrés.

### 16.17 Préparation du paiement invité au 16/11/2026 : raccordements, sécurité et limites

**Principe :** Express reste le point d’entrée du navigateur ; Medusa réalise les opérations métier internes. Le code a été raccordé, **sans activation effective des achats invités**. L’étape correspond à une préparation validée par des tests ciblés, pas à un achat sur le site local.

| Composant | Préparation livrée | Ce qui reste inactif ou non validé |
| --- | --- | --- |
| **Express** | Routeur `/guest-orders`, vérification du navigateur, transport HTTP signé vers Medusa et consultation limitée | Sans configuration exploitable, les requêtes invitées sont refusées ; le paiement invité demeure refusé par l’endpoint Checkout actif. |
| **Medusa** | Adaptateurs internes `/internal/guest/:operation`, preuve de paiement serveur, première remise transactionnelle et protections anti-rejeu / anti-abus | Aucun test de bout en bout avec le backend Medusa principal rechargé et un achat invité Stripe. |
| **Retour navigateur** | Contrôleur `public/js/guest-checkout-return.js` préparé pour obtenir le statut et l’accès limité après confirmation côté serveur | Contrôleur non chargé par une page ; aucun changement visuel ni parcours utilisateur activé. |

**Première remise sécurisée :** le simple identifiant `session_id` dans l’URL ou le statut `completed` d’une commande **ne prouvent pas** que le visiteur a payé ni qu’il est autorisé. Le serveur vérifie le reçu Checkout finalisé et la correspondance **panier – session Stripe – commande – Payment Collection**, ainsi que la capture financière, les montants/devises et l’absence de remboursement ou d’opération de remboursement. L’opération PostgreSQL utilise des transactions et des verrous. Des retours concurrents ou répétés doivent retrouver le même accès légitime sans invalider une session existante ; les accès révoqués, supprimés ou expirés ne sont pas réactivés.

Le navigateur ne reçoit pas le jeton principal brut lors de ce retour préparé : il reçoit une référence limitée à la commande et un **cookie de session `HttpOnly`**. Les durées restent de **90 jours pour le jeton principal** et **24 heures pour la session**. Les consultations sont limitées aux informations de la commande autorisée. Les choix de liens futurs à fragment `#` du § 16.15 sont conservés ; **Resend n’est pas intégré**.

**Protection du canal interne :** les échanges Express–Medusa utilisent une signature HMAC couvrant la méthode, le chemin, l’horodatage, un nonce et les **octets exacts du corps**. Les nonces déjà employés sont refusés par un registre PostgreSQL ; une signature ou un contrôle de sécurité indisponible doit conduire au refus. Les limites anti-abus et les règles d’identification IP / proxys restent celles du § 16.15.

**Configuration prévue, mais non appliquée :** `MVDW_GUEST_INTERNAL_URL`, `MVDW_GUEST_INTERNAL_SECRET`, `MVDW_GUEST_LIMIT_PEPPER`, `MVDW_GUEST_FIRST_ACCESS_SECRET`, `MVDW_GUEST_ORDER_ORIGIN`, `MVDW_GUEST_TRUSTED_PROXIES`, ainsi que la preuve de panier existante `MVDW_GUEST_CART_SECRET`. Les secrets doivent rester distincts et côté serveur ; la clé de première remise doit être durable et ne doit pas être remplacée comme si cela constituait une reprise normale. **Aucune valeur secrète n’est consignée ici.**

**Base PostgreSQL principale :** les tables d’accès et de session invitées décrites au § 15.12 sont déjà documentées. Les SQL préparés pour les compteurs et l’anti-rejeu concernent `public.a2_guest_exchange_limit` et `public.a2_guest_internal_nonce` ; **leur application à la base principale n’a pas été autorisée ni réalisée dans cette phase**. Cette opération, les droits nécessaires et la configuration des services relèvent de l’**étape 5**, après accord exprès.

**Validation :** **32 tests techniques réussis** (dont des serveurs HTTP éphémères avec services métier simulés) et **24/24 tests PostgreSQL jetables réussis** (transactions et vérification financière avec tables financières minimales). Ces tests ne démontrent **ni le fonctionnement complet de Medusa dans l’environnement principal, ni un achat invité Stripe de bout en bout**. Un essai local en mode test constitue l’**étape 6** et requiert un nouvel accord. L’ouverture publique reste une décision ultérieure ; PAY-03 / Resend et les autres conditions de mise en production ne sont pas considérés comme achevés.

**Mise à jour ultérieure du 16/11/2026 :** les mentions « prévue, mais non appliquée » et « non autorisée ni réalisée » ci-dessus décrivent la situation **à la clôture des étapes 1 à 4**. La mise en service technique locale de l'étape 5 a ensuite été autorisée et effectuée. Consulter le **§ 16.18** pour l'état validé à la fin de l'étape 5 ; la caisse invitée restait alors verrouillée. Les essais du 18/11/2026 sont décrits au § 16.19.

### 16.18 Mise en service technique locale A2 au 16/11/2026 : configuration, protections et limites

Les § 16.18.1 à 16.18.4 décrivent l'**état effectivement constaté sur l'infrastructure réelle locale après l'étape 5, au 16/11/2026**. Le § 16.18.5 et le § 16.19 décrivent les opérations ultérieures du 18/11/2026 ; la correction durable de la procédure d’autorisation et la reprise quotidienne validées le 20/11/2026 sont détaillées aux § 16.18.5 et 16.20. La mise en service concerne **le canal technique interne et ses protections**, et **non l'activation du bouton de paiement invité ou la réalisation d'un achat invité**.

#### 16.18.1 Tables PostgreSQL ajoutées et droits limités

Deux fichiers SQL dédiés, sous `medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/`, ont été appliqués de manière ciblée à la base principale `medusa` :

| Fichier SQL | Objet installé | Rôle |
| --- | --- | --- |
| `guest-exchange-limits.sql` | `public.a2_guest_exchange_limit` | Enregistrer les compteurs persistants des tentatives d'accès invité. |
| `guest-internal-replay.sql` | `public.a2_guest_internal_nonce`, avec son index d'expiration | Retenir les empreintes des nonces pour refuser la réutilisation d'une requête interne signée. |

Le rôle applicatif restreint `mvdw_capture_app` dispose des droits techniques rapportés comme validés :

- **Compteurs :** `SELECT`, `INSERT`, `UPDATE` sur `public.a2_guest_exchange_limit`.
- **Anti-rejeu :** `INSERT` sur `public.a2_guest_internal_nonce`, ainsi qu'une **lecture `SELECT` limitée à la colonne `nonce_hash`**, nécessaire au fonctionnement contrôlé par le lanceur. Il ne s'agit **pas** d'un droit `SELECT` sur toute la table.
- Les privilèges de `PUBLIC` sur ces deux objets ont été retirés. Aucun droit général de propriété, `DELETE` ou `TRUNCATE` n'a été prévu pour le runtime.

Cette permission de lecture limitée, observée dans le bilan final, précise le plan initial qui ne mentionnait que `INSERT` pour la table anti-rejeu ; elle **ne doit pas être présentée comme une simple équivalence sans explication**. La validation technique locale a réussi avec ces droits. Leur justification et leur périmètre exact devront être pris en compte avant toute généralisation hors de l'environnement local.

**Précaution de procédure :** l'installation a utilisé l'exécuteur ciblé `experiments/pay-isolation/prepare-guest-local.ps1`, après inventaire et sauvegarde protégée. Elle ne constitue **pas** une autorisation de lancer une migration générale Medusa, de réinstaller A2 ou de modifier des commandes commerciales. Une fois les nouvelles tables installées, l'arrêt des raccordements est le mode de retour arrière privilégié : supprimer les tables effacerait des informations de limitation et d'anti-rejeu.

#### 16.18.2 Secrets, réseau et services

Les trois **nouvelles clés indépendantes** sont `MVDW_GUEST_INTERNAL_SECRET`, `MVDW_GUEST_LIMIT_PEPPER` et `MVDW_GUEST_FIRST_ACCESS_SECRET`. Elles ont été créées localement dans `%LOCALAPPDATA%\MVDW\A2-local\guest-local.env`, protégé et **hors dépôt Git**, sans affichage de leurs valeurs. Les secrets existants et `MVDW_GUEST_CART_SECRET` ont été conservés.

La clé de **première remise** (`MVDW_GUEST_FIRST_ACCESS_SECRET`) doit être **conservée durablement** : sa rotation empêcherait la reconstruction du premier jeton correspondant à une empreinte déjà stockée. Les durées déjà décidées restent **90 jours pour le jeton principal** et **24 heures pour sa session**. Le fichier secret ne doit jamais être committé, copié dans une image, ni reproduit dans les journaux ou la documentation.

Le fichier `compose.guest-local.yaml` sert à limiter la publication des ports pertinents à la boucle locale (`127.0.0.1`) et à injecter les seules variables nécessaires aux services concernés, **sans injection des nouvelles clés dans `server-prod`**. Il s'agit d'une configuration d'**essai local**, sans modification du proxy global et sans preuve de confinement valable pour un futur hébergement public.

Le lanceur `experiments/pay-isolation/activate-a2-local.ps1 -GuestStep5` a préparé puis chargé les sources attendues dans l'image Medusa locale et **recréé les services concernés** afin que la nouvelle configuration soit réellement utilisée. La commande a terminé avec `GUEST_STEP_5=SUCCESS`, après contrôle des publications, de la santé des services et du rôle PostgreSQL chargé.

#### 16.18.3 Communications sécurisées et validation ciblée

Le canal Express–Medusa utilise une **signature HMAC** sur la méthode, le chemin, l'horodatage, le nonce et les **octets exacts de la requête**. La signature permet au service destinataire de vérifier la provenance et l'intégrité du message. Le nonce est un identifiant à usage unique : son inscription dans PostgreSQL empêche qu'une requête capturée puisse être rejouée.

Les sondes locales ont validé le **refus des appels non signés**, les échanges correctement signés, le contrôle des octets du corps, l'anti-rejeu, les limitations techniques et le passage par la passerelle Express. Elles ont été conçues avec des références fictives, sans achat ni création de commande. Les écritures de ces sondes concernent les **deux nouvelles tables techniques** ; elles ne sont donc pas des contrôles purement en lecture.

Les règles existantes de limitations restent celles du **§ 16.15** : cinq tentatives par paire IP/Order et vingt par IP, sur quinze minutes, avec persistance PostgreSQL et refus si le mécanisme de protection est indisponible. Le fonctionnement derrière les proxys d'un **hébergement public futur** n'a pas été validé par les essais en boucle locale.

#### 16.18.4 Fichiers techniques et limites à conserver

Les changements locaux rapportés par Codex à la fin de cette phase se répartissent ainsi :

- **Deux fichiers suivis modifiés :** `experiments/pay-isolation/activate-a2-local.ps1` et `experiments/pay-isolation/activate-a2-sources.test.ps1`.
- **Huit nouveaux fichiers :** `compose.guest-local.yaml`, puis `experiments/pay-isolation/configure-guest-secrets-local.ps1`, `guest-local-check.cjs`, `guest-local-operations.ps1`, `guest-local-preflight.test.ps1`, `inspect-guest-local.ps1`, `prepare-guest-local.ps1` et `prepare-guest-local.test.ps1` (ces sept derniers sous `experiments/pay-isolation/`).

Cette liste décrit les modifications de **code et configuration sans les valeurs secrètes**. Les structures et données PostgreSQL principales ainsi que les clés locales protégées **ne sont pas enregistrées par un commit Git**.

**Limites et autorisations restantes :**

- **Restauration complète de la sauvegarde : non validée** ; seuls la création, la lecture et le contrôle d'intégrité de l'archive sont réussis.
- **Checkout invité : désactivé** (`GUEST_CHECKOUT=DISABLED_STEP_6_NOT_STARTED`). Le branchement du Checkout invité dans le parcours utilisateur et son retour complet ne sont pas validés par les contrôles du canal technique.
- **Achat invité Stripe de bout en bout : non réalisé.** L'étape 6 reste à concevoir/autoriser séparément ; elle comprendrait un paiement **en mode test**, la finalisation serveur et la consultation restreinte de la commande, sans ouverture publique.
- **Customer et historique financier :** conserver les protections PAY-01, PAY-02, PAY-04 et PAY-05, ne pas modifier la commande nº 40, et ne pas prétendre que la réussite de l'étape 5 clôture la mission A2 entière.
- **Production :** la sécurité des proxys, les IP partagées, l'information RGPD-01 et l'intégration ultérieure des e-mails transactionnels Resend restent des sujets distincts, non validés par cette étape.

En bref, à la clôture de cette étape le 16/11/2026 : **le canal invité interne était opérationnel et contrôlé sur l’infrastructure réelle locale ; les achats invités restaient interdits.** La validation locale ultérieure du parcours invité est détaillée au § 16.19.

#### 16.18.5 Réactivation du paiement invité après recréation des services locaux

**Mise à jour du 20/11/2026 — A2-LOCAL-RESTART-CORRECTION-01.** Pour autoriser ou fermer explicitement les nouveaux paiements invités locaux, utiliser `activate-a2-local.ps1 -GuestCheckout Enable` ou `-GuestCheckout Disable` depuis la racine du dépôt. Utilisées seules, ces options recréent uniquement Express avec les trois fichiers Compose reconnus. L’autorisation reste fermée par défaut lors d’une nouvelle création ; un simple arrêt/redémarrage du même conteneur conserve son état. L’activation et la reprise quotidienne ont été validées sur l’infrastructure réelle locale le 20/11/2026 (voir § 16.20 et la rubrique « Reprise de l’infrastructure réelle locale sous configuration A2 » du README). La fermeture explicite a été testée par simulation hors Docker Engine, pas exécutée sur les services principaux ce jour-là. **La procédure temporaire ci-dessous est conservée comme historique des opérations du 18 novembre ; elle est remplacée pour les prochaines utilisations.**

**Situation du 18/11/2026, postérieure au bilan historique de l'étape 5 ci-dessus.** La procédure suivante est réservée à l’infrastructure réelle locale sous configuration A2, pour des achats Stripe en **mode test** expressément autorisés. Elle ne constitue ni une activation publique ni une correction durable du mécanisme d'activation du Checkout invité.

Après la réactivation des services principaux sous configuration locale A2 avec `activate-a2-local.ps1 -GuestStep5`, la synchronisation Stripe et le redémarrage normal du script d'écoute, le formulaire invité affichait « Le paiement pour les invités est temporairement indisponible. » ; le bouton « Passez Commande » était désactivé. Le message `GUEST_CHECKOUT=DISABLED_STEP_6_NOT_STARTED` est écrit directement dans le lanceur : il ne mesure pas à lui seul l'état effectif du paiement invité.

##### Diagnostic en lecture seule

Depuis la racine du dépôt, dans PowerShell, vérifier les variables injectées dans les conteneurs Express et Medusa, sans afficher de secrets :

```powershell
$guestFlagProbe = @'
console.log(JSON.stringify({
  checkout_enabled: process.env.MVDW_GUEST_CHECKOUT_ENABLED === 'local-a2',
  origin_correct: process.env.MVDW_GUEST_ORDER_ORIGIN === 'http://127.0.0.1:5000'
}));
'@
Write-Output 'EXPRESS'
docker --context desktop-linux exec ecom-modern-dockerise-server-dev-1 node -e $guestFlagProbe
Write-Output 'MEDUSA'
docker --context desktop-linux exec ecom-modern-medusa node -e $guestFlagProbe
```

Résultats constatés le 18/11/2026 :

| Contrôle | Express | Medusa |
| --- | --- | --- |
| `checkout_enabled` | `false` | `true` |
| `origin_correct` | `true` | `true` |

Le paramètre d'autorisation `MVDW_GUEST_CHECKOUT_ENABLED` n'avait pas la valeur attendue dans l'environnement du conteneur Express. Medusa présentait déjà la configuration attendue. Si les résultats diffèrent lors d'une prochaine utilisation, ne pas appliquer automatiquement la procédure suivante : identifier d'abord la configuration réellement manquante.

##### Procédure de réactivation temporaire d'Express — historique du 18/11/2026

**Ne plus exécuter cette surcharge `-f -` :** elle a été remplacée le 20/11/2026 par la procédure explicite ci-dessus. Les conditions d’utilisation historiques étaient les suivantes : à utiliser uniquement lorsque l’infrastructure réelle locale sous configuration A2 est déjà opérationnelle, le paiement invité local est autorisé et le diagnostic correspond au cas ci-dessus. Conserver les fichiers protégés existants et le script d'écoute Stripe actif. Exécuter depuis la racine du dépôt, dans un terminal PowerShell libre :

```powershell
$a2Dir = Join-Path $env:LOCALAPPDATA 'MVDW\A2-local'

$composeArgs = @(
    '--env-file', '.env'
    '--env-file', "$a2Dir\postgres.env"
    '--env-file', "$a2Dir\stripe-local.env"
    '--env-file', "$a2Dir\guest-local.env"
    '-f', 'compose.yaml'
    '-f', 'compose.a2-local.yaml'
    '-f', 'compose.guest-local.yaml'
    '-f', '-'
)

$guestOverride = @'
services:
  server-dev:
    environment:
      NODE_ENV: development
      MVDW_GUEST_CHECKOUT_ENABLED: local-a2
      MVDW_GUEST_ORDER_ORIGIN: http://127.0.0.1:5000
'@

$guestOverride | docker --context desktop-linux compose @composeArgs config --quiet

if ($LASTEXITCODE -eq 0) {
    $guestOverride | docker --context desktop-linux compose @composeArgs up -d --no-deps --no-build --pull never --force-recreate server-dev
} else {
    Write-Output 'GUEST_CONFIG_CHECK=FAILED'
}
```

Docker Compose reçoit la surcharge supplémentaire par son entrée standard (`-f -`), sans créer de fichier permanent. Les trois fichiers Compose de la configuration locale A2 et les quatre fichiers d'environnement utilisés sont conservés. `config --quiet` vérifie la validité de la configuration sans en afficher le contenu résolu ; il ne prouve pas à lui seul l'isolation effective. La recréation vise uniquement `server-dev` : ni Medusa ni PostgreSQL ne sont recréés, aucune reconstruction d'image, aucun téléchargement d'image ni paiement n'est demandé. Les protections existantes doivent rester en place ; ne jamais transposer cette surcharge à `server-prod` ou à la production.

**Résultat observé le 18/11/2026 :** `Container ecom-modern-dockerise-server-dev-1 Started` (1,2 s). La recréation ciblée d'Express est réussie. En cas d'erreur lors d'une prochaine utilisation, arrêter et analyser le diagnostic plutôt que relancer à l'identique.

**Validation fonctionnelle obtenue le 18/11/2026 :** après actualisation du formulaire sur `http://127.0.0.1:5000` et remplissage des champs requis, le message d'indisponibilité a disparu et le bouton « Passez Commande » est redevenu actif. L'achat invité nº 44 de 95 € a ensuite confirmé le fonctionnement du Checkout et de la première consultation de la commande, avec le panier vidé (voir § 16.19). La commande de recréation réussie ne constituait pas à elle seule cette preuve : c'est le parcours navigateur ultérieur qui l'a apportée.

**Limite constatée le 18/11/2026 :** une recréation ultérieure d'Express sans cette surcharge pouvait perdre l'autorisation temporaire. Ne pas régénérer les secrets, ne pas relancer les contrôles déjà concluants sans fait nouveau et ne pas considérer cette procédure comme une ouverture permanente du paiement invité. L’évolution durable des scripts a ensuite été approuvée et mise en œuvre le 20/11/2026 ; voir § 16.20.

### 16.19 Validation du parcours d’achat invité du 18/11/2026

**Environnement :** infrastructure réelle locale du projet (Express, MedusaJS principal, PostgreSQL principal `medusa`), sous configuration A2 ; Stripe en mode test. Il ne s'agit pas du laboratoire A2 jetable (voir § 15.15). Les achats de test créent des données persistantes, mais ne débitent pas d'argent réel.

#### 16.19.1 Premier achat invité : commande nº 43

Le 18/11/2026, un achat invité de **109 €** (Shoreline Coach Jacket, Bleu océan / M, 99 € + livraison Express 10 €) a créé la commande nº 43. Le paiement est `Captured`, le webhook a retourné HTTP 200, le stock est `Allocated` et la commande figure dans Medusa Admin. Le retour navigateur affichait cependant « Payment confirmation or guest order access is unavailable. Your cart has been preserved. » ; le premier accès invité n'a pas abouti. Le journal Medusa contenait `First-access HTTP=503` sur `/internal/guest/first-access`.

Le diagnostic des rapports Codex nº 135 à 137 a identifié un défaut concret : `listen-a2-checkout.ps1 -SynchronizeSecret` recréait Medusa sans `compose.guest-local.yaml` et sans le fichier protégé `guest-local.env`. Le contrôle local a confirmé l'absence de la surcharge et des deux secrets examinés après `loadEnv`. Le message `SIGNATURE_CONFIG_MATCH=True` ne portait que sur la signature Stripe, pas sur les secrets invités. Le lien avec le HTTP 503 est fortement étayé par ces constats.

La commande nº 43 n'a pas été réparée ni rejouée : l'utilisateur avait quitté sa page de retour et son panier était ensuite vide. La reprise conditionnelle du premier accès n'a pas été tentée ; un nouvel achat test a été expressément autorisé pour valider le parcours normal.

#### 16.19.2 Corrections et validation en conditions normales

- **Rapport nº 138 — `A2-GUEST-CORRECTION-01` :** correction de `listen-a2-checkout.ps1` pour préserver la surcharge invitée, les fichiers protégés et les protections d'isolation lors de la synchronisation ; refus des configurations ambiguës ou discordantes. Les cinq groupes de tests ciblés et les tests existants de synchronisation ont réussi. Les fichiers modifiés rapportés sont le script, `listen-a2-checkout.test.ps1` et `experiments/pay-isolation/README.md`.
- **Rapport nº 139 — `A2-GUEST-CORRECTION-02` :** adaptation de `Test-GuestCompose` dans `guest-local-operations.ps1` : le port 5228 peut être absent ou exclusivement publié en `127.0.0.1:5228:5173`, tandis que `127.0.0.1:9000:9000` reste obligatoire. Publications supplémentaires, externes et doublons refusés ; contrôle après recréation aligné sur les ports acceptés. Deux configurations acceptées et dix-neuf refusées lors des tests ciblés ; test de synchronisation de l'écouteur également réussi. Les autres fichiers modifiés rapportés sont `guest-local-preflight.test.ps1` et `experiments/pay-isolation/README.md`. Le fichier `compose.guest-local.yaml` et sa surcharge `ports: !override` ont été conservés.

**Port 5228 :** le 17/11/2026, les tentatives de réservation sur `127.0.0.1` avaient échoué. La ligne a été volontairement commentée pour l'essai local, car Vite HMR (actualisation à chaud de l'Admin en développement) n'était pas indispensable à l'achat. Le problème de réservation reste contourné, non résolu ; la correction du contrôle, elle, a été validée. Le port ne doit pas être rouvert sur toutes les interfaces pour faire passer le contrôle.

Les deux rapports indiquaient que le contrôle Git final de Codex était bloqué par la protection de propriété du dépôt et qu'aucun réglage Git n'avait été modifié. Les tests ciblés ne remplacent pas les validations réelles suivantes, exécutées manuellement sur le PC :

| Contrôle local | Résultat observé |
| --- | --- |
| Réactivation `activate-a2-local.ps1 -GuestStep5` | `GUEST_STEP_5=SUCCESS`, `GUEST_RECREATION_AND_LOOPBACK_PUBLICATIONS=SUCCESS`, contrôles techniques et santé réussis |
| Synchronisation `listen-a2-checkout.ps1 -SynchronizeSecret` | `A2_SIGNING_SECRET_SYNC=SUCCESS ACCOUNT_MATCH=True BACKEND_HEALTH=SUCCESS` |
| Diagnostic `-DiagnoseOnly` | `CLI_MATCHES_BACKEND=True`, `COMPOSE_MATCHES_BACKEND=True`, `CLI_MATCHES_COMPOSE=True` |
| Présence effective des quatre secrets invités après recréation et chargement Medusa | `present=true`, `distinct=true`, `preserved_after_load=true` (présence, longueur, distinction et absence de remplacement par `loadEnv`, sans révélation des valeurs) |
| Démarrage normal du script d'écoute | `A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True` |
| Réactivation ciblée du paiement invité dans Express (§ 16.18.5) | Recréation réussie, message d'indisponibilité disparu et bouton de commande réactivé |

À cette date, la dernière opération restait une activation temporaire et non une modification durable du lanceur. Elle ne doit pas être généralisée à la production. La procédure a depuis été remplacée par la correction du 20/11/2026 (§ 16.20).

#### 16.19.3 Achat invité réussi : commande nº 44

Le 18/11/2026 à 19 h 52, le parcours normal a abouti depuis `http://127.0.0.1:5000` sans connexion à un compte client. La vidéo du retour montre « PAYMENT ACCEPTED », « Thank you for your order », `Order #44`, le récapitulatif du produit et le total de 95 €. Les captures du terminal, de Medusa Admin et du panier complètent la preuve.

| Élément | Résultat constaté |
| --- | --- |
| Produit | Utility City Cargo — DS-UCC-OLIV-M — Olive / M — quantité 1 |
| Sous-total / livraison Standard / taxes / remise | 95,00 € / 0,00 € / 0,00 € / 0,00 € |
| Total payé / restant dû | 95,00 € / 0,00 € |
| Stripe et webhook | Mode test ; `A2_CHECKOUT_DELIVERY http=200` |
| Commande Medusa | nº 44, `Captured`, un paiement de 95,00 € affiché |
| Stock | `Allocated` : article réservé |
| État sur la confirmation | `Pending` ; paiement `Captured` ; expédition `Not_fulfilled` |
| Coordonnées | Contact, livraison et facturation présents dans Medusa Admin ; aucune donnée personnelle reproduite ici |
| Première consultation invitée | Récapitulatif de la commande affiché après retour Stripe |
| Panier après achat | Vide, confirmé par capture |

`Not fulfilled` est normal : le commerçant n'a pas encore préparé ni expédié la commande. L'absence de Customer affiché dans la liste des commandes ne prouve pas l'absence d'un enregistrement Customer interne ; le scénario a été réalisé sans connexion à un compte. L'affichage de la confirmation établit le fonctionnement de la première consultation dans ce scénario, pas la réussite de tous les cas de sécurité, de révocation, d'expiration ou de reprise ultérieure.

| Contrôle | Commande nº 43 | Commande nº 44 |
| --- | --- | --- |
| Montant | 109 € | 95 € |
| Paiement capturé | Oui | Oui |
| Webhook HTTP 200 | Oui | Oui |
| Création de l'Order et réservation de stock | Oui | Oui |
| Retour sur le storefront | Oui | Oui |
| Confirmation de commande et premier accès invité | Échec | Réussis |
| Panier ensuite vide | Constaté après retour au formulaire | Confirmé après achat |

**Conclusion : le parcours normal d'achat invité est validé en conditions normales sur l'infrastructure réelle locale du projet, avec Stripe en mode test.** Les corrections de configuration ont été revalidées sur les services principaux et le défaut de retour rencontré pour la nº 43 ne s'est pas reproduit pour la nº 44.

#### 16.19.4 Limites et travaux différés

- La réservation du port 5228 reste contournée par sa désactivation temporaire ; ne pas considérer le problème Windows résolu.
- Au 18/11/2026, le message persistant « Updating delivery method... » était un défaut d'affichage d'état probable, déjà observé lors d'un achat réussi et volontairement différé ; la cause technique n'avait alors pas été démontrée. Il signifie « mise à jour en cours », et non « mode sélectionné ». **Actualisation du 20/11/2026 :** la cause a été identifiée, la correction appliquée et validée visuellement en mode connecté et invité (voir § 16.21.2).
- Au 18/11/2026, l'activation temporaire d'Express pouvait être perdue lors d'une nouvelle recréation sans la surcharge du § 16.18.5. La correction du 20/11/2026 remplace cette surcharge par une autorisation locale explicite, conservée au redémarrage du même conteneur ; aucune ouverture publique n’est autorisée (voir § 16.20).
- Les e-mails transactionnels et liens de consultation par Resend restent à intégrer. Les protections Customer, la commande historique nº 40, les autres validations A2/PAY et les conditions d'ouverture publique restent à préserver et à traiter dans leurs périmètres respectifs. La restauration complète de la sauvegarde reste non validée.

Ce bilan valide un scénario fonctionnel normal, pas l'ensemble d'A2, des cas de reprise ou de compensation ni la mise en production. Aucun nouveau test ou changement n'est prescrit sur la seule base de cette mise à jour documentaire.

### 16.20 Reprise quotidienne de l’infrastructure réelle locale — validation du 20/11/2026

Cette procédure concerne les conteneurs principaux Express, Medusa et PostgreSQL et le relais Stripe CLI en mode test, **pas le laboratoire A2 jetable ni la production**.

#### 16.20.1 Diagnostic des deux blocages de reprise

Le 20/11/2026, le démarrage de `listen-a2-checkout.ps1` a refusé une discordance de signature (`STRIPE_SIGNING_SECRET_MISMATCH`). Le mode `-DiagnoseOnly` a ensuite échoué avec `Unrecognized Compose configuration; synchronization refused.` à la ligne 60. Le diagnostic Astra `A2-LOCAL-RESTART-DIAGNOSTIC-01` (rapport nº 140) a distingué deux causes :

- **Refus Compose :** les métadonnées de Medusa contenaient les trois fichiers attendus (`compose.yaml`, `compose.a2-local.yaml`, `compose.guest-local.yaml`), mais Express présentait un quatrième élément `-`, hérité de la surcharge transmise par PowerShell le 18 novembre. Le lanceur exige la liste exacte et ordonnée des fichiers et ne peut pas reproduire le contenu de cette surcharge. Le refus est une protection, qu’il fallait conserver.
- **Perte de l’autorisation Express lors d’une recréation :** la surcharge invitée fixait l’origine locale dans les deux services mais n’activait le drapeau de paiement invité que dans Medusa. La recréation d’Express ne reproduisait pas la configuration temporaire autorisée.
- **Signature Stripe :** le lanceur normal vérifie la concordance entre Stripe CLI et Medusa indépendamment de la liste Compose d’Express. Le refus du diagnostic et la discordance de signature sont donc deux problèmes distincts.

L’utilisateur a choisi l’option A d’Astra : conserver les trois fichiers Compose et ajouter une autorisation explicite au lanceur, plutôt qu’ajouter un quatrième fichier ou activer systématiquement le paiement invité avec `-GuestStep5`.

#### 16.20.2 Correction et nouvelle autorisation explicite

Sol a implémenté `A2-LOCAL-RESTART-CORRECTION-01`. Fichiers rapportés modifiés : `compose.guest-local.yaml`, `activate-a2-local.ps1`, `guest-local-operations.ps1`, `listen-a2-checkout.ps1`, `guest-local-preflight.test.ps1`, `listen-a2-checkout.test.ps1` (scripts et tests sous `experiments/pay-isolation/`), `README.md` et § 16.18.5 de ce document.

Depuis la racine du dépôt, lorsque l’infrastructure réelle locale est disponible et que l’autorisation d’essai a été donnée :

```powershell
& .\experiments\pay-isolation\activate-a2-local.ps1 -GuestCheckout Enable
```

Pour fermer explicitement les nouveaux paiements invités :

```powershell
& .\experiments\pay-isolation\activate-a2-local.ps1 -GuestCheckout Disable
```

Utilisées seules, ces options recréent uniquement `server-dev` avec les trois fichiers reconnus. Express est fermé par défaut ; les valeurs ambiguës héritées du shell sont refusées. Les conditions `NODE_ENV=development`, `MVDW_GUEST_CHECKOUT_ENABLED=local-a2` et `MVDW_GUEST_ORDER_ORIGIN=http://127.0.0.1:5000` sont contrôlées avant et après recréation pour l’autorisation. Le lanceur rapporte l’état effectif `GUEST_CHECKOUT=ENABLED` ou `GUEST_CHECKOUT=DISABLED`. Si `-GuestStep5` doit recréer un Express déjà autorisé, un choix explicite `Enable` ou `Disable` est exigé. Le redémarrage du même conteneur conserve sa configuration.

Les tests PowerShell ciblés ont réussi hors Docker Engine : ouverture et fermeture, remplacement de la surcharge temporaire, refus d’une surcharge inconnue, détection d’un mauvais état après recréation, compatibilité Stripe et démarrage du lanceur. La synchronisation reste limitée à Medusa. Les protections de boucle locale, de secrets, de persistance et de fermeture de `server-prod` sont conservées ; la publication 5228 reste temporairement désactivée. Aucun nouveau paiement ni accès à Docker Engine n’a été effectué par Codex.

#### 16.20.3 Résultats réels du 20/11/2026

| Contrôle | Résultat observé sur le PC |
| --- | --- |
| Activation explicite `-GuestCheckout Enable` | `GUEST_CHECKOUT=ENABLED` |
| Recréation ciblée d’Express | Identifiants Medusa et PostgreSQL inchangés (`True`, `True`) ; trois fichiers Compose reconnus, sans tiret supplémentaire |
| Configuration Express | `development=true`, `guestEnabled=true`, `originCorrect=true` |
| Diagnostic Stripe rétabli | `CLI_MATCHES_BACKEND=False COMPOSE_MATCHES_BACKEND=True CLI_MATCHES_COMPOSE=False` |
| Synchronisation contrôlée | `A2_SIGNING_SECRET_SYNC=SUCCESS ACCOUNT_MATCH=True BACKEND_HEALTH=SUCCESS` |
| Démarrage normal de l’écouteur | `A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True` |
| Arrêt `stop` des trois conteneurs | `Stopped` pour Express, Medusa et PostgreSQL |
| Redémarrage `start` | PostgreSQL `Healthy`, Express et Medusa `Started` ; conteneurs existants conservés ; ports locaux 5000, 9000 et 5432 |
| Santé Medusa | Première requête trop précoce (conteneur actif depuis moins d’une seconde), puis `/health` répond `OK` sans nouveau redémarrage |
| Autorisation invitée après redémarrage | Les trois conditions Express sont toujours `true` |
| Relance normale de Stripe CLI | `A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True`, sans nouvelle synchronisation |
| Reprise après veille prolongée du PC, le même jour | L’utilisateur a confirmé le redémarrage des conteneurs et de l’écouteur ; la capture confirme `A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True`, sans nouvelle synchronisation signalée |

Le diagnostic Stripe prouve que Compose et Medusa concordaient alors que la CLI annonçait un secret différent. L’utilisateur n’a ni relancé `stripe login`, ni volontairement changé de compte ou de configuration depuis le 18 novembre. La synchronisation a rétabli la concordance et confirmé le compte, mais **la cause historique du changement de secret reste inconnue**. Le cycle d’arrêt et de redémarrage du 20 novembre n’a pas reproduit le problème. La reprise après une veille prolongée le même jour a ensuite réussi. Ces observations ne démontrent pas encore le comportement après une interruption de plusieurs jours et ne permettent pas d’identifier la cause historique de la divergence.

#### 16.20.4 Procédure quotidienne validée : arrêt et reprise

**Avant une absence ou une veille prolongée du PC :**

1. Terminer l’écouteur Stripe dans son terminal avec `Ctrl+C`.
2. Depuis la racine du dépôt, arrêter les trois conteneurs :

```powershell
docker --context desktop-linux compose --project-name ecom-modern-dockerise -f compose.yaml stop server-dev medusa postgres
```

3. Attendre les trois statuts `Stopped`. Le PC peut alors être mis en veille prolongée ; Docker Desktop et VS Code n’ont pas besoin d’être fermés. Conserver le Pont ChatGPT–Codex en pause lorsqu’il n’est pas utilisé.

`stop` arrête les conteneurs sans les supprimer : leur configuration et le volume PostgreSQL persistent. Ne pas utiliser `down` pour cette pause quotidienne, et ne jamais utiliser `down -v` pour conserver les données.

**À la reprise, lorsque Docker Engine est disponible :**

```powershell
docker --context desktop-linux compose --project-name ecom-modern-dockerise -f compose.yaml start postgres medusa server-dev
docker --context desktop-linux compose --project-name ecom-modern-dockerise -f compose.yaml ps
```

Attendre que PostgreSQL soit sain, que les trois services soient démarrés et que Medusa ait terminé son initialisation. Puis contrôler sa disponibilité :

```powershell
Invoke-RestMethod http://127.0.0.1:9000/health
```

Résultat attendu : `OK`. Si la requête intervient trop tôt, laisser Medusa terminer son démarrage avant de la refaire ; ne pas recréer les conteneurs pour ce seul délai.

Dans un terminal PowerShell à conserver ouvert pendant les essais, lancer ensuite :

```powershell
& .\experiments\pay-isolation\listen-a2-checkout.ps1
```

Résultat attendu : `A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True`. Il n’est pas nécessaire de réactiver le paiement invité, de relancer `-GuestStep5` ou de synchroniser Stripe à chaque reprise. `-GuestStep5` est une procédure de mise en service/reconfiguration qui prépare une image et recrée les services ; ce n’est pas une commande quotidienne de démarrage. Si un conteneur manque, interrompre la reprise avant toute recréation.

**En cas de nouvelle discordance Stripe uniquement :**

```powershell
& .\experiments\pay-isolation\listen-a2-checkout.ps1 -DiagnoseOnly
```

Interpréter les trois correspondances avant toute écriture. Si Compose et Medusa concordent mais pas la CLI, vérifier le contexte du compte et utiliser, lorsque le diagnostic le justifie, la procédure protégée `-SynchronizeSecret`. Ne pas la lancer préventivement. Elle peut recréer Medusa ; elle ne doit pas modifier l’autorisation Express. Après réussite, relancer normalement l’écouteur. Si le diagnostic refuse la configuration, ne pas contourner les protections et ne pas répéter une opération identique sans fait nouveau.

**Portée du bilan :** correction de l’autorisation Express et procédure quotidienne `stop` / `start` validées en conditions locales le 20/11/2026, y compris une reprise après veille prolongée le même jour. Aucune nouvelle commande test n’a été créée ; la validation fonctionnelle nº 44 du 18 novembre reste acquise. La cause historique de la discordance Stripe, la fermeture explicite sur les conteneurs réels (testée hors Docker Engine), la réservation du port 5228, les autres scénarios A2/PAY et les conditions d’ouverture publique restent distincts. Le défaut « Updating delivery method... » a été corrigé et validé ultérieurement le même jour (§ 16.21.2). Aucun commit ne suit immédiatement cette mise à jour.

---

### 16.21 Avancement de A2-OPERATIONNEL-01 au 20/11/2026 et clôture locale restant à réaliser

Ce bilan actualise la feuille de route de la phase A, chantier A2 (notamment PAY-01/PAY-02), après les validations du 18 et du 20 novembre. Il conserve les preuves historiques dans leurs périmètres respectifs. **Le laboratoire A2, l'infrastructure réelle locale et la future production restent trois environnements distincts** (§ 15.15).

#### 16.21.1 Avancement des étapes 1 à 6

| Étape | Situation au 16/11/2026 (avant la mise en service de l'étape 5) | Situation au 20/11/2026 |
| --- | --- | --- |
| R6.4 — laboratoire PostgreSQL/Medusa | Validations ciblées acquises | Validations conservées : laboratoire réutilisable, scénarios ciblés, isolation et nettoyage. |
| Paiement invité et compensation | Scénarios isolés validés | Validations conservées ; elles ne clôturent pas l'ensemble des scénarios financiers. |
| Accès sécurisé aux commandes invitées | Jetons, cookies, consultations et révocation validés en laboratoire | Première consultation de la commande nº 44 réussie sur le site local ; autres preuves acquises conservées. |
| Limitations anti-abus | Code porté et canal interne validé avec PostgreSQL jetable | Intégration technique locale validée à l'étape 5. |
| Intégration Express/Medusa | Préparation inactive terminée | Intégration opérationnelle locale ; véritables routes HTTP raccordées dans le périmètre testé. |
| Achat invité Stripe en mode test sur le site local | Non réalisé | Commande nº 44 validée le 18/11/2026. |
| PAY-03 / Resend | À réaliser | Toujours à réaliser. |

**Progression de la mission `A2-OPERATIONNEL-01` :**

| Étape | État au 20/11/2026 | Périmètre |
| --- | --- | --- |
| 1 à 4 — Construction et tests des mécanismes | Terminées | Préparation et validations ciblées ; voir § 15.14.11 et § 16.17. |
| 5 — Mise en service technique locale | Validée le 16/11/2026 | Configuration des services, objets PostgreSQL et protections du canal interne ; voir § 15.14.12 et § 16.18. |
| 6.1 — Terminer les branchements | Terminée | Raccordement du Checkout invité, du retour Stripe et de la consultation sécurisée ; paiement fermé par défaut. |
| 6.2 — Vérifier les changements | Validation ciblée acquise | Le bilan de progression du 17/11 est conservé ; cette validation ne constitue pas une réussite de toutes les suites du projet. |
| 6.3 — Premier achat invité Stripe | Validée le 18/11/2026 | Après autorisation, achat en mode test sur l'infrastructure réelle locale ; commande nº 44 de 95 €, paiement capturé, webhook HTTP 200, stock alloué, confirmation et première consultation affichées, panier vidé (§ 16.19). |
| 6.4 — Verrouillage et bilan | **Approuvée le 20/11/2026 ; à exécuter et à valider** | Fermer les nouvelles entrées de paiement invité, vérifier le refus et préserver la finalisation et l'accès autorisé des commandes existantes. |

Les étapes 1 à 5 et les sous-étapes 6.1 à 6.3 ne sont pas à recommencer sans fait nouveau. La réussite de l'achat normal n'est pas une preuve de toutes les situations d'incident ou de reprise. La fermeture locale prévue en 6.4 n'a pas encore été exécutée au moment de ce bilan.

#### 16.21.2 Corrections ciblées du Checkout validées le 20/11/2026

Après la reprise réussie de l'infrastructure réelle locale (y compris après veille prolongée, § 16.20), deux corrections fonctionnelles ciblées ont été réalisées sans nouveau paiement Stripe :

| Référence | Modification et cause | Validation |
| --- | --- | --- |
| `CHECKOUT-DELIVERY-STATUS-01` | Dans `public/js/checkout.js` (ligne 263 au rapport), le chemin de succès réactivait les commandes du formulaire sans effacer le texte « Updating delivery method... » lorsque le paiement était disponible. Le texte est maintenant effacé après actualisation réussie du panier. Les erreurs, l'avis d'indisponibilité du paiement invité et la protection contre les sélections concurrentes sont conservés. | **5 tests ciblés** réussis avec réponses simulées, puis validation visuelle confirmée par l'utilisateur en mode connecté et invité, lors du changement de livraison. |
| `CHECKOUT-CART-READONLY-01` | Décision utilisateur : « Your Cart » sur la page Checkout devient un récapitulatif non modifiable ; retrait de la croix de suppression et des boutons `+` et `−`, conservation des images, produits, caractéristiques, quantités et prix. Les commandes d'édition et le déplacement vers la Wishlist restent sur la page Panier. Une incohérence de suppression avait été soupçonnée une fois, sans reproduction : aucun diagnostic de ce comportement n'a été entrepris. | **9 tests ciblés** réussis d'après le rapport Codex, couvrant les deux parcours, les commandes d'édition de la page Panier et le message de livraison. Le scénario Playwright F-05 a été adapté mais n'a pas été exécuté. Les captures et la confirmation utilisateur valident visuellement le récapitulatif en lecture seule dans les deux parcours. |

Les deux nombres de tests correspondent aux bilans respectifs et ne sont pas additionnés comme des tests distincts. Aucun nouveau test complet Playwright ni nouvel achat n'a été demandé pour ces corrections. Elles ne modifient pas les décisions financières ou les protections A2. Aucun changement CSS supplémentaire n'est prévu dans ce chantier ; le travail sur la mise en page sera repris dans le chantier responsive, conformément à la décision de l'utilisateur.

#### 16.21.3 Étape 6.4 : verrouillage et bilan

**Objectif approuvé le 20/11/2026 :** clôturer la période d'essai du paiement invité local en empêchant les nouveaux démarrages de paiement invité, sans supprimer les mécanismes de paiement, de finalisation, d'accès ou de sécurité. La fermeture ne doit notamment pas annuler une transaction déjà engagée ni invalider un accès légitime à une commande existante.

##### Pourquoi verrouiller les nouveaux paiements sans interrompre ceux déjà engagés ?

**Métaphore de la caisse du supermarché :** imaginons que nous fermions une caisse aux nouveaux clients. Les transactions déjà engagées doivent néanmoins pouvoir se terminer, et les clients ayant payé doivent conserver l'accès à leur justificatif d'achat. C'est exactement l'objectif du verrouillage.

Il faut distinguer deux situations complémentaires.

**1. Le client interrompt sa navigation après avoir payé.**

Un client invité valide son paiement sur Stripe, puis ferme son navigateur, perd sa connexion ou éteint son ordinateur avant de revenir sur le storefront. Même s'il ne revient jamais sur la boutique après son paiement, sa commande doit pouvoir être correctement finalisée. Le backend ne doit pas dépendre du retour du navigateur : c'est le rôle du webhook Stripe (notification envoyée de serveur à serveur, voir § 16.2 et § 16.9).

```text
Client invité valide son paiement sur Stripe
                  |
          +-------+--------+
          |                |
          v                v
Navigateur du client      Stripe envoie le webhook signé
fermé / PC éteint                  |
          |                        v
          |                 Backend Medusa
          |                        |
          |                 Vérification du paiement
          |                        |
          |                 Création de la commande
          |                 et allocation du stock
          |                        |
          |                        v
          |                 PostgreSQL : enregistrement
          |
          +-- Le retour du navigateur n'est pas nécessaire
              à la finalisation serveur.
```

Ce schéma représente le comportement attendu lorsque le paiement est confirmé et que les services nécessaires fonctionnent. En cas d'incident serveur, les mécanismes de reprise et de compensation A2 restent nécessaires. Un paiement non confirmé ne doit pas provoquer la création d'une commande. Il s'agit ici de l'ordinateur du **client**, pas du PC qui héberge notre infrastructure réelle locale : pendant un essai local, Medusa, PostgreSQL et le relais Stripe CLI doivent rester disponibles pour traiter les événements.

**2. Le commerçant désactive les nouveaux paiements invités.**

Imaginons qu'un client soit déjà sur la page de paiement hébergée par Stripe au moment où l'accès aux nouveaux paiements invités est fermé. Le verrouillage doit empêcher de nouveaux démarrages de paiement, mais ne doit pas interrompre les transactions légitimement engagées avant cette fermeture.

| Situation du client invité | Comportement attendu après verrouillage |
| --- | --- |
| Remplit encore le formulaire Checkout, sans session Stripe déjà engagée | Impossible de démarrer un nouveau paiement invité ; refus côté serveur. |
| Possède une session Stripe légitime déjà engagée et encore valable | Le traitement de cette transaction reste possible, sous réserve des contrôles existants. |
| Vient de payer et le paiement est confirmé par Stripe | La commande doit pouvoir être finalisée côté serveur. |
| A fermé son navigateur ou éteint son PC après avoir payé | Le backend poursuit le traitement sans dépendre d'un retour navigateur. |
| Souhaite consulter une commande précédente | L'accès sécurisé reste possible avec une autorisation valide, dans les limites de durée, de révocation et de sécurité prévues au § 16.15. |

Les paiements des clients connectés doivent rester opérationnels. Le verrouillage des nouveaux paiements invités ne doit pas désactiver la réception des webhooks ni la finalisation des paiements déjà engagés.

**3. Et si le client revient le lendemain ou utilise un autre appareil ?**

C'est également l'objectif de **PAY-03 / Resend** : le client devra recevoir un e-mail transactionnel de confirmation contenant un lien sécurisé pour retrouver sa commande, même s'il a éteint son ordinateur ou changé d'appareil. L'envoi doit reposer sur la confirmation côté serveur, non sur le retour du navigateur. Ce mécanisme d'envoi et de consultation par lien reste à intégrer ; la réussite de la première consultation de la commande nº 44 ne prouve pas encore ce parcours ultérieur par e-mail.

**4. Portée de la validation 6.4.**

Ces situations décrivent les comportements à garantir, et non des résultats d'essais déjà obtenus après verrouillage. Certains mécanismes ont déjà été testés en laboratoire ; il faut examiner les preuves existantes avant de décider s'il manque un contrôle ciblé. La fermeture d'un navigateur client et le verrouillage des nouveaux paiements sont deux situations distinctes. Il n'est pas nécessaire de simuler toutes ces situations de nouveau ni d'effectuer un nouvel achat Stripe sans preuve manquante identifiée.

**À retenir : désactiver les nouveaux paiements n'est pas désactiver le traitement des paiements.**

Le moyen prévu est désormais disponible grâce à `A2-LOCAL-RESTART-CORRECTION-01` (§ 16.20). Depuis la racine du dépôt, avec les services principaux disponibles, dans un terminal PowerShell libre :

```powershell
& .\experiments\pay-isolation\activate-a2-local.ps1 -GuestCheckout Disable
```

Résultat attendu : `GUEST_CHECKOUT=DISABLED`. Cette option doit recréer uniquement Express avec les trois fichiers Compose reconnus, en conservant Medusa, PostgreSQL, les secrets et l'écouteur Stripe. La commande a été testée par simulation, mais son exécution sur les conteneurs principaux reste à valider.

Critères de clôture prévus, sans refaire les validations acquises :

- constater la fermeture effective sur l'infrastructure réelle locale ; vérifier que le Checkout invité ne permet plus de démarrer un nouveau paiement et que le verrouillage serveur est établi par les preuves pertinentes (le bouton désactivé ne suffit pas à prouver un refus serveur) ;
- préserver le parcours Customer, les webhooks de confirmation, la finalisation des paiements déjà engagés et les accès invités autorisés ; examiner d'abord les preuves existantes sur ces points et ne compléter que celles qui sont réellement manquantes ;
- établir le bilan de l'étape 6, avec les validations obtenues, les limites ouvertes et la distinction entre la clôture de cette mission locale et les critères globaux A2.

**Aucun nouvel achat ni rejeu de webhook n'est requis à ce stade.** Si une preuve indispensable reste manquante, définir le contrôle ciblé nécessaire et ses conditions avant de l'exécuter ; toute nouvelle opération risquée ou hors périmètre nécessite un accord distinct. La commande nº 40 reste inchangée. Aucun accès public n'est autorisé par l'étape 6.4.

Ce verrouillage concerne Express et le démarrage des nouveaux paiements invités ; il ne faut pas le confondre avec un arrêt de Medusa, une rotation des secrets, une suppression des tables ou une désactivation du canal interne. Une réouverture locale pour des essais futurs devra être explicitement autorisée (`-GuestCheckout Enable`, § 16.20.2).

#### 16.21.4 État des fonctionnalités PAY et limites de la clôture

| Fonctionnalité | Situation au 20/11/2026 |
| --- | --- |
| Achat Stripe Customer — commande nº 42 | Validation du parcours normal conservée. |
| Séparation des Payment Collections après compensation | Validation ciblée conservée ; correction prospective, aucune réparation de la commande nº 40. |
| PAY-01 — Paiement confirmé sans commande | Validations financières ciblées acquises ; clôture globale à confirmer. |
| PAY-02 — Remboursements et reprises | Validations ciblées acquises ; suivi commerçant et autres critères restants à confirmer. |
| PAY-04 — Protection des chemins de finalisation | Traitement protégé et webhook opérationnels ; clôture complète à confirmer. |
| PAY-05 — Concurrence avec remboursements Medusa Admin | Preuve complète encore ouverte. |
| Contrôles de stock invités | Scénarios isolés validés ; allocation confirmée pour la commande nº 44. |
| Accès sécurisé aux commandes invitées | Première consultation réussie pour la commande nº 44 ; validations isolées conservées, notamment sur les sessions et la révocation. |
| PAY-03 — Confirmation transactionnelle / Resend | E-mails transactionnels et liens de consultation à intégrer. |

**L'étape 6.4 est la dernière sous-étape prévue de l'étape 6 et de la mission locale `A2-OPERATIONNEL-01`.** Sa validation permettra de clôturer cette mission dans son périmètre, mais ne démontrera pas automatiquement tous les critères du chantier A2. Il reste à examiner les critères ouverts PAY-01, PAY-02, PAY-04 et PAY-05 en s'appuyant sur les preuves déjà obtenues, sans imposer une nouvelle campagne complète. La feuille de route globale doit déterminer leur enchaînement exact et celui de PAY-03 ; le présent bilan ne crée aucun nouveau préalable ni ordre de réalisation non approuvé.

L'ouverture publique du paiement invité constitue une décision séparée. PAY-03 / Resend, les conditions de sécurité des proxys et des réseaux partagés, les informations RGPD-01 et les autres validations requises avant ouverture restent à traiter conformément aux décisions existantes. La restauration complète de la sauvegarde n'a pas été validée ; la réservation du port 5228 reste contournée et la cause historique de la discordance Stripe inconnue. Ces limites ne sont pas effacées par la clôture locale et ne sont pas érigées en nouveaux préalables à 6.4 sans justification.

**Point de reprise :** phase A → A2 → `A2-OPERATIONNEL-01` → **6.4 — Verrouillage et bilan**. Le Pont reste en pause ; la fermeture et les vérifications locales peuvent commencer sans nouvel appel Codex.

---

## 17. Sources techniques principales
- Medusa — General Application Deployment Guide : https://docs.medusajs.com/learn/deployment/general
- Medusa — Worker Mode : https://docs.medusajs.com/learn/production/worker-mode
- Render pricing : https://render.com/pricing
- Cloudflare R2 pricing : https://developers.cloudflare.com/r2/pricing/
- Cloudflare R2 — compatibilité S3 : https://developers.cloudflare.com/r2/api/s3/api/
- Cloudflare R2 — domaine personnalisé et cache : https://developers.cloudflare.com/r2/buckets/public-buckets/
- Cloudflare R2 — localisation des données : https://developers.cloudflare.com/r2/reference/data-location/
- Scaleway Object Storage pricing : https://www.scaleway.com/en/pricing/storage/
- Scaleway Object Storage — concepts et régions : https://www.scaleway.com/en/docs/object-storage/concepts/
- Brevo plans : https://help.brevo.com/hc/fr/articles/208589409-%C3%80-propos-des-offres-d-abonnement-de-Brevo
- OVHcloud Zimbra : https://www.ovhcloud.com/fr/emails/
- OVHcloud `.fr` : https://www.ovhcloud.com/fr/domains/tld/fr/
- WordPress.com Commerce : https://wordpress.com/fr/pricing/
- Klaro : https://klaro.org/docs/
- Stripe — Checkout fulfillment : https://docs.stripe.com/checkout/fulfillment
- Stripe — Webhooks : https://docs.stripe.com/webhooks
- Stripe — Stripe CLI : https://docs.stripe.com/stripe-cli
