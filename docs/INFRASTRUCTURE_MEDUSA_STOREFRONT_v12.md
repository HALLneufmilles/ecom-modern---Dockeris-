# INFRASTRUCTURE MEDUSA + STOREFRONT — v12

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
16. [Paiement Stripe, webhook et création d’Order Medusa](#16-paiement-stripe-webhook-et-création-dorder-medusa)
    - [16.14 Statut du paiement invité dans la phase A](#1614-statut-du-paiement-invité-dans-la-phase-a)
    - [16.15 Accès aux Orders invitées : jetons et sessions internes](#1615-accès-aux-orders-invitées--jetons-et-sessions-internes)
    - [16.16 État du parcours Stripe Checkout A2 au 15/11/2026](#1616-état-du-parcours-stripe-checkout-a2-au-15112026)
    - [16.17 Préparation du paiement invité au 16/11/2026 : raccordements, sécurité et limites](#1617-préparation-du-paiement-invité-au-16112026--raccordements-sécurité-et-limites)
    - [16.18 Mise en service technique locale A2 au 16/11/2026 : configuration, protections et limites](#1618-mise-en-service-technique-locale-a2-au-16112026--configuration-protections-et-limites)
17. [Sources techniques principales](#17-sources-techniques-principales)

---

## Suivi des modifications

| Version | Date de publication | Modification | Chapitre / paragraphe concerné |
|---|---|---|---|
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
> **Version documentaire : v12 — publication du 16/11/2026.**
> **Dernière mise à jour des tarifs et choix de stockage médias : septembre 2026.**
> Les tarifs externes doivent être revérifiés avant tout devis client.
>
> **Schémas :** les images utilisées dans ce document sont stockées dans `./images/architecture/`.

---

## 1. Rôle des composants

![Vue d’ensemble de Medusa et objectif du projet](./images/architecture/01-medusa-overview.png)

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
| **Admin Medusa** | Interface de gestion utilisée par le commerçant pour administrer les produits, commandes, clients, stocks, promotions et retours. |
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

La **première version opérationnelle reste mono-marchand**, mais le socle ne doit pas être conçu comme si cette contrainte était définitive.

L’objectif futur est de pouvoir proposer une option limitée à **2 ou 3 vendeurs identifiés et contrôlés**, avant toute éventuelle logique de marketplace ouverte.

À anticiper dans les décisions de conception :

- possibilité de représenter un `Vendor` sans réutiliser l’ancien rôle `seller` artisanal ;
- capacité future à relier produits, stocks et lignes de commande à un vendeur ;
- permissions d’administration limitées par vendeur si cette option est développée ;
- possibilité de faire évoluer la livraison et l’attribution des commandes par vendeur ;
- possibilité future d’un mécanisme de reversement ou de paiement multi-parties.

À **ne pas construire maintenant sans besoin explicite** :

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

Pour la migration actuelle :

- l’ancien système public « devenir vendeur » n’est pas conservé tel quel ;
- Medusa Admin reste l’outil d’administration de référence du mode mono-marchand ;
- la création, modification, suppression, publication et classification des produits doivent passer par les capacités Medusa ;
- les choix de modèle produit et de taxonomie ne doivent pas rendre impossible l’ajout futur d’un lien vers un vendeur.

---

## 15. Architecture locale Docker / Docker Compose

Cette section conserve les explications détaillées qui ne doivent pas encombrer le README mais restent utiles pour comprendre le fonctionnement du projet.

![Architecture locale du projet](./images/architecture/02-local-architecture.png)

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

![Du Dockerfile au conteneur](./images/architecture/03-docker-build-flow.png)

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

![Pourquoi une image Linux évite le transfert de milliers de fichiers Windows](./images/architecture/15-14-8-image-linux-reutilisable.png)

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

La configuration des tables, des secrets, des ports et des routes est détaillée au **§ 16.18**. **L'étape 6 nécessite un nouvel accord**, notamment parce que le futur achat invité Stripe en mode test créera de nouvelles données de commande.

---

## 16. Paiement Stripe, webhook et création d’Order Medusa

![Flux Stripe Checkout, webhook et Order Medusa](./images/architecture/04-stripe-payment-flow.png)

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

La suite Playwright actuelle définit **35 scénarios**.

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

Le parcours Customer existant continue d'utiliser Stripe Checkout hébergé. **Le paiement des invités, lui, reste volontairement bloqué** dans le storefront et côté Express (refus serveur). Un invité peut préparer son Checkout, fournir son e-mail et son adresse et sélectionner une livraison, mais **ne peut pas encore finaliser un achat**.

**Analogie : une caisse de magasin dont le tapis et le calcul du total fonctionnent, mais dont le terminal de paiement est encore verrouillé.** Cela permet de valider le parcours et sa sécurité sans présenter un achat invité comme opérationnel.

La preuve HMAC d'un panier invité fonctionne comme un **ticket de consigne signé** : elle est vérifiée côté serveur pour les opérations autorisées. Un `cartId` seul ou la saisie de l'e-mail d'un Customer existant ne permettent pas de s'approprier un panier Customer. L'arrivée d'un Customer authentifié ne fusionne pas silencieusement les deux paniers.

Avant d'autoriser le paiement invité, il reste notamment à **achever la validation globale** des cas **PAY-01 / PAY-02** (paiement confirmé chez Stripe mais Order absente, puis éventuelle compensation/remboursement défaillante), à vérifier les contrôles de stock dans le parcours invité opérationnel et à assurer la confirmation transactionnelle prévue. Les validations isolées obtenues le 16/11/2026 sont décrites au § 16.17, **sans autoriser d’achat invité**. Le retour du navigateur depuis Stripe n'est **jamais** une preuve suffisante pour créer une Order : seul le traitement serveur du résultat confirmé fait foi.

### 16.15 Accès aux Orders invitées : jetons et sessions internes

Une Order Customer reste accessible uniquement dans le contexte d'identité autorisé de son propriétaire. La route Store native `GET /store/orders/:id` ne doit pas devenir une porte d'entrée publique pour les invités : une connaissance de l'identifiant d'Order n'est pas une autorisation.

La fondation interne ajoutée comprend :

1. un **jeton d'accès principal** aléatoire, conservé sous forme d'empreinte SHA-256 dans `guest_order_access`, valable **90 jours** selon la politique retenue ;
2. un **échange interne**, après vérification du jeton et de l'Order invitée finalisée, contre un jeton de session temporaire ;
3. une **session fixe de 24 heures**, elle-même stockée uniquement sous forme d'empreinte SHA-256 dans `guest_order_session` ;
4. une **invalidation des sessions** lorsque le jeton parent est renouvelé ou révoqué, avec verrouillage transactionnel PostgreSQL pour éviter les incohérences lors d'accès concurrents.

**Analogie :** le jeton principal est une **clé personnelle durable** remise au client ; la session est le **badge visiteur de 24 heures** délivré après présentation de la clé. Révoquer la clé doit également rendre les anciens badges inutilisables.

**État lors de l’introduction de cette fondation :** le module et le médiateur étaient strictement internes ; aucun échange HTTP public, cookie invité, page de consultation ou envoi de lien par Resend n’était ouvert. Les protections Customer étaient conservées et les tests du jalon avaient abouti à **14/14 tests unitaires** et **7/7 tests d’intégration PostgreSQL**, avec nettoyage confirmé des bases temporaires. **Depuis, les raccordements HTTP ont été préparés, mais le paiement invité reste désactivé** (voir § 16.17).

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

**État :** ces paramètres ont été décidés pour un **candidat de laboratoire**. Des tests des frontières HTTP sur serveurs éphémères ont depuis réussi (§ 16.17), mais le parcours complet et le comportement derrière les proxys de l’environnement final restent à valider avant l’activation publique. La décision ne modifie ni les droits Customer ni le blocage actuel du paiement invité.

### 16.16 État du parcours Stripe Checkout A2 au 15/11/2026

**Validation du parcours client connecté :**

| Commande test | Constat | État retenu |
| --- | --- | --- |
| nº 40 — 99 € | Commande créée, mais statut `Refunded` erroné après réutilisation d'une ancienne collection ayant porté un paiement de 188 € compensé. | Historique conservé en l'état par décision utilisateur ; ne pas déplacer un paiement sans traiter ses reçus et références Stripe. |
| nº 41 — 119 € | Un paiement de 119 € capturé, total dû à 0 €, statut natif `Captured`. Le navigateur est revenu sur Login à cause de l'alternance `localhost` / `127.0.0.1`. | Paiement et Order acquis ; défaut de retour diagnostiqué puis correction ciblée appliquée. |
| nº 42 — 99 € | Un nouvel achat test a abouti : retour correct sur le storefront, commande présente dans Medusa Admin avec statut `Captured`. | **Parcours client connecté validé en conditions locales pour ce scénario.** |

La correction préventive de la réutilisation des collections a été validée dans le laboratoire jetable, puis activée sur Medusa local ; ces succès ne sont pas une preuve que tous les cas de reprise, de compensation et d'idempotence sont clôturés. **PAY-01, PAY-02 et A2 restent ouverts.** Le paiement invité reste bloqué, conformément au § 16.14.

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

**Mise à jour ultérieure du 16/11/2026 :** les mentions « prévue, mais non appliquée » et « non autorisée ni réalisée » ci-dessus décrivent la situation **à la clôture des étapes 1 à 4**. La mise en service technique locale de l'étape 5 a ensuite été autorisée et effectuée. Consulter le **§ 16.18** pour l'état désormais validé ; la caisse invitée reste toutefois verrouillée.

### 16.18 Mise en service technique locale A2 au 16/11/2026 : configuration, protections et limites

Cette section décrit l'**état local effectivement constaté après l'étape 5**. La mise en service concerne **le canal technique interne et ses protections**, et **non l'activation du bouton de paiement invité ou la réalisation d'un achat invité**.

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

En bref : **le canal invité interne est opérationnel et contrôlé dans le laboratoire local réel ; les achats invités restent interdits.**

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
