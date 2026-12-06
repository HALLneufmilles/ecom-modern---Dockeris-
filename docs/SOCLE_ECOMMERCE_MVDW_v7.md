# Socle e-commerce MVDW v7

**Publication : 06/12/2026**

## Table des matières

- [Suivi des modifications](#suivi-des-modifications)
- [Objectif](#objectif)
- [Historique des arbitrages architecturaux](#historique-des-arbitrages-architecturaux)
- [Schémas de référence](#schémas-de-référence)
- [Registre détaillé des décisions et des évolutions futures](#registre-détaillé-des-décisions-et-des-évolutions-futures)
  - [Identité, autorisations et sessions du personnel](#4-identité-autorisations-et-sessions-du-personnel)
- [Multi-vendeur](#multi-vendeur)
- [Core obligatoire — première définition](#core-obligatoire--première-définition)
- [Catalogue / Variantes / Inventaire / Stock](#catalogue--variantes--inventaire--stock)
- [Remises commerciales et commissions contractuelles](#remises-commerciales-et-commissions-contractuelles)
- [Cart / Payment / Order / Fulfillment](#cart--payment--order--fulfillment)
- [Customer / Auth / Administration](#customer--auth--administration)
- [Modules / options activables](#modules--options-activables)
- [Providers remplaçables](#providers-remplaçables)
- [Configuration des fonctions optionnelles](#configuration-des-fonctions-optionnelles)
- [Signification de OFF](#signification-de-off)
- [Séparation Features / Providers](#séparation-features--providers)
- [Classification actuelle](#classification-actuelle)
- [Wishlist](#wishlist)
- [Médias](#médias)
- [Multi-vendeur comme capacité optionnelle future](#multi-vendeur-comme-capacité-optionnelle-future)
- [Principe d'architecture](#principe-darchitecture)
- [État de la conception](#état-de-la-conception)

## Suivi des modifications

| Version | Date de publication | Modification                                                                                                                                                                                                                                                                                 | Chapitre / paragraphe concerné                                                                   |
| ------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| v7 | 06/12/2026 | Module Link Produit–Entreprise qualifié, rattachement des 30 produits F-14 et lectures Seller validés localement. | Registre § 3, « Accès et profil commercial » et « Catalogue / Variantes / Inventaire / Stock » |
| v6 | 06/12/2026 | B-01 réalisée et validée localement. Entreprise, compte nominatif, accès, profil et protections effectivement livrés. | Registre § 4 et 5 ; Customer / Auth / Administration |
| v5 | 04/12/2026 | Consolidation des travaux en attente et arbitrage -14 : profils, entreprise, interfaces, provisionnement et gouvernance des commissions. | Registre § 4 et 6 ; schémas ; remises et commissions ; Customer / Auth / Administration |
| v5 | 04/12/2026 | 03/12/2026 — Limitation de la largeur d’affichage des illustrations à deux tiers de la zone de lecture, proportions conservées. | Toutes les illustrations |
| v5 | 04/12/2026 | 03/12/2026 — Registre détaillé des arbitrages -08 à -13, authentification, formulaire, SKU, finances et perspectives ; propositions historiques conservées et statut actualisé. | Registre ; Multi-vendeur ; Catalogue ; Auth ; sommaire |
| v5 | 04/12/2026 | 03/12/2026 — Consolidation finale des arbitrages : architecture **B** retenue comme référence V2, **B+** conservée comme variante d’exploitation future, **A** laissée ouverte à titre conditionnel ; mécanisme Seller par identifiant dédié, formulaire Seller privilégié plutôt que Medusa Admin, distinction remise/commission, stratégie SKU à recherche centralisée et documentation illustrée. | Objectif ; Historique des arbitrages architecturaux ; Schémas de référence ; Multi-vendeur ; Catalogue ; Customer / Auth / Administration ; État de la conception |
| v5 | 04/12/2026 | 01/12/2026 — Architecture multiboutique séparée, Seller MVDW natif, identifiant dédié validé ; anciennes hypothèses marketplace conservées pour mémoire, modèle simplifié proposé et frontières V1/V2 précisées. | Multi-vendeur ; Catalogue ; Cart / Payment / Order / Fulfillment ; Customer / Auth / Administration ; Médias ; Multi-vendeur comme capacité optionnelle future ; Principe d’architecture ; État de la conception |
| v4      | 30/10/2026          | Consolidation du jalon Phase A : disponibilité et validation finale du stock ; Checkout invité protégé, paiement invité encore désactivé ; accès aux Orders invitées par jeton et session internes, sans exposition publique. | `Catalogue / Variantes / Inventaire / Stock` — `Contrôles de disponibilité Phase A` ; `Cart / Payment / Order / Fulfillment` — `Checkout invité` et `Accès sécurisé aux Orders invitées` |
| v3      | 12/10/2026          | Consolidation du cycle d’authentification Customer : connexion persistante 7 jours, restauration de session côté serveur, distinction entre cookie HttpOnly, jeton Customer Medusa et cache UI, règles de login/logout et gestion des expirations.                                           | `Customer / Auth / Administration` — `Authentification Customer : login, restauration et logout` |
| v3      | 12/10/2026          | Sécurisation du cycle de vie des paniers invité et Customer : preuve d’accès serveur, partage multi-onglets, absence de fusion automatique au login, rattachement contrôlé au signup et gestion de `cart_unavailable`.                                                                       | `Cart / Payment / Order / Fulfillment` — `Panier invité et panier Customer`                      |
| v3      | 12/10/2026          | Refonte fonctionnelle F-17 Wishlist : doublons autorisés, `variant_id` optionnel, sélection partielle persistée dans `selected_options`, actions ciblées par `wishlist_item.id`, restauration du contexte et règles d’image/Cart.                                                            | `Wishlist`                                                                                       |
| v2      | 07/10/2026          | Décision fonctionnelle F-17 initiale : la wishlist est au niveau du Product Medusa, sans référence métier à une ProductVariant ; ajout autorisé indépendamment de la sélection ou de la disponibilité d'une variante. Cette décision est remplacée par les règles F-17 consolidées de la v3. | `Wishlist`                                                                                       |

## Objectif

Construire une architecture e-commerce réutilisable pour les futurs projets MVDW.

La boutique actuelle sert de projet pilote permettant de construire et valider progressivement ce socle.

Le socle doit distinguer :

- le Core obligatoire ;
- les modules/options activables ;
- les providers remplaçables ;
- les éléments nécessaires pour permettre une évolution future vers plusieurs vendeurs.

## Historique des arbitrages architecturaux

Les concertations récentes ont clarifié **ce qui est déjà décidé**, **ce qui reste volontairement ouvert** et **pourquoi**.

### Décision directrice actuelle

- **La référence documentaire pour la V2 est l’architecture B** : le même code source MVDW est réutilisé, mais chaque boutique est déployée séparément avec son propre storefront Express, sa propre instance Medusa et sa propre base PostgreSQL.
- **Le but initial était de préparer la V1 sans la rendre prisonnière d’un mauvais choix d’infrastructure ; depuis -09/-12, B seule est préparée activement**. Nous ne connaissons pas encore la taille des futurs magasins, leurs budgets ni la différence de coût réelle entre les architectures candidates.
- **B+** (même logique que B, mais avec un Express mutualisé) reste une **variante future à étudier** si elle apporte un intérêt d’exploitation concret.
- **A** (instance Express commune, instance Medusa commune et base commune) n’est **pas la cible retenue**, mais sa possibilité n’est pas supprimée de l’historique. Elle ne doit pas orienter à elle seule tout le code de V1.

### Ce que nous voulons absolument préserver en V1

1. **Le droit de choisir plus tard** entre plusieurs formes de déploiement sans reconstruire tout le projet.
2. **Une séparation nette entre l’entreprise vendeuse et la personne connectée**.
3. **Des boutiques indépendantes du point de vue métier** : Customers, paniers, commandes, paiements et catalogue ne doivent pas être mélangés entre deux magasins.
4. **Un fonctionnement simple pour l’Administrateur magasin** : formulaire Seller MVDW natif, pas d’accès direct obligatoire à Medusa Admin dans le navigateur.

### Conséquences pratiques déjà retenues

- L’**Administrateur magasin** travaille depuis **les formulaires et pages Seller MVDW** ; Medusa reste le moteur de données côté serveur, pas l’interface imposée au commerçant.
- Le **compte Administrateur magasin** utilise un **identifiant dédié** et un mot de passe ; il ne doit pas être confondu avec un Customer ni avec un compte Medusa Admin.
- Les **remises commerciales** d’un produit (ex. `22% off`) ne doivent pas être confondues avec les **commissions contractuelles** éventuelles de MVDW.
- Les **décisions financières V2** doivent être prises avant Stripe Connect, mais elles ne bloquent pas la préparation des boutiques indépendantes.

## Schémas de référence

Les schémas ci-dessous servent de repères documentaires. Ils n’autorisent pas à eux seuls un changement d’architecture ; ils expliquent simplement les modèles discutés et la cible retenue.

### Architecture A — piste historique conservée pour mémoire

<img src="./images/architecture/architecture-a-monobase.png" alt="Architecture A — base commune" style="max-width: 66.67%; height: auto;">

- Une seule instance Express commune.
- Une seule instance Medusa commune.
- Une seule base PostgreSQL commune.
- Les deux magasins partagent l’application ; la séparation doit être assurée dans les accès et les traitements.

### Architecture B — référence actuelle pour la V2

<img src="./images/architecture/architecture-b-multiboutique.png" alt="Architecture B — boutiques indépendantes" style="max-width: 66.67%; height: auto;">

- Même code source MVDW.
- Un déploiement par boutique : **Express 1 + Medusa 1 + Base 1**, puis **Express 2 + Medusa 2 + Base 2**.
- Les deux bases peuvent être hébergées par **un même serveur PostgreSQL managé** si l’offre permet des bases et rôles distincts.

### Illustration de la page commune et des boutiques indépendantes

<img src="./images/architecture/page-commune-v2-boutiques-independantes.png" alt="V2 — page commune et boutiques indépendantes" style="max-width: 66.67%; height: auto;">

### Mutualisation possible du serveur PostgreSQL en architecture B

<img src="./images/architecture/postgresql-mutualise-deux-bases.png" alt="Un serveur PostgreSQL managé peut héberger deux bases distinctes" style="max-width: 66.67%; height: auto;">

### Identité de l’entreprise et ressources Seller

<img src="./images/admin/entreprise-gestionnaire-ressources.png" alt="Entreprise vendeuse, compte gestionnaire et ressources Seller" style="max-width: 66.67%; height: auto;">

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*

L’entreprise représente durablement le commerce et ses informations commerciales. Une personne se connecte avec son compte nominatif ; son rôle détermine les opérations autorisées dans la boutique. Ainsi, remplacer la personne révoque son accès, tandis que le catalogue, les stocks, les médias et l’historique des commandes restent rattachés au même commerce. Les autorisations sont contrôlées côté serveur.

## Registre détaillé des décisions et des évolutions futures

**État au 06/12/2026 : B-01 et B-02 réalisées et validées sur le site local.** Les décisions du 04/12 restent la référence de conception pour les actions suivantes. Les décisions du présent registre priment sur les propositions historiques incompatibles. `historique-conception/` est le dossier prévu pour les rapports originaux ; les références #175–179 restent dans GitHub. Les prompts -10 et -11 ont été remplacés par -12, pas de rapport d’exécution présumé.

### 1. Pourquoi B, et quand réexaminer les alternatives

| Architecture (2 boutiques) | Express | Medusa | Serveurs PostgreSQL | Bases | Statut |
|---|---:|---:|---:|---:|---|
| A | 1 | 1 | 1 | 1 | Conditionnelle, pas de préparation active |
| A+ | 1 | 1 | 1 | 2 | Différée, compatibilité v2 non démontrée |
| B+ | 1 | 2 | 1 ou 2 | 2 | Variante future, pas de préparation spécifique |
| B | 2 | 2 | 1 ou 2 | 2 | Référence retenue |

B limite la reprise des protections Customer, des paniers, des SKU et des commandes déjà acquises. Une boutique est un déploiement indépendant, pas un fork. Les coûts illustratifs de B+ n’économisent que 7 $/mois pour deux boutiques (14 $ pour trois) à puissance constante ; une montée en puissance de l’Express commun peut annuler ce gain. A exige une isolation applicative complète, notamment deux comptes indépendants utilisant le même e-mail : les index Customer `(email, has_account)` et ProviderIdentity `(entity_id, provider)` rendent cette séparation non triviale. A ne sera réexaminée qu’en présence d’un besoin et d’un avantage concret, avec preuve préalable de l’isolation des identités, paniers, accès et données. A+ a un précédent MIT sous Medusa v1, [medusa-extender](https://github.com/adrien2p/medusa-extender) ; [service tenant 1.8.8](https://app.unpkg.com/medusa-extender%401.8.8/files/dist/modules/multi-tenancy/tenant.service.js), [discussion 11671](https://github.com/medusajs/medusa/discussions/11671), [discussion 14247](https://github.com/medusajs/medusa/discussions/14247). Les recherches -09 et -12 n’ont trouvé aucun successeur maintenu démontrant le routage complet sous 2.19.0. Un module doté d’une connexion dédiée ne prouve pas le routage de tous les modules, workflows, migrations, jobs, webhooks et transactions simultanées. Ne pas modifier globalement DATABASE_URL à chaque requête. Réexaminer lors d’une évolution pertinente de Medusa, et qualifier une solution concrète sur ressources isolées après autorisation ; pas de portage complet spéculatif.

<img src="./images/conception/a-plus.png" alt="Architecture A+ : obstacle de routage" style="max-width: 66.67%; height: auto;">

<img src="./images/conception/b-plus.png" alt="Architecture B+ : Express commun" style="max-width: 66.67%; height: auto;">

### 2. Code commun, personnalisation et disponibilité

Un correctif commun = une modification, un commit et un push ; plusieurs services peuvent déployer ce même SHA (identifiant du commit). Déploiement progressif : boutique pilote puis autres boutiques après validation ; aucune migration SQL pour un simple correctif JavaScript sauf changement de schéma effectif. Les configurations, secrets, données et ressources propres aux boutiques ne sont pas écrasés par le code commun. Nom, logo, favicon, images, textes, couleurs, polices et options peuvent être séparés progressivement du code ; CSS local ou extension ciblée si besoin réel. Pas de système universel de thèmes, de refonte React ni de modification visuelle anticipée. Une personnalisation fonctionnelle profonde peut nécessiter un développement commun ou une extension spécifique, à arbitrer. Une page publique commune, dès le second commerçant, présente les boutiques et quelques produits ; accès direct aux magasins même si cette page est indisponible, tant que leurs services fonctionnent. Une panne du serveur PostgreSQL mutualisé peut néanmoins toucher plusieurs boutiques.

<img src="./images/conception/personnalisation.png" alt="Socle et personnalisation" style="max-width: 66.67%; height: auto;">

<img src="./images/conception/deploiement.png" alt="Déploiement progressif" style="max-width: 66.67%; height: auto;">

<img src="./images/conception/page-independante.png" alt="Indépendance de la page commune" style="max-width: 66.67%; height: auto;">

### 3. Propriété du catalogue et références

Sol (-06) proposait l’appartenance par base sans liens redondants ; Astra -08 proposait une préparation commune A/B, -09 simplifiait en privilégiant B, -12 a évalué le surcoût faible à modéré du lien parent et recommande de le conserver. L’utilisateur valide ce dernier choix.

**Solution réalisée en B-02, validée localement le 06/12/2026.** Le Module Link Medusa est un mécanisme permettant de relier des données de deux modules sans déplacer les produits dans le module de l’entreprise. Il a été qualifié puis appliqué aux 30 fiches principales F-14 existantes.

Une entreprise peut posséder plusieurs produits ; chaque produit peut avoir au plus un propriétaire actif. Un index d’unicité dans PostgreSQL empêche qu’un deuxième propriétaire actif soit enregistré pour le même produit. Le lien porte sur la fiche principale, pas sur chaque variante : les relations natives Medusa continuent de gérer variantes, inventaire, prix et médias.

**Exemple :** un pantalon est rattaché à l’entreprise ; ses tailles S, M, L et XL restent rattachées au pantalon. Si le gestionnaire quitte l’entreprise, son compte peut être révoqué sans réattribuer ni recréer le pantalon ou ses variantes.

Le rattachement des futurs produits, y compris des brouillons, reste à traiter dans les étapes de création correspondantes. Il reste à qualifier le hook `productsCreated` (point d’extension déclenché lors de la création de produits, piste à vérifier) et les voies Seller, CSV et Admin pour éviter les produits sans propriétaire. Pas de duplication systématique sur chaque variante, stock ou fichier ; le lien ne remplace ni les permissions ni l’isolation de la base. L’entreprise, pas le gestionnaire, possède le catalogue et les tags inutilisés ; les médias pending appartiennent à son périmètre dès l’import. F-19 ne couvre pas encore la suppression d’un Product entier : B-06 doit préserver les références historiques et les fichiers encore utilisés. Le stock d’une entreprise ne doit jamais être partagé accidentellement avec une autre. Suivre la relation native variante → InventoryItem (article suivi) → InventoryLevel (quantité et réservations à un emplacement autorisé). Un article partagé entre variantes de la même entreprise peut être légitime ; une relation ambiguë est refusée, et une attribution explicite supplémentaire n’est nécessaire que si le périmètre ne peut être déterminé de façon fiable.

<img src="./images/conception/propriete.png" alt="Lien parent et inventaire" style="max-width: 66.67%; height: auto;">

**Contrat de recherche V1 validé :** formulaire et CSV utilisent une résolution commune côté serveur ; contexte d’entreprise issu du compte, SKU texte (zéros conservés), résultat unique variant_id et product_id ; recherche d’inventaire seulement si modification de stock. SKU inconnu en mise à jour = erreur, pas création implicite. Ne pas imposer de recherche avancée ; la liste déroulante B-05/B-06 demeure. Un SKU commercial est actuellement le SKU Medusa ; conserver les références F-14, ne pas introduire immédiatement de nouveaux champs. Si A devient nécessaire : conserver la référence commerciale et fournisseur, créer une correspondance entreprise + référence → SKU interne unique (préfixe stable possible), adapter recherche, création et modification, migrer les références avec correspondances avant/après, préserver IDs, inventaire et réservations, CSV, GTIN/EAN originaux, interfaces ERP, handles et URLs existantes ; traiter collisions et références ambiguës. Les commandes historiques ne dépendent jamais du SKU courant. Les modalités précises de migration et le choix du préfixe ne sont pas encore validés. En B/B+, les bases séparées autorisent le même SKU chez deux commerçants.

<img src="./images/conception/sku.png" alt="Recherche commune" style="max-width: 66.67%; height: auto;">

<img src="./images/conception/sku-evolution.png" alt="Stratégie future SKU" style="max-width: 66.67%; height: auto;">

### 4. Identité, autorisations et sessions du personnel

| Profil | Responsabilité et interface |
|---|---|
| **Administrateur technique** | Représente MVDW. Prépare les boutiques, configure l’infrastructure et les accès, assure maintenance, déploiements, supervision et assistance technique. Utilise Medusa Admin et paramètre les commissions convenues au contrat. Ses accès techniques ne lui donnent aucun mandat commercial automatique. |
| **Administrateur magasin** | L’entrepreneur ou son représentant autorisé administre tout le catalogue de sa boutique via `/seller` : produits, variantes, SKU, prix, remises, stocks, images, tags et CSV. Il gère et suit les commandes et peut assurer lui-même le Service Client avec ce compte. Les droits sensibles de modification de commande, d’annulation et de remboursement seront précisés en phase C. Son activité commerciale ne requiert aucun accès à Medusa Admin. |
| **Service Client** | En phase C, le vendeur ou salarié chargé d’assister les clients, notamment par téléphone, recherche et consulte uniquement les commandes de sa boutique et les informations nécessaires au suivi des paiements, livraisons et anomalies. Il transmet les demandes d’intervention à l’Administrateur magasin. Aucun droit de modifier catalogue, prix, remises, stocks, commandes ou paramètres financiers, d’annuler ou de rembourser, ni d’accéder à Medusa Admin. |

`Seller` est le nom technique historique de l’espace Administrateur magasin (`/seller`, `seller.html`, `tagsSeller`). Le futur espace Service Client est distinct. Les lectures de commandes pourront être communes côté serveur avec des autorisations propres à chaque rôle. Les noms `/service-client` et `service-client.html` sont envisagés en phase C.

Un seul compte Administrateur magasin actif est livré en B-01. Le modèle permet plusieurs comptes personnels ultérieurs dans le plafond contractuel ; aucun compte révoqué n’est recyclé. Les droits sont définis par rôle côté serveur, sans moteur générique ni plugin. **Historique :** les rapports -12 et -13 envisageaient que le Service Client consigne ou traite certaines anomalies et demandes de retour. L’arbitrage du 04/12 conserve ces propositions pour mémoire et limite ce profil à la consultation et à la transmission.

<img src="./images/conception/roles.png" alt="Profils du personnel" style="max-width: 66.67%; height: auto;">

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*

**Solution B-01 conçue le 03/12 et validée localement le 06/12 :** Medusa Auth 2.19.0 et provider personnel `staff-password` (nom proposé), acteur `staff` et association AuthIdentity → compte personnel (`staff_id` envisagé). Un acteur distinct seul ne sépare pas les secrets : ProviderIdentity est unique par `(entity_id, provider)`. Un simple alias de `emailpass` n’est pas une garantie. Préférer l’interface publique `AbstractAuthModuleProvider` et une bibliothèque éprouvée de dérivation de mots de passe si le coût reste raisonnable ; l’adaptateur interne `dist/services` est une possibilité à qualifier et plus fragile à la mise à jour. Pas de faux e-mail ni cryptographie maison. Routes génériques register, callback, récupération, update et token ne doivent offrir aucun accès parallèle au provider personnel, y compris pour un acteur arbitraire. Customer et Admin conservent leurs mécanismes. Le login normalisé (convention simple proposée à préciser localement) a une seule source d’autorité ; le profil commercial ne contient pas de mot de passe.

<img src="./images/conception/auth-seller.png" alt="Flux de connexion" style="max-width: 66.67%; height: auto;">

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*

MVDW et l’entrepreneur fixent au contrat le plafond de comptes autorisés. L’Administrateur technique prépare la boutique, enregistre l’entreprise et précrée le compte nominatif Administrateur magasin. Il remet à l’entrepreneur son identifiant et un code temporaire à usage unique. L’entrepreneur active son compte et choisit lui-même son mot de passe, inconnu de l’Administrateur technique. Précréation sans inscription libre ; le plafond est contrôlé côté serveur, y compris en concurrence. Un outil graphique complet n’est pas requis en B-01. Code initial aléatoire à usage unique **30 minutes**, remis à la personne identifiée par canal convenu, hors URL ; elle définit son mot de passe, activation seulement après rattachement complet. En cas d’échec, compte fermé ou récupérable par réémission ; consommation atomique validée en laboratoire. Changement volontaire : secret actuel + nouveau secret, invalider toutes les sessions, reconnecter. Récupération assistée par l’Administrateur technique après vérification d’identité, nouveau code ; aucune demande anonyme ne suspend un compte ni ne révèle son existence. Suspension/révocation invalide codes et sessions ; réactivation explicite ne restaure jamais une ancienne session ; successeur = nouveau compte. Traces utiles = entreprise et personne, aucun secret dans les logs.

<img src="./images/conception/premier-acces.png" alt="Activation et récupération" style="max-width: 66.67%; height: auto;">

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*

Session opaque : secret aléatoire dans cookie dédié (nom proposé `mvdw_staff_session`), empreinte en PostgreSQL avec compte et échéances. Inactivité **60 minutes**, maximum absolu **12 heures** ; pas de « rester connecté » ; activité de fond ne prolonge pas indéfiniment. Le serveur relit statut et rôle à chaque action, contrôle l’entreprise et la ressource. Déconnexion révoque la session courante ; changement de secret, récupération, suspension et départ révoquent toutes les sessions. Coordination de la précréation et de l’activation concurrentes validée en laboratoire. Redis non requis pour ces sessions. Cookie HttpOnly, Secure en HTTPS, SameSite=Lax, hôte seul (pas de Domain), portée adaptée aux routes ; protections CSRF (requêtes initiées par un autre site), limites anti-abus, réponses privées sans cache partagé. Express contrôle l’accès HTML et relaie seulement la preuve prévue, Medusa décide des droits lors de l’opération métier sans appel d’identité préalable redondant. Préserver `Set-Cookie` séparés via append ; Customer, invité et Admin ne sont pas déconnectés par logout Seller. Session expirée : refuser proprement la sauvegarde, ne pas annoncer un succès ; conservation de la saisie à concevoir en B-03, pas de stockage client de secrets. Aucune inscription publique ni ancien accès par email ou sessionStorage.user ; neutraliser les écritures legacy à la bascule, protéger les alias HTML avant express.static ; préserver la branche publique de /get-products tant qu’elle sert le storefront. B-12 consolide, ne diffère pas les protections indispensables.

<img src="./images/conception/session.png" alt="Vérification et révocation de session" style="max-width: 66.67%; height: auto;">

**Livré en B-01.** Medusa Auth est l’autorité d’authentification. Le provider `staff-password` associe l’identité technique au compte nominatif par `staff_id`. L’entreprise exploitante conserve son identité et son profil PostgreSQL indépendamment du compte, du rôle `store_admin` et de ses autorisations serveur. La précréation par l’Administrateur technique est rejouable sans doublon et le plafond d’un compte est contrôlé sous demandes concurrentes. Le modèle permet plusieurs comptes ultérieurs dans la limite contractuelle. Le compte est activé à l’aide du code temporaire, puis l’Administrateur magasin se connecte et consulte le profil sur `/seller`. Le catalogue restait à rattacher à l’issue de B-01 ; cette attribution des 30 produits F-14 a depuis été réalisée et validée localement en B-02 (voir registre § 3). Le Service Client reste consultatif en phase C et l’architecture V2 est conservée.

### 5. Formulaires, CSV et évolutions métier

L’inspection -13 est statique, pas une validation visuelle. Conserver les pages `seller.html` et `addProduct.html` comme base ; le même formulaire sert création/édition. Le rapport complet -13 conserve les constats et recommandations champ par champ (§6). La synthèse suivante situe chaque adaptation ; aucune nouvelle mise en page ni suppression de champ sans accord.



Avant B-01, l’inspection retrouvait **deux pages**. Le tableau d’accès ci-dessous conserve les constats et arbitrages de cette conception. `seller.html` contient la demande de statut, le catalogue et le dialogue de suppression. `addProduct.html` contient **un même formulaire** pour la création et la modification, avec les actions de publication et de sauvegarde en brouillon. Les cartes ouvrent l’édition par ID. Il n’y a pas de formulaire HTML séparé d’édition, de formulaire de connexion Seller dédié, de sélecteur SKU, de grille de variantes ni de champ d’URL fournisseur dans ces pages. Formulaire produit (voir rapport -13) · Validation et construction des données (voir rapport -13) · Actions des cartes (voir rapport -13)

Dans les tableaux, **indispensable** qualifie l’action indiquée. Seule la partie accès et profil concerne directement B-01.

### Accès et profil commercial

**B-02, validée localement le 06/12/2026.** L’Administrateur magasin se connecte sous `/seller` et consulte les cartes du catalogue de son entreprise. Deux questions distinctes sont posées côté serveur : « Qui est connecté ? » (authentification) et « A-t-il le droit de consulter ce produit ? » (autorisation).

1. Express transmet la preuve de session du personnel à Medusa, sans laisser le navigateur choisir l’entreprise.
2. Medusa vérifie la session, le statut et le rôle du compte, puis retrouve son entreprise.
3. Medusa utilise le lien Produit–Entreprise pour limiter la liste et la lecture de chaque fiche privée aux produits autorisés.

Même si une personne saisit directement l’URL du formulaire, ce contrôle reste obligatoire. Après déconnexion, l’accès a été refusé sur le site local. Le navigateur ne reçoit aucun privilège Medusa Admin.

<img src="./images/architecture/b02-acces-catalogue.png" alt="B-02 : contrôle de la session et de la propriété du catalogue, accès autorisé ou refusé" style="max-width: 66.67%; height: auto;">

*Schéma des lectures effectivement réalisées en B-02. Les écritures commerciales sont réservées aux étapes suivantes.*

En V2, chaque boutique pourra réutiliser ce modèle dans sa propre instance Medusa et sa propre base. Les autorisations continuent de s’appuyer sur l’identité de l’entreprise et le lien du produit parent au sein de chaque boutique.

| Formulaire et champ | Fonctionnement constaté | Recommandation et raison | Priorité / action | Conséquence visible |
|---|---|---|---|---|
| Demande Seller — bouton de candidature | Ouvre « become a seller » puis demande l’activation depuis le contexte Customer. | Remplacer ce parcours par la connexion du compte précréé. C’est la conséquence directe de la décision déjà acquise. | Indispensable, B-01 | L’identifiant, le mot de passe et la connexion remplacent la demande libre. |
| Profil — nom du commerce, adresse, présentation, numéro | Quatre champs de candidature. Le numéro est soumis à une validation numérique et de longueur. | Conserver les quatre données sur l’entreprise. Accepter le téléphone comme texte pour préserver `+`, espaces et zéros initiaux. La connexion doit fonctionner indépendamment de la complétude d’un texte « à propos ». | Profil indispensable, caractère obligatoire de chaque donnée commerciale à préciser en B-01 | Libellés et contrôles réutilisables dans le profil privé. |
| Demande — conditions et déclaration d’exactitude | Deux cases précochées autorisent la soumission avec les autres champs. | Ne leur attribuer aucun pouvoir de création de compte. Si une attestation reste une exigence contractuelle, préciser son objet et le moment de recueil. Aucune suppression de donnée contractuelle présumée. | Décision métier pour le profil, distincte de l’accès | Sortent du parcours de connexion. Leur place éventuelle dans le profil est à approuver. |
| Connexion, initialisation, changement et déconnexion | Pas de couple identifiant/mot de passe Seller ni de parcours personnel correspondant dans `seller.html`. | Introduire les opérations du cycle de vie retenu. Ne jamais associer le compte via l’e-mail contenu dans `sessionStorage.user`. | Indispensable, B-01 | Champs et actions d’accès nécessaires, avec les composants et styles existants autant que possible. |

### Produit, variantes, prix et stock

| Formulaire et champ | Fonctionnement constaté | Recommandation et raison | Priorité / action | Conséquence visible |
|---|---|---|---|---|
| Création/édition — nom | Champ texte. Le bouton brouillon vérifie sa présence côté navigateur. | Conserver comme titre du produit parent. Exiger aussi un nom non vide côté serveur en brouillon. Le `POST` legacy saute actuellement les validations lorsque `draft` est vrai. | Indispensable, B-03/B-04 | Même champ. |
| Description courte et description détaillée | Deux champs, avec 10–100 caractères pour la courte et texte détaillé exigé à la publication. | Conserver les deux usages, par exemple sous-titre et description du parent. Réserver les contraintes de publication à « Publier ». Garder la limite courte si elle sert réellement les cartes actuelles. | Champs conservés, B-03/B-04 | Aucun changement de disposition nécessaire. |
| Catégories et collection | Le texte d’aide du champ de tags parle de catégories. Aucun sélecteur distinct de catégorie ou de collection. | Séparer les mots-clés libres des catégories de catalogue et de la collection Medusa, lorsqu’elles s’appliquent. Sélectionner des valeurs existantes. Ne pas transformer automatiquement un tag en catégorie. | Selon catalogue, B-03 | Un choix distinct est nécessaire si l’Administrateur magasin doit modifier ces classements. |
| Tailles et options | Sept cases de XS à XXXL. La publication impose une taille. Aucun contrôle couleur observé. | Conserver les cases utiles pour les vêtements. Chaque combinaison réellement vendue devient une variante. Un article sans taille doit pouvoir avoir une variante simple. Prévoir la couleur lorsqu’elle distingue les références ou leurs images. | Indispensable selon produit, B-03/B-10 | Les tailles restent familières. La couleur et les combinaisons nécessitent une saisie visible pour les articles concernés. |
| SKU de variante | Absent. L’édition actuelle récupère un ID depuis l’URL. | Afficher et saisir la référence commerciale de chaque variante lors de sa création. En V1, elle correspond au SKU Medusa, traité comme texte. Préserver les SKU F-14 et les zéros initiaux. | Indispensable, B-03/B-05 | Référence visible par variante. Aucun ID technique demandé. |
| Prix de référence, remise en %, prix de vente | Trois champs globaux. Le script recalcule certaines valeurs à la touche Entrée. Le serveur historique vérifie surtout leur présence. | Conserver la saisie familière. Définir quelles valeurs font foi, recalculer et contrôler côté serveur montants, devise et arrondi. Une remise nulle ou absente doit permettre un prix normal. Un prix commun peut alimenter les variantes identiques. Une différence réelle doit pouvoir être conservée sans écraser les autres variantes. | Indispensable, B-03/B-05. Règle de prix de référence à arrêter en B-03 | Prix commun conservable. Exception visible seulement si les variantes diffèrent. |
| Stock | Un nombre global et un minimum de 20 dans l’HTML et les contrôles historiques. | Donner une quantité **physique absolue par variante gérée**, entière et non négative. Accepter zéro et les faibles quantités prévues par la feuille de route. Ne pas répartir ni dupliquer le total. La quantité disponible dérive notamment des réservations. | Indispensable, B-03 | Pour une variante, une quantité suffit. Pour plusieurs, il faut associer clairement référence et quantité. Le minimum affiché de 20 est incompatible. |
| Champs techniques et propriété | Le script transmet l’e-mail de l’utilisateur. Le produit legacy reçoit un identifiant de document. | Le serveur détermine entreprise, compte, rôle, devise configurée et emplacement autorisé. Medusa fournit les IDs techniques. Le lien Produit–Entreprise est désormais qualifié et appliqué aux 30 produits existants ; le renseigner lors des futures créations au niveau du parent, y compris pour les brouillons. | Indispensable pour le périmètre, B-01/B-02/B-03 | Aucun champ supplémentaire pour le commerçant. |

### Médias, tags, publication et suppression

| Formulaire et champ | Fonctionnement constaté | Recommandation et raison | Priorité / action | Conséquence visible |
|---|---|---|---|---|
| Images locales et retrait | Quatre entrées fichier avec aperçu et retrait. Envoi direct par `/s3url`. Le tableau est initialisé avec quatre valeurs nulles, si bien que son test de longueur ne prouve pas qu’une image existe. | Conserver les entrées et aperçus. Faire passer les fichiers par le File Module, R2 et le cycle F-19. À la publication, compter les médias effectivement présents, autorisés et associés. Détacher une image et la supprimer physiquement sont deux opérations différentes. | Indispensable, B-03/B-06/B-10 | Le changement de stockage est interne. Les erreurs doivent indiquer quelle image manque ou a échoué. |
| URL fournisseur, association à une couleur | Absentes des contrôles inspectés. | Les ajouter avec B-10 pour le besoin prévu. Identifier le propriétaire dès l’import, contrôler la récupération serveur et réutiliser F-19. L’URL fournisseur est une source d’import, elle ne devient pas librement une clé R2 à effacer. | Selon usage, B-10 | Une source URL et une association couleur lorsque nécessaires. |
| Tags sélectionnés, saisie de tag, ajout/retrait, filtre alphabétique | Zone de texte, dictionnaire et filtre présents. La logique utilise `sessionStorage.user.tagsSeller` et le legacy sauvegarde par e-mail. | Conserver les interactions. Persister le dictionnaire sur l’entreprise, y compris les tags inutilisés, et les associations sur le produit. Normaliser et dédupliquer côté serveur. L’obligation historique d’avoir un tag pour publier est à confirmer en B-03. | Indispensable pour les tags, B-03/B-07 | Clarifier le texte d’aide qui les appelle « catégories ». |
| Case produit `tac` | Case précochée indiquant une retenue de **30 %** sur les ventes. La publication legacy l’exige. | Cette formulation est incompatible avec une commission optionnelle selon le contrat. Je propose de ne plus en faire une précondition de publication. L’utilisateur doit décider du retrait du champ ou de sa nouvelle signification. Aucune commission ne doit naître de cette case. | Arbitrage avant publication, B-03 | Texte ou présence de la case à approuver explicitement. |
| « Add product » et « Save draft » | Deux actions, avec un booléen `draft`. Le serveur historique enregistre le corps complet dans Firestore. | Conserver les deux intentions. Un brouillon privé exige seulement un nom. Publier vérifie la fiche commercialisable et ses variantes. En édition, une donnée non transmise ne doit pas effacer l’existant. | Indispensable, B-03/B-04/B-05 | Boutons réutilisables. L’ouverture d’un brouillon doit mener à une vue privée. |
| Catalogue — ouvrir, modifier, supprimer | Cartes par ID. « Ouvrir » pointe vers `/products/:id`, y compris quand la carte porte « Draft ». Aucune liste SKU observée. | Conserver les cartes. Ajouter la liste simple de SKU prévue, remonter de la variante au parent et montrer toutes les variantes en édition. Distinguer « ouvrir le brouillon » de « voir le produit publié ». Rendre les textes produits comme données lors de la reprise des cartes, qui utilisent actuellement `innerHTML`. | Indispensable, B-02/B-04/B-05 | Liste SKU et destination d’ouverture adaptées, sans recherche avancée. |
| Suppression — confirmation | Un dialogue existe. Son bouton reçoit un nouvel écouteur à chaque ouverture. L’ancien serveur supprime les objets S3 à partir des URL puis le document. | Réutiliser le dialogue en nommant le parent et la portée « produit et variantes ». Une confirmation doit viser une seule cible, y compris après annulation puis ouverture d’une autre carte. Confier le traitement des médias à F-19 et préserver les références historiques. | Indispensable, B-06 | Précision dans le dialogue existant. |

**Répartition de la saisie.** Le commerçant donne le nom pour commencer. Pour publier, il renseigne les données commerciales requises pour le type de produit, dont les références, les prix et les quantités gérées. Remise, collection, couleur et URL fournisseur dépendent du cas réel. Medusa peut générer les IDs et, selon la règle de création retenue, le handle. Le serveur détermine l’entreprise, les droits, la boutique et l’emplacement. `variant_id`, `inventory_item_id`, rôle SQL, clé R2 ou ID d’entreprise n’ont pas à devenir des champs éditables.

**Conséquence pour le design.** Deux adaptations visibles sont inévitables pour satisfaire les décisions prises à ce jour : l’accès par identifiant sur `/seller` et l’association lisible **variante–SKU–quantité** dans le formulaire. Le sélecteur de SKU et la confirmation de suppression relèvent des décisions déjà inscrites pour B-05/B-06. Les autres évolutions visibles sont à discuter action par action. Aucune suppression de champ ni nouvelle mise en page n’est approuvée par ce rapport.



<img src="./images/conception/csv.png" alt="Import CSV commun" style="max-width: 66.67%; height: auto;">

Le CSV conserve le fichier unique, aperçu sans écriture métier, une confirmation autorisée, recontrôle de l’état et bilan partiel réel. Quantité absolue physique, zéro distinct de vide ; ne jamais supprimer les fiches absentes. Même niveau d’inventaire et quantités contradictoires = conflit ; quantités identiques = une écriture. Mise à jour des fiches existantes limitée dans la proposition B-09 aux prix de base EUR et stock ; format et colonnes à arrêter à cette étape. Dossiers photos, formats fournisseurs, GS1, ERP et lecteurs de codes-barres restent différés. Les prix et promotions commerciaux de l’Administrateur magasin restent distincts des commissions de MVDW. Le champ remise reste ; la case legacy 30 % ne doit pas créer de commission et ne doit plus imposer cette obligation à la publication ; son devenir visuel est à valider B-03. Les critères de publication, prix de référence et arrondis sont à préciser B-03. Les données saisies et les IDs générés ne se confondent pas.

### 6. Accords financiers et commandes futures

Une remise est la réduction du prix payé par le consommateur ; une commission est la rémunération éventuelle de MVDW selon contrat. Exemple purement illustratif : 100 € moins 20 % = 80 €, commission de 5 % sur cette assiette hypothétique = 4 €. Aucun taux commercial réel n’est fixé. L’Administrateur magasin gère les remises et consulte les taux de commission configurés par l’Administrateur technique. Modification uniquement sur nouvel accord des deux parties ; garder ancien/nouveau taux, date d’effet et référence contractuelle ; conserver le taux applicable à chaque vente. Un administrateur technique ayant accès à PostgreSQL ne peut être rendu absolument incapable de modifier une valeur par un simple verrou d’interface : transparence, traçabilité et rapprochement nécessaires. Possibilité de taux général et exceptions par produit ou catégorie à étudier en V2-02 ; empêcher un contournement par changement de catégorie. Assiette, priorité des exceptions, frais, TVA, livraison, arrondis, remboursements et responsabilités restent à arrêter avant V2-07. Ne pas anticiper une implémentation en B. Direct Charges est l’orientation : compte Stripe réel déterminé côté serveur, attribution historique indépendante du gestionnaire ou SKU ; webhook signé, compte/environnement et corrélation vérifiés, idempotence, remboursements et commission traités explicitement. Aucun panier mixte, une commande et un paiement par boutique ; aucun Offers/order_group requis. Le rapport #177 montre les adaptations nécessaires, pas une compatibilité démontrée.

<img src="./images/conception/commission.png" alt="Différence remise et commission" style="max-width: 66.67%; height: auto;">

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*

### 7. Sources, historique et conditions de reprise

- #175 : identité Seller distincte, collision emailpass et anciennes routes. #176 : comparaison MercurJS, Bazaar Commerce, Pevey, Medusa Permissions et Seller MVDW. #177 : séparation des boutiques, Stripe, Tech-Labi et alternatives. #178 : échec quota, aucun résultat acquis. #179 : rédaction des feuilles de route, autorisation exceptionnelle terminée. Liens GitHub dans la feuille V2 et [rapport #179](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/179#issuecomment-7314698254).
- -06 Sol : simplification par base, conservation des relations natives. -07 : observations documentaires, non validées à l’époque. -08 Astra : comparaison A/B, chiffrage, identité et ressources ; -09 : A+/B+, stratégie B ; -12 : confirmation lien parent, rôles, SKU et déploiement ; -13 : authentification et formulaires. Les rapports d’origine sont à conserver sans réécriture. La référence -07 est connue sans fichier autonome identifié dans le lot.
- MercurJS 2.4.1 MIT : modèle Offers et order_group incompatible avec la chaîne actuelle sans reprise significative ; Bazaar Commerce Apache-2.0 sur ajouts et MIT hérité, version étudiée Medusa 2.18/Mercur 2.3, préproduction ; parseur CSV éventuellement réutilisable après examen ciblé, pas de reprise du writer PKR ni du ledger sans besoin. Tech-Labi Apache-2.0, fork DrunkOldDog : pistes, pas de preuve de toutes les permissions. Rigby RLS : adaptations et propagation de contexte ; Pinwheel : équipe/entrepôt communs ; Vendora non Medusa ; Pevey licence non établie, Medusa Permissions MIT déclaré mais compatibilité à démontrer. RBAC Enterprise non retenu. Aucun composant ajouté. Sources et limites détaillées dans les rapports archivés.
- Échéances : B-01 authentification ; B-02/03 lien et formulaire ; B-04–10 fonctions détaillées ; B-11 retrait legacy ; B-12/13 protections et bilan ; C Service Client et commandes ; D déploiement et nettoyage invité 7 jours ; V2 seconde boutique, page commune, isolation et Connect. La feuille de route pilote ; les pistes TODO ne bloquent pas automatiquement. Aucun nouveau contrôle de phase A sans changement réel.


## Multi-vendeur

**Décision du 01/12/2026 — cible de référence :** V1 mono-vendeur avec Seller MVDW natif, storefront JavaScript/Express conservé. V2 : deux ou trois boutiques indépendantes, mêmes sources, instances Express/Medusa distinctes, base PostgreSQL et rôle SQL propres à chaque boutique, infrastructure physique éventuellement mutualisée. Une seule nouvelle page commune dès le deuxième vendeur présente les boutiques et quelques produits ; chaque boutique conserve ses Customers, catalogue, stocks, paniers, commandes et paiements. Paniers séparés conservés au changement de boutique selon les protections de session. Une commande et un paiement par achat chez un vendeur, sans Offers ni sous-commandes multivendeur. Stripe Connect Direct Charges envisagé en V2, commission optionnelle par contrat, compatibilité à démontrer. Les simulations économiques du 02/12/2026 sont conservées dans Infrastructure ; dimensionnement et devis réels restent différés. Les feuilles de route V1/V2 pilotent les travaux. **L’architecture B est la référence documentaire actuelle ; B+ reste une variante d’exploitation future possible ; A et A+ demeurent des pistes historiques ou conditionnelles, non retenues comme cible active.**

**Historique des hypothèses antérieures :** les pistes Marketplace Module, Vendor/VendorAdmin et liens individuels ci-dessous sont conservées pour mémoire ; elles ne constituent plus la cible retenue ni une obligation de développement.

Situation actuelle :

- boutique mono-vendeur ;
- aucun module Marketplace/Vendor à développer pour l'instant.

Évolution anticipée :

- permettre ultérieurement l'ajout de 1 ou 2 vendeurs supplémentaires ;
- cette évolution ne doit pas nécessiter de reconstruire le cœur de la boutique.

Principes historiques et garde-fous (les hypothèses Vendor/Marketplace ci-dessous ne sont pas la cible active) :

- utiliser les concepts natifs Medusa autant que possible ;
- ne pas détourner `SalesChannel`, `StockLocation`, un champ produit personnalisé ou une autre entité Medusa pour représenter artificiellement un vendeur ;
- ne pas créer maintenant de module Marketplace inutile ;
- lorsqu'un besoin multi-vendeur réel apparaîtra, envisager un Marketplace Module basé sur les concepts `Vendor` et `VendorAdmin` ;
- prévoir alors notamment les liens `Vendor ↔ Product` et `Vendor ↔ Order` ;
- un lien `Vendor ↔ StockLocation` pourra être ajouté si nécessaire ;
- un vendeur et un emplacement de stock doivent rester deux concepts distincts.

## Core obligatoire — première définition

Le Core doit s'appuyer autant que possible sur les modules natifs Medusa pour :

- Product ;
- ProductVariant ;
- Pricing ;
- Inventory ;
- StockLocation ;
- Customer / Auth ;
- Cart ;
- Checkout ;
- Payment ;
- Order ;
- Fulfillment ;
- fichiers / médias ;
- administration.

Cette liste est encore en cours d'étude et pourra évoluer pendant la conception.

## Catalogue / Variantes / Inventaire / Stock

### État validé

- `Product` et `ProductVariant` utilisent les modules natifs Medusa ;
- les variantes gèrent leur inventaire avec `manage_inventory` ;
- chaque variante actuelle est reliée à un `InventoryItem` ;
- les quantités et réservations sont gérées par `InventoryLevel` ;
- `InventoryItem` et `StockLocation` restent deux concepts séparés ;
- `Product` et `StockLocation` utilisent les relations natives avec `SalesChannel` ;
- `SalesChannel` ne représente pas un vendeur ;
- `StockLocation` ne représente pas un vendeur ;
- le storefront utilise la disponibilité Medusa et le Cart Medusa effectue le contrôle final du stock ;
- aucune métadonnée `vendor` ni aucun mécanisme personnalisé ne détourne actuellement le modèle natif Medusa.

### Contrôles de disponibilité Phase A : ne pas vendre un article devenu indisponible

Un vêtement peut encore être disponible lorsque le visiteur ouvre sa fiche produit, puis être acheté par quelqu'un d'autre quelques minutes plus tard. **La disponibilité affichée n'est donc pas une réservation de stock.**

**Analogie : le billet de spectacle.** Voir une place libre sur le plan de salle ne signifie pas qu'elle restera disponible jusqu'au paiement. Le site doit vérifier la situation à plusieurs moments, et notamment juste avant de confirmer la vente.

Pour la phase A, des contrôles de disponibilité sont prévus et implémentés à plusieurs niveaux du parcours :

1. **Consultation du catalogue et du panier** : le storefront interroge les informations de disponibilité fournies par Medusa pour présenter une situation cohérente au client.
2. **Préparation et modification du Checkout** : le panier et les quantités sont recontrôlés lorsque le client poursuit sa commande.
3. **Complétion du Cart** : une validation serveur intervient avant la création définitive de l'Order, afin de ne pas s'appuyer uniquement sur une information affichée plus tôt.

Si un article n'est plus disponible, le parcours doit **signaler explicitement le problème**. Il ne doit pas retirer silencieusement une ligne du panier ou diminuer une quantité sans information claire pour le client.

Ces contrôles ne remplacent ni la gestion native des inventaires Medusa ni les réservations effectuées par les mécanismes prévus pour cela. Ils servent de garde-fous aux étapes sensibles du parcours, y compris lorsque plusieurs clients achètent en même temps.

**État au 30/10/2026 :** les protections Phase A sont implémentées et couvertes par des tests ciblés. La mise en production d'un paiement invité n'est pas pour autant autorisée : elle dépend d'autres garanties sur la finalisation du paiement et de la commande.

### Décision pour le Socle MVDW v1

Cette partie du cœur Medusa est considérée comme compatible avec une future évolution de 1 à 3 vendeurs.

Ne pas créer de modèle spécifique MVDW pour remplacer `Product`, `ProductVariant`, `InventoryItem`, `InventoryLevel` ou `StockLocation`.

Hypothèse historique : un futur `Vendor` devait rester une notion indépendante pouvant être reliée à `Product` et éventuellement à `StockLocation`. Dans l’architecture séparée retenue, ces liens individuels ne sont pas imposés. Une entreprise exploitante par boutique, avec un identifiant stable distinct de celui du gestionnaire. L’appartenance des ressources au périmètre de la boutique découle de sa base dédiée : la proposition de Sol est de ne pas ajouter de `company_id` redondant sur chaque produit, variante, stock ou média. Les liens natifs Medusa, le périmètre des fiches gérables et les autorisations serveur restent à respecter. Les tags personnels inutilisés restent liés au profil d’entreprise ; les médias sont rattachés à la boutique dès leur import via le registre local `managed_media`, avec droits effectifs sur R2. Les imports locaux relèvent du contexte serveur de la boutique ; session, contenu, confirmation et reprise restent contrôlés. Les commandes et références historiques restent indépendantes du gestionnaire courant ; en V2 le compte Stripe historique doit être conservé. Ce modèle simplifié était une proposition de Sol, conservée pour mémoire. Arbitrage du 03/12/2026 : conserver un lien explicite Produit–Entreprise au niveau du parent (Module Link qualifié et appliqué en B-02 pour F-14, rattachement des futurs produits à traiter dans leurs parcours de création), sans dupliquer systématiquement company_id sur les variantes et stocks ; relations natives et autorisations restent nécessaires.

### Éléments pouvant rester tels quels actuellement

- un seul `StockLocation` tant qu'un seul emplacement réel suffit ;
- un seul `SalesChannel` tant qu'un seul canal commercial suffit ;
- modèle `Product` / `ProductVariant` ;
- options taille et couleur ;
- gestion native de l'inventaire ;
- disponibilité agrégée par le canal ;
- absence de `Vendor` et de Marketplace Module.

### Points de vigilance / préparation différée

Les points 4 et 5 ci-dessous conservent les hypothèses historiques de liens Vendor à titre de référence ; ils ne prescrivent pas de lien Vendor supplémentaire sur les stocks ; le lien Produit–Entreprise au parent est retenu le 03/12. Les autres garde-fous sur le seed, les données legacy et les relations natives restent applicables.

1. Le seed actuel est un seed de démonstration pour une base mono-boutique. Il récupère globalement les `InventoryItem` et les rattache au `StockLocation` European Warehouse. Ce comportement ne devra pas être réutilisé tel quel comme mécanisme générique du futur socle lorsqu'il existera plusieurs emplacements ou vendeurs. Aucune modification du seed n'est nécessaire maintenant.
2. Le catalogue vendeur Firestore legacy utilise encore un stock global, des tailles simples et une propriété vendeur par e-mail. Ce modèle est destiné à disparaître progressivement. Il ne doit jamais être utilisé comme modèle de migration vers un futur `Vendor` Medusa.
3. Ne pas migrer `email`, `seller`, `tagsSeller` ou `stock` legacy vers des métadonnées `Product` destinées à simuler un vendeur.
4. Un futur lien `Vendor ↔ Product` doit rester indépendant des relations `Product ↔ SalesChannel`.
5. Un futur lien `Vendor ↔ StockLocation` ne devra être créé que si le besoin métier impose réellement qu'un vendeur possède ou contrôle un emplacement.

## Remises commerciales et commissions contractuelles

Les concertations de décembre 2026 ont clarifié un point important du formulaire produit : **la remise commerciale affichée sur une fiche produit n’est pas la commission contractuelle éventuelle de MVDW**.

### Remise commerciale

La remise commerciale sert à afficher un prix barré et un pourcentage du type `22% Off`. Elle appartient au **catalogue de la boutique** et modifie la présentation commerciale du produit.

<img src="./images/commerce/remise-carte-produit.png" alt="Exemple de remise sur une carte produit" style="max-width: 66.67%; height: auto;">

<img src="./images/commerce/remise-fiche-produit.png" alt="Exemple de remise sur une fiche produit" style="max-width: 66.67%; height: auto;">

### Commission contractuelle

La commission éventuelle de MVDW relève du contrat avec le magasin. L’Administrateur technique configure les taux convenus ; l’Administrateur magasin peut les consulter et gère séparément les remises aux acheteurs. Toute modification des conditions suppose l’accord des deux parties. Conserver les taux successifs, leurs dates d’effet, la référence de l’accord et le taux appliqué à chaque vente. Des taux différents selon le produit ou sa famille restent possibles ; V2-02 en précisera les modalités avant V2-07. Un verrou d’interface ne suffit pas face à un accès technique complet : l’historique et le rapprochement rendent les conditions transparentes.

### Conséquence documentaire

- Le formulaire Seller peut conserver un champ de **remise** s’il correspond bien à la promotion visible sur le site.
- Les futures **règles de commission** doivent être documentées ailleurs : paramétrage technique, contrat, ou future couche financière V2-02 / V2-07.

### SKU et référence commerciale

La V1 conserve une recherche simple des produits par **SKU**, mais sans disperser partout dans le code l’idée qu’un SKU serait pour toujours un identifiant global universel. La préparation retenue consiste à **centraliser la recherche** du produit/variant concerné, de façon à pouvoir évoluer plus tard si nécessaire :

- soit vers un **SKU interne préfixé** par boutique ;
- soit vers une distinction entre **référence fournisseur** et **identifiant technique interne** ;
- soit vers une autre stratégie si les futures intégrations ERP ou codes-barres l’imposent.

<img src="./images/commerce/panier-produit-variante.png" alt="Panier actuel : ajout par variante et `variant_id`" style="max-width: 66.67%; height: auto;">

<img src="./images/commerce/commande-unique-par-boutique.png" alt="Commande unique créée à partir du panier de la boutique" style="max-width: 66.67%; height: auto;">

## Cart / Payment / Order / Fulfillment

### État validé

- le `Cart` et ses Line Items utilisent les modèles natifs Medusa ;
- les Line Items restent liés aux véritables `ProductVariant` ;
- les prix, promotions, taxes, livraison et totaux sont calculés par Medusa ;
- une `Payment Collection` native est créée pour le `Cart` ;
- une `Payment Session` native utilise le provider Stripe Checkout du projet ;
- Medusa reste l'autorité sur le montant à payer ;
- le paiement confirmé permet la complétion du `Cart` en `Order` ;
- l'`Order` conserve correctement ses Line Items, ses variantes, sa `Payment Collection` et sa `Shipping Method` ;
- le modèle `Fulfillment` Medusa existe nativement, même si aucun `Fulfillment` n'est encore créé opérationnellement ;
- le provider Stripe Checkout actuel reste un provider Medusa remplaçable.

### Panier invité et panier Customer

Le storefront distingue désormais deux situations métier différentes :

1. **Panier invité** : panier utilisé sans Customer authentifié.
2. **Panier Customer** : panier privé associé au Customer authentifié, notamment via `customer.metadata.active_cart_id`.

Un simple identifiant de Cart connu dans le navigateur ne constitue jamais une preuve suffisante d'accès. Le serveur doit vérifier le contexte autorisé avant de lire ou modifier le Cart.

#### Analogie simple : numéro de casier et ticket de consigne

Le `cartId` peut être comparé au **numéro inscrit sur un casier**. Connaître ce numéro ne prouve pas que le casier nous appartient.

La preuve serveur associée au panier invité joue le rôle du **ticket de consigne signé** : le serveur vérifie ce ticket avant d'autoriser l'accès au panier. Pour un panier Customer, c'est l'identité Customer authentifiée qui fait foi.

Cette distinction évite qu'un ancien `cartId`, copié ou conservé dans le navigateur, donne accès à un panier privé.

#### Panier invité

- le panier invité est temporaire ;
- son accès est protégé par une preuve côté serveur portée dans un cookie `HttpOnly` signé de session ;
- cette preuve possède un plafond cryptographique de 7 jours ;
- `sessionStorage` peut servir de cache d'interface, mais n'est pas une source de vérité ;
- plusieurs onglets successifs du même navigateur peuvent retrouver le même panier invité grâce au stockage navigateur partagé et à la preuve serveur ;
- une concurrence lors de la toute première création simultanée depuis plusieurs onglets n'est pas garantie comme un cas atomique ;
- la disparition de la preuve navigateur n'impose pas de supprimer immédiatement le Cart PostgreSQL : la sécurité repose sur l'autorisation d'accès, pas sur une suppression instantanée de la donnée.

#### Login d'un Customer existant

Lorsqu'un Customer existant se connecte :

- le serveur authentifie d'abord le Customer auprès de Medusa ;
- le panier actif du Customer est restauré depuis le contexte Customer autorisé ;
- un éventuel panier invité présent dans le navigateur **n'est pas fusionné automatiquement** avec le panier Customer ;
- le Customer retrouve donc son panier de compte, sans addition silencieuse des quantités provenant d'un panier invité.

Cette règle évite les ambiguïtés et les conflits de stock observés avec l'ancienne fusion automatique.

#### Signup d'un nouveau Customer

Lors de la création d'un nouveau compte :

- un panier invité peut être conservé ;
- il ne peut être rattaché au nouveau Customer que s'il est réellement reconnu et autorisé comme panier invité ;
- un simple `cartId` fourni par le navigateur ne suffit pas ;
- le rattachement sert à préserver le panier construit avant l'inscription, sans exposer le panier d'un autre Customer.

#### Logout et retour au mode invité

Après logout :

- les données Customer ne doivent plus être exposées au storefront anonyme ;
- un ancien `cartId` Customer ne doit jamais être présenté comme un panier invité ;
- le storefront revient à un contexte invité uniquement si une preuve invitée valide existe ou si un nouveau panier invité est créé.

#### Cas `cart_unavailable`

Une indisponibilité du Cart ne doit pas être interprétée de la même manière selon sa cause :

- si Medusa indique qu'une session Customer n'est plus valide (`401`), le cookie Customer peut être nettoyé puis le storefront peut revenir vers un panier invité **uniquement si ce panier invité est lui-même prouvé et autorisé** ;
- en cas de timeout, d'erreur réseau ou de `5xx`, il ne faut pas basculer silencieusement en mode invité : une panne serveur n'est pas une déconnexion fonctionnelle ;
- le serveur doit conserver une distinction explicite entre « Customer non authentifié » et « service momentanément indisponible ».

### Checkout invité : parcours disponible, paiement encore fermé (Phase A)

**Repère historique du 30/10/2026 :** les descriptions ci-dessous et celles de l’accès aux Orders invitées retracent ce jalon. Depuis, la phase A a été clôturée le 30/11/2026 après les validations locales documentées dans la Feuille de route, chapitre 5. Cela ne vaut pas autorisation d’ouverture publique du paiement ou de la consultation des commandes invitées. Les protections décrites restent applicables.

Le panier invité peut désormais poursuivre le Checkout sans ouvrir de compte Customer : renseigner son e-mail et son adresse, puis choisir une livraison. **Le paiement invité reste explicitement désactivé** côté interface et refusé côté serveur à ce stade. Il ne faut donc pas confondre « Checkout invité préparé » et « achat invité entièrement ouvert ».

Le serveur Express et les routes concernées dans Medusa vérifient une **preuve HMAC** associée au panier invité. HMAC signifie *Hash-based Message Authentication Code* : c'est un code calculé à partir des données à protéger et d'un secret connu du serveur. Il sert à déceler un ticket fabriqué ou modifié par un tiers.

**Analogie : le ticket de consigne déjà décrit plus haut.** Le numéro du casier (`cartId`) indique où se trouve le panier ; le ticket signé prouve que le visiteur est autorisé à y accéder. Un e-mail saisi dans le Checkout, même identique à celui d'un Customer existant, n'est pas non plus une preuve d'identité.

Conséquences pratiques :

- Un invité peut saisir un e-mail utilisé par un compte Customer, **sans devenir automatiquement ce Customer** et sans accéder à son panier privé.
- Le login d'un Customer existant ne fusionne pas son panier avec celui de l'invité ; chaque panier conserve ses propres droits d'accès.
- Les changements d'e-mail, d'adresse, de livraison et les opérations sensibles du Checkout invité doivent conserver cette vérification d'autorisation. Le panier invité ne doit pas être rattaché à un Customer par la seule égalité des adresses e-mail.
- Le choix Standard / Express remplace la méthode précédente : les deux frais de livraison ne doivent pas se cumuler.
- La finalisation de l'achat invité restera bloquée tant que les risques de création d'Order après paiement confirmé (PAY-01 / PAY-02) ne seront pas traités et que leur articulation avec le contrôle final de stock déjà implémenté ne sera pas validée de bout en bout.

### Accès sécurisé aux Orders invitées : fondation interne, pas encore une page publique

Un acheteur invité n'a pas de session Customer pour retrouver ses commandes. Il faudra lui donner un accès limité **à sa propre Order**, sans ouvrir les commandes des autres visiteurs.

**Analogie : deux clés pour consulter un dossier à la réception.**

- Le **jeton d'accès à la commande** est une clé personnelle de longue durée : sa validité prévue est de **90 jours**, avec possibilité future de renouvellement par e-mail.
- Après vérification de cette clé, le serveur pourra délivrer une **session de consultation** plus courte, de **24 heures fixes**, pour éviter de représenter le jeton principal à chaque consultation.
- Le serveur enregistre dans PostgreSQL seulement les **empreintes SHA-256** des deux jetons, pas leurs valeurs brutes. Une empreinte est comme la trace numérique d'une clé : elle permet de comparer un justificatif présenté, mais n'est pas la clé elle-même.
- Le renouvellement ou la révocation du jeton principal invalide également les sessions de consultation précédentes. Les opérations concurrentes sont coordonnées dans des transactions PostgreSQL.

La preuve d'accès doit être vérifiée **à chaque consultation**. Une session est refusée lorsque son jeton parent n'est plus valable ou lorsque l'Order n'est plus une commande invitée finalisée. La possession d'un simple `orderId` ne suffit jamais.

**État réellement implémenté au 30/10/2026 :** le module interne `guest-order-access`, son modèle d'accès et son modèle `guest_order_session` sont créés ; les deux migrations PostgreSQL sont appliquées en local. Les tests ciblés du service, du médiateur et de PostgreSQL ont réussi (**21/21** lors de ce jalon). L'accès natif `GET /store/orders/:id` reste protégé pour les Customers autorisés ; il n'a pas été ouvert aux invités.

**Pas encore implémenté :** échange HTTP public du jeton, cookie de consultation invité, page de suivi de commande invitée, envoi et renouvellement du lien par e-mail, limitations anti-abus et paiement invité. Le choix d'un lien contenant le jeton dans le fragment d'URL (partie après `#`), de sa suppression rapide dans le navigateur et d'un cookie `HttpOnly` pour la session de 24 heures relève du **parcours futur validé**, et non d'une fonctionnalité actuellement disponible.

### Décision pour le Socle MVDW v1

Cette partie du cœur Medusa est considérée comme compatible avec une future évolution de 1 à 3 vendeurs, mais avec préparation différée ciblée.

Aucune modification immédiate du flux mono-vendeur n'est nécessaire.

### Hypothèses mono-vendeur actuelles

Ces hypothèses historiques étaient considérées comme dette connue dans l’hypothèse d’une marketplace commune. Dans la cible séparée du 01/12/2026, une commande et un paiement par panier de boutique sont au contraire des principes à conserver ; les autres limites restent à traiter selon les besoins C/V2 :

- un `Cart` produit actuellement une seule `Order` ;
- la page de confirmation attend une seule `Order` ;
- `active_cart_id` est effacé dès le premier événement `order.placed` ;
- une seule `Shipping Option` est choisie pour l'ensemble du `Cart` ;
- un seul paiement Stripe couvre actuellement le total complet du `Cart` ;
- aucune ventilation financière par vendeur n'existe ;
- aucune commission ni reversement vendeur n'existe ;
- aucun `Fulfillment` vendeur n'est créé.

Ces limitations sont acceptables tant que la boutique reste mono-vendeur.

### Ne pas introduire maintenant

Les hypothèses de sous-commandes et de ventilation entre vendeurs appartiennent à l’ancienne piste de marketplace commune et ne sont pas retenues pour la V2 séparée. Les garde-fous ci-dessous restent conservés ; la commission optionnelle Connect relève de V2-02/V2-07.

- un `Vendor` artificiel dans les metadata du `Cart` ou de l'`Order` ;
- une association définitive `Cart = Vendor` ;
- une association `ShippingOption = Vendor` ;
- une association `StockLocation = Vendor` ;
- une logique de commission ou de reversement dans le provider Stripe ;
- une architecture de sous-commandes vendeur avant qu'un besoin multi-vendeur réel existe.

### Décisions structurantes différées

Dans l’ancienne hypothèse de module `Vendor`, les questions suivantes avaient été recensées. Elles sont conservées pour mémoire ; la cible séparée tranche déjà l’absence de commande parent multi-vendeur, sous-commandes, ventilation entre vendeurs et paiement partagé :

1. conserver ou non une `Order` commerciale parent ;
2. créer des sous-commandes ou commandes vendeur ;
3. répartir les Line Items selon `Vendor` ;
4. permettre éventuellement plusieurs `Shipping Methods` / `Fulfillments` ;
5. décider entre paiement client unique avec ventilation interne et paiements séparés ;
6. déterminer quand le `Cart` parent est entièrement traité ;
7. définir la vue de commande présentée au client ;
8. définir le modèle de commissions et reversements.

Les commissions et modalités Connect restent à décider en V2-02 avant V2-07, sans bloquer V2-03/V2-04 ; aucune adaptation préventive du checkout en V1.

### Éléments pouvant rester tels quels

- un `Cart` Medusa unique ;
- les `variant_id` natifs dans les Line Items ;
- les totaux calculés par Medusa ;
- `Payment Collection` et `Payment Session` natives ;
- le provider Stripe Checkout actuel ;
- le paiement global du `Cart` ;
- la création native de l'`Order` ;
- les `Shipping Options` actuelles ;
- l'absence actuelle de `Fulfillment` opérationnel ;
- l'absence de `Vendor`, commission et reversement.

## Customer / Auth / Administration

### Seller MVDW : principe d’accès retenu

Le commerçant n’est **pas censé travailler directement dans Medusa Admin (`localhost:9000`)** pour le périmètre B-01 à B-13. Le choix retenu est le suivant :

- **interface de travail principale :** formulaires et pages Seller MVDW ;
- **moteur métier :** Medusa, appelé côté serveur ;
- **authentification Seller :** identifiant dédié + mot de passe ;
- **session :** session opaque contrôlée côté serveur, distincte d’une session Customer ;
- **propriété métier :** entreprise vendeuse stable distincte de la personne connectée.

L’Administrateur magasin utilise `/seller`. Le Service Client est consultatif et disposera de son espace en phase C. Les opérations commerciales sensibles de l’Administrateur magasin seront précisées avec les parcours de commande. Voir le registre des arbitrages, § 4.

### État validé

- `Customer` Medusa et `User` Admin Medusa sont deux concepts distincts ;
- l'authentification `Customer` actuelle utilise le provider `emailpass` de Medusa ;
- le serveur conserve l'identité Customer dans un cookie `HttpOnly` persistant, prévu pour une durée maximale de 7 jours ;
- `customer.metadata` contient notamment `active_cart_id` pour restaurer le panier privé du Customer ;
- aucun rôle `vendor` ou `seller` n'est stocké dans `customer.metadata` ;
- Medusa Admin utilise son authentification native et reste séparé des comptes `Customer` ;
- aucun `Vendor`, `VendorAdmin`, module `Vendor` ou permission `Vendor` personnalisée n'existe actuellement dans Medusa ;
- cette séparation permet plus tard d'introduire un `VendorAdmin` distinct sans transformer `Customer` ou Admin.

### Authentification Customer : login, restauration et logout

L'authentification doit être comprise comme une chaîne de confiance entre le navigateur, le serveur Express/BFF et Medusa.

#### Les trois éléments à ne pas confondre

1. **Le cookie `HttpOnly` dans le navigateur**
   Il sert de moyen de transport persistant pour la session Customer. Le navigateur l'envoie automatiquement au serveur. Le JavaScript du storefront ne doit pas pouvoir le lire directement.

2. **Le jeton Customer Medusa**
   C'est le justificatif réellement compris par Medusa. Le serveur l'utilise pour demander à Medusa : « ce Customer est-il encore authentifié ? ».

3. **L'état d'interface, par exemple `sessionStorage.user`**
   Il peut accélérer l'affichage de l'interface, mais il ne prouve rien. Il peut disparaître à la fermeture du navigateur alors que le cookie `HttpOnly` existe encore.

#### Analogie : enveloppe scellée, badge et pense-bête

On peut imaginer :

- le cookie `HttpOnly` comme une **enveloppe scellée** que le navigateur transporte automatiquement ;
- le jeton Medusa comme le **badge d'accès** contenu ou représenté par cette enveloppe ;
- Medusa comme le **poste de sécurité** qui décide si le badge est encore valable ;
- `sessionStorage.user` comme un **pense-bête posé sur le bureau** pour afficher rapidement « connecté ».

Fermer le navigateur peut faire disparaître le pense-bête, mais pas forcément l'enveloppe.

Inversement, le fait que l'enveloppe soit encore présente ne garantit pas que le badge qu'elle représente soit encore accepté par Medusa.

C'est pour cette raison que **la présence d'un cookie ou d'un token côté navigateur ne suffit jamais à déclarer le Customer connecté**.

#### Connexion persistante pendant 7 jours

La règle fonctionnelle validée est une connexion persistante pendant 7 jours au maximum.

Au redémarrage du navigateur :

1. le storefront peut avoir perdu son cache `sessionStorage` ;
2. le cookie `HttpOnly` peut encore être présent ;
3. le storefront doit demander au serveur de restaurer la session ;
4. le serveur vérifie réellement le Customer auprès de Medusa ;
5. si Medusa accepte le jeton, l'état connecté est restauré ;
6. si Medusa refuse le jeton parce qu'il est expiré, invalide ou révoqué, le storefront doit repasser en état déconnecté.

**Point important :** un cookie encore présent et situé dans sa fenêtre maximale de 7 jours ne garantit pas que le jeton Medusa soit encore valable.

Autrement dit :

```text
Cookie encore présent
≠ connexion garantie

Jeton Customer accepté par Medusa
= connexion réellement valide
```

Cette nuance est essentielle : le navigateur ne décide pas seul de l'authentification.

#### Login

Lors d'un login explicite :

1. le navigateur envoie les identifiants au BFF ;
2. le BFF les transmet au provider Medusa `emailpass` ;
3. Medusa authentifie ou refuse le Customer ;
4. si l'authentification réussit, le BFF établit la session Customer côté navigateur ;
5. le panier Customer autorisé est restauré séparément.

Une erreur métier ou de stock sur un Cart ne doit pas transformer artificiellement une authentification Customer réussie en erreur de login.

Le login d'un Customer existant ne fusionne pas automatiquement un panier invité avec son panier Customer.

#### Restauration automatique

La restauration automatique ne doit pas se baser sur `sessionStorage.user`.

Le bon raisonnement est :

```text
Le navigateur pense peut-être connaître le Customer
→ le serveur vérifie
→ Medusa confirme ou refuse
→ l'interface s'aligne sur cette réponse
```

Cela évite deux incohérences :

- afficher « déconnecté » alors qu'une session Medusa valide existe encore ;
- afficher « connecté » alors que le jeton Medusa a expiré.

#### Logout

Le logout doit supprimer ou neutraliser le contexte Customer côté navigateur et empêcher toute nouvelle utilisation des ressources privées du Customer.

Après logout :

- le storefront ne doit plus considérer le Customer comme authentifié ;
- les caches d'interface liés au Customer doivent être nettoyés ;
- un ancien `cartId` Customer ne doit pas devenir un panier invité par simple conservation dans le navigateur ;
- toute réutilisation d'une ressource Customer doit repasser par une authentification valide.

Le logout ne doit pas être confondu avec la suppression des données Customer : les données persistantes du compte, de la Wishlist et du panier Customer restent côté serveur selon leurs propres règles de cycle de vie.

### Décision pour le Socle MVDW v1

Cette partie du cœur est considérée comme : « Compatible avec préparation différée ciblée. »

**Décision actualisée du 01/12/2026 :** trois domaines distincts Customer, Admin Medusa/MVDW et personnel de la boutique. Connexion Seller sur `/seller` par identifiant dédié (non adresse e-mail de connexion) et mot de passe, compte Administrateur magasin précréé par l’Administrateur technique dans la limite contractuelle, un seul compte Administrateur magasin actif en V1 ; aucun auto-enrôlement. Session distincte, statut et lien entreprise contrôlés côté serveur, révocation de l’ancien accès lors du changement de gestionnaire, aucun privilège Admin navigateur. Le mécanisme technique est choisi le 03/12/2026 (Medusa Auth, provider personnel distinct et session opaque PostgreSQL) ; sa mise en œuvre a été validée localement le 06/12/2026 ; la durée Customer de 7 jours ne fixe pas celle de Seller.

Le schéma historique ci-dessous employait le terme VendorAdmin futur ; il désigne une piste antérieure, pas un module à installer :

```text
Customer
→ client acheteur

Admin Medusa / MVDW
→ administration globale de la boutique

VendorAdmin futur
→ identité et permissions propres à un Vendor
```

Ne jamais transformer `Customer` en `Vendor` ou `VendorAdmin`.

Ne jamais utiliser `customer.metadata` pour stocker un rôle `Vendor` ou une appartenance `Vendor`.

### Legacy seller temporaire et non autoritatif

**Décision métier du 29/11/2026, reprise dans B-11 :** abandon des données historiques exclusivement Firebase/Firestore autorisé ; aucun secours Firebase ne doit subsister après remplacement. Cette décision ne commande aucune suppression externe immédiate et ne concerne pas les 30 produits déjà importés dans Medusa.

Le legacy `seller` doit être considéré explicitement comme temporaire et non autoritatif :

- `users.seller` ;
- collection `sellers` ;
- `tagsSeller` ;
- propriété des produits par e-mail ;
- page et parcours `seller` legacy ;
- pseudo `authToken` généré côté navigateur ;
- `seller` stocké dans l'état navigateur ;
- routes legacy faisant confiance à des informations fournies par le navigateur ;
- fallback Firestore encore utilisé pendant la migration de certains comptes.

Ce système ne doit jamais servir de fondation au futur modèle `Vendor`.

Le pseudo `authToken` legacy ne constitue pas une authentification fiable et ne doit pas être étendu.

Les routes et données `seller` Firestore doivent disparaître progressivement avec Firestore.

### Point de vigilance sécurité

Avant d'exposer publiquement un véritable parcours vendeur, le legacy `seller` devra avoir été supprimé ou neutralisé.

S'il reste accessible dans un environnement de production avant sa suppression, son exposition devra être traitée comme un sujet de sécurité distinct et non comme une fonctionnalité `Vendor` temporaire.

### Éléments pouvant rester tels quels

- `Customer` / Auth Medusa `emailpass` ;
- cookie `Customer` `HttpOnly` géré par Express ;
- séparation `Customer` / Admin ;
- `customer.metadata.active_cart_id` ;
- Medusa Admin réservé à l'administration globale MVDW ;
- absence actuelle de `Vendor` et `VendorAdmin`.

### Décisions structurantes différées

Questions historiques recensées dans l’hypothèse d’un module Vendor ; les points d’identité, session et API Seller utiles sont désormais traités en B-01/B-12, les permissions multivendeur à base commune ne sont pas la cible :

1. modèle d'identité `VendorAdmin` distinct de `Customer` et de l'Admin global ;
2. relation `VendorAdmin ↔ Vendor` ;
3. APIs dédiées au dashboard vendeur ;
4. `Vendor` déterminé côté serveur à partir de l'identité authentifiée ;
5. permissions par `Vendor` sur `Product`, `Order`, `Inventory` et éventuellement `StockLocation` ;
6. stratégie de session, révocation et administration des accès ;
7. conception d'un dashboard vendeur distinct de Medusa Admin si nécessaire.

La conception Seller est validée le 03/12/2026 ; B-01 en valide la réalisation locale le 06/12/2026. Le Service Client est strictement consultatif ; son interface et les lectures autorisées seront réalisées en C, les frontières interboutiques de V2.

## Modules / options activables

Les modules et fonctions optionnelles identifiés sont :

- wishlist ;
- fidélité ;
- retours / RMA storefront ;
- newsletter / marketing ;
- recherche avancée ;
- recommandations ;
- panier abandonné ;
- multi-vendeur futur.

Le consentement est une capacité conditionnelle liée aux services réellement utilisés, notamment le marketing, et ne doit pas être traité comme une simple option décorative.

Ces fonctions ne doivent pas obligatoirement faire partie du Core.

## Providers remplaçables

Le socle doit éviter de dépendre inutilement d'un fournisseur particulier.

Les domaines concernés comprennent notamment :

- paiement ;
- stockage de fichiers ;
- email ;
- livraison / fulfillment.

Le besoin fonctionnel peut appartenir au Core alors que le fournisseur concret doit rester remplaçable.

## Configuration des fonctions optionnelles

Pour le Socle MVDW v1, les fonctions optionnelles sont configurées par boutique ou déploiement dans une configuration explicite et versionnée.

Aucune interface Medusa Admin d'activation ou de désactivation dynamique n'est à construire actuellement. Une administration dynamique pourra être étudiée plus tard si un besoin réel apparaît.

Le principe conceptuel est :

```text
features
├── wishlist
├── loyalty
├── returns
├── marketing
├── advancedSearch
├── recommendations
├── abandonedCart
└── multiVendor
```

Cette liste pourra évoluer pendant la conception. Aucun fichier de configuration n'est créé à ce stade : seul le principe est documenté.

## Signification de OFF

Une fonction optionnelle désactivée doit, selon sa nature :

- ne pas être proposée dans l'interface utilisateur ;
- ne pas exposer ses routes ou API propres lorsque cela est pertinent ;
- ne pas exécuter ses workflows, subscribers ou traitements spécifiques ;
- ne pas nécessiter son provider externe lorsqu'il est utilisé uniquement par cette fonction.

Les données historiques d'une fonction désactivée sont conservées par défaut. Désactiver une fonction ne signifie pas supprimer ses données ; une réactivation ultérieure doit rester possible sauf décision explicite de suppression ou de migration.

Tout le code d'une fonction OFF ne doit pas nécessairement être physiquement absent ou non chargé. Pour une petite fonction, il peut rester présent tant que la fonction est inaccessible, qu'aucune logique métier inutile n'est exécutée et qu'aucune dépendance externe inutile n'est imposée. Pour un module backend ou provider indépendant, le non-chargement ou le non-enregistrement est préférable lorsque cela reste simple.

## Séparation Features / Providers

Les features représentent des capacités métier activables ou désactivables. Les providers fournissent une implémentation remplaçable d'une capacité du Core ou d'un module.

Exemples :

- paiement : capacité Core ; Stripe : provider actuel ;
- fichiers et médias : capacité Core ; Cloudflare R2 : stockage/provider cible ;
- email et notifications : capacité nécessaire selon les fonctions utilisées ; provider email concret : choix remplaçable ;
- livraison et Fulfillment : capacité Core ; provider transport : implémentation remplaçable.

## Classification actuelle

### Core obligatoire

- catalogue ;
- `Product` / `ProductVariant` ;
- `Pricing` ;
- `Inventory` / `StockLocation` ;
- `Customer` / Auth ;
- `Cart` ;
- checkout ;
- `Payment` ;
- `Order` ;
- Shipping / Fulfillment ;
- fichiers / médias ;
- administration.

### Modules / fonctions optionnelles

- wishlist ;
- fidélité ;
- retours / RMA storefront ;
- newsletter / marketing ;
- recherche avancée ;
- recommandations ;
- panier abandonné ;
- multi-vendeur futur.

## Wishlist

La Wishlist F-17 est une fonction optionnelle MVDW persistante liée au `Customer`, avec PostgreSQL et Medusa comme source de vérité.

Elle ne doit plus reposer sur `localStorage` ou Firestore pour stocker la vérité métier.

### Principe métier : une liste libre, pas un ensemble dédupliqué

La Wishlist est volontairement une liste librement gérée par l'utilisateur.

Un même Product peut apparaître plusieurs fois.

Une même ProductVariant peut apparaître plusieurs fois.

Des lignes génériques identiques peuvent également coexister.

Exemple valide :

```text
Hoodie
Hoodie
Hoodie — Gris / M
Hoodie — Gris / M
Hoodie — Noir / L
```

Cette règle permet notamment à l'utilisateur de conserver deux intentions différentes pour une même variante, par exemple en acheter une aujourd'hui et en garder une autre dans sa Wishlist pour un achat prévu plus tard.

Il ne faut donc imposer aucune unicité métier sur `product_id`, `variant_id` ou leur combinaison.

Chaque ligne est indépendante et son identité métier est portée par son propre `wishlist_item.id`.

### Structure d'un WishlistItem

Un WishlistItem peut contenir :

- `product_id` : Product Medusa concerné ;
- `variant_id` : référence optionnelle vers une ProductVariant complète ;
- `selected_options` : sélection partielle optionnelle stockée en JSON ;
- l'identifiant propre de la ligne `wishlist_item.id`.

Le prix, le titre, l'image, le stock et les autres données catalogue ne doivent pas être dupliqués dans la Wishlist. Ils restent dérivés du catalogue Medusa.

### Trois états fonctionnels possibles

#### 1. Ligne générique

Aucun choix utilisateur significatif n'a été enregistré.

```text
variant_id = null
selected_options = null
```

Exemple :

```text
Shoreline Coach Jacket
[ Choisir les options ]
```

La carte utilise la présentation par défaut du Product.

#### 2. Ligne avec sélection partielle

L'utilisateur a exprimé une préférence, mais pas suffisamment pour résoudre une ProductVariant complète.

Exemple :

```text
Couleur = Noir
Taille = non choisie
```

Stockage conceptuel :

```json
{
  "variant_id": null,
  "selected_options": {
    "option_couleur_medusa": "Noir"
  }
}
```

`selected_options` reste générique : il mappe un identifiant de `ProductOption` Medusa vers la valeur choisie. Il ne doit pas être limité à la couleur ; d'autres options comme matière, finition ou longueur pourraient utiliser le même mécanisme.

Cette sélection partielle est persistante : elle doit survivre au reload et être restaurée lors du retour sur la fiche produit.

#### 3. Ligne avec ProductVariant complète

Lorsque toutes les options nécessaires permettent de déterminer une ProductVariant :

```text
variant_id = <id ProductVariant>
selected_options = null
```

La ProductVariant devient alors la représentation canonique de la sélection.

### Image d'une ligne Wishlist

Aucune URL d'image ne doit être copiée dans WishlistItem.

L'image est dérivée du catalogue au moment de la lecture :

1. variante complète : utiliser la présentation correspondant à la ProductVariant ;
2. sélection partielle contenant une couleur : utiliser `mediaByColor` pour cette couleur ;
3. aucune sélection : utiliser la présentation par défaut du Product ;
4. fallback : image principale du Product.

Exemple :

- Bleu est la couleur par défaut ;
- l'utilisateur clique explicitement sur Noir sans choisir de taille ;
- la Wishlist doit afficher l'image Noir ;
- après reload, l'image Noir doit rester ;
- `Choisir les options` doit rouvrir la fiche sur Noir, avec la taille toujours non sélectionnée.

### Restauration d'une sélection sur la fiche produit

Lorsqu'une fiche est ouverte depuis la Wishlist, le contexte doit rester attaché à la ligne précise grâce à `wishlistItemId`.

Le navigateur ne doit pas transporter la sélection métier complète dans l'URL comme source de vérité.

Le serveur relit le WishlistItem autorisé puis restaure :

- l'état par défaut pour une ligne générique ;
- les `selected_options` pour une sélection partielle ;
- la ProductVariant exacte pour une ligne complète.

Une valeur restaurée peut être appliquée avec un état équivalent à `explicit: false`.

Cela signifie uniquement :

> cette valeur vient d'être restaurée automatiquement depuis la Wishlist pendant cette visite.

Cela ne signifie pas que l'utilisateur ne l'avait jamais choisie.

Exemple :

1. l'utilisateur choisit Noir ;
2. Noir est sauvegardé dans `selected_options` ;
3. plus tard, la fiche est rouverte depuis cette ligne ;
4. Noir est restauré automatiquement ;
5. si l'utilisateur ne change rien et clique `Ajouter à la Wishlist`, le message est `Produit déjà en Wishlist.` ;
6. s'il clique Bleu puis sauvegarde, la ligne est mise à jour et le message devient `Produit mis à jour.`.

La comparaison doit donc porter sur **l'état enregistré d'origine** et **l'état courant**, pas uniquement sur le fait qu'un bouton a été cliqué pendant la visite courante.

### Parcours depuis une fiche produit ouverte normalement

Une fiche ouverte depuis le catalogue, la recherche, les recommandations ou une navigation normale n'est rattachée à aucune ligne Wishlist précise.

Dans ce contexte :

- `Ajouter à la Wishlist` crée toujours un nouveau WishlistItem, même si un Product ou une ProductVariant identique existe déjà ;
- `Ajouter au panier` n'efface aucune ligne Wishlist.

Cette règle évite de supprimer arbitrairement une ligne lorsqu'il existe plusieurs doublons volontaires.

### Parcours depuis une ligne générique ou partielle

Une ligne sans ProductVariant complète affiche `Choisir les options`.

Pour une ligne générique :

- image, nom et description ne sont pas des liens de navigation actifs ;
- seul `Choisir les options` ouvre la fiche.

Pour une ligne partielle :

- le même principe s'applique tant qu'aucune ProductVariant complète n'existe ;
- la fiche restaure les options mémorisées.

Une ligne générique ou partielle ne peut pas être ajoutée directement au Cart.

Depuis la fiche ouverte avec son `wishlistItemId` :

- `Ajouter au panier` ajoute la variante courante si elle est devenue complète puis supprime uniquement cette ligne Wishlist après succès ;
- `Ajouter à la Wishlist` met à jour cette ligne si son état a changé ;
- si rien n'a changé, aucune nouvelle ligne n'est créée et le message est `Produit déjà en Wishlist.` ;
- si l'état a changé, le message est `Produit mis à jour.`.

### Parcours depuis une ligne avec variante

Pour une ligne portant une ProductVariant :

- image, nom et description sont cliquables ;
- la fiche s'ouvre sur la variante exacte de cette ligne ;
- `wishlistItemId` identifie la ligne d'origine.

Depuis cette fiche :

- `Ajouter au panier` supprime uniquement cette ligne après réussite de l'ajout Cart ;
- si l'utilisateur conserve la même variante puis clique `Ajouter à la Wishlist`, rien n'est dupliqué et le message est `Produit déjà en Wishlist.` ;
- s'il change de variante puis clique `Ajouter à la Wishlist`, seule cette ligne est mise à jour et le message est `Produit mis à jour.` ;
- si une autre ligne possède déjà la même variante, ce doublon reste autorisé.

### Suppression et sécurité

Toute suppression ou mise à jour ciblée doit utiliser le `wishlist_item.id` de la ligne concernée.

Le backend doit vérifier :

- le Customer authentifié ;
- la Wishlist appartenant à ce Customer ;
- le WishlistItem appartenant à cette Wishlist ;
- la cohérence du Product ;
- la cohérence éventuelle de la ProductVariant ;
- la validité des `selected_options`.

Un Customer ne doit jamais pouvoir lire, modifier, supprimer ou transférer une ligne Wishlist appartenant à un autre Customer.

Lorsqu'une ligne est transférée vers le Cart :

- la suppression intervient uniquement après succès de l'ajout Cart ;
- en cas d'échec Cart, la ligne Wishlist reste intacte.

### Validation de `selected_options`

Le backend ne doit pas accepter aveuglément le JSON fourni par le navigateur.

Pour chaque paire `ProductOption.id → valeur` :

- l'option doit appartenir au Product ;
- la valeur doit exister réellement pour cette option ;
- une sélection incohérente doit être refusée explicitement.

### Feature flag

La Wishlist reste une fonction optionnelle configurée par boutique ou déploiement.

Lorsqu'elle est désactivée :

- son interface n'est pas proposée ;
- ses routes/workflows propres sont inactifs selon la configuration prévue ;
- les données existantes sont conservées pour permettre une réactivation ultérieure.

Cette conception ne doit introduire ni module `Vendor` ni dépendance à un vendeur, afin de rester compatible avec une évolution future de 1 à 3 vendeurs.

## Médias

La gestion des fichiers et médias appartient au Core, mais son fournisseur de stockage doit rester remplaçable.

La cible déjà décidée est :

```text
Medusa File Module
→ provider compatible S3
→ Cloudflare R2
```

L’ancien accès AWS S3 direct est legacy et doit disparaître lors de la migration correspondante. Le registre local `managed_media` permet le rattachement au périmètre de la boutique dès l’import, même sans produit associé (proposition Sol) ; F-19 et les contrôles de références restent obligatoires. En V2, droits effectifs R2 isolés par boutique, un préfixe seul ne suffit pas.

## Multi-vendeur comme capacité optionnelle future

La capacité optionnelle `multiVendor` demeure un repère conceptuel, pas une obligation de développer un moteur de marketplace ou une activation dynamique par simple paramètre. La V2 repose sur des déploiements distincts.

`multiVendor` est conceptuellement OFF aujourd'hui. Aucun module `Vendor` ne doit être créé maintenant.

Historiquement, cette option pouvait correspondre à une couche `Vendor` / `VendorAdmin` et ses workflows. La cible du 01/12/2026 est désormais l’ajout d’instances de boutique indépendantes et de la page commune ; aucun module Marketplace ni activation d’un panier partagé n’est prévu. Seller MVDW natif relève de la V1. L'ancien seller Firestore n'est pas une version du module multi-vendeur et ne doit jamais devenir une feature optionnelle du socle : il constitue une dette de migration destinée à disparaître.

## Principe d'architecture

À chaque décision technique importante, vérifier :

« Ce choix fonctionne-t-il aujourd’hui avec un vendeur tout en permettant de réutiliser le même cœur dans deux ou trois boutiques indépendantes demain ? »

Ne pas construire maintenant des fonctions marketplace qui ne sont pas nécessaires.

Ne pas non plus introduire d'hypothèses mono-vendeur artificielles dans le storefront, le serveur ou les modules personnalisés si Medusa possède déjà une abstraction plus générale.

Le principe général du socle est :

```text
Socle MVDW
+ configuration de la boutique
+ providers choisis
= boutique client
```

Le but est de conserver un socle simple et réutilisable. Il ne faut pas construire maintenant une plateforme générique de feature flags, un package indépendant pour chaque fonction, une administration dynamique des options ou des abstractions dont aucun projet actuel n'a besoin.

## État de la conception

Les sept jalons ci-dessous constituent l’historique des études ; le huitième jalon du 01/12/2026 précise la cible désormais retenue. La Feuille de route fait foi pour l’avancement opérationnel actuel.

Première décision validée :

- pas de Marketplace Module maintenant ;
- architecture Medusa native conservée ;
- compatibilité future 1 → 3 vendeurs à surveiller pendant toute la conception.

Première étude terminée et validée :

- périmètre : `Product`, `ProductVariant`, `InventoryItem`, `InventoryLevel`, `StockLocation` et `SalesChannel` ;
- statut : « Compatible avec préparation différée ciblée. »

Les conclusions permanentes et les points de vigilance de cette étude sont consignés dans la section « Catalogue / Variantes / Inventaire / Stock ».

Deuxième étude terminée et validée :

- périmètre : `Cart`, `Payment`, `Order` et `Fulfillment` ;
- statut : « Compatible avec préparation différée ciblée. »

Les conclusions permanentes, les hypothèses mono-vendeur et les décisions différées de cette étude sont consignées dans la section « Cart / Payment / Order / Fulfillment ».

Troisième étude terminée et validée :

- périmètre : `Customer`, Auth et Administration ;
- statut : « Compatible avec préparation différée ciblée. »

Les conclusions permanentes, le point de vigilance sécurité et les décisions différées de cette étude sont consignés dans la section « Customer / Auth / Administration ».

Quatrième étude terminée et validée :

- périmètre : `Core`, modules, providers et fonctions activables ;
- statut : « Principes d'architecture validés. »

Les décisions de configuration, de désactivation et de séparation entre features et providers sont consignées dans les sections correspondantes.

Cinquième étude consolidée et validée :

- périmètre : authentification Customer, persistance de session, login/logout et séparation panier invité / panier Customer ;
- statut : « Règles fonctionnelles et de sécurité validées. »

Les principes permanents de restauration de session, de validation du jeton Medusa, de panier invité prouvé côté serveur et d'absence de fusion automatique au login sont consignés dans les sections « Customer / Auth / Administration » et « Cart / Payment / Order / Fulfillment ».

Sixième étude consolidée et validée :

- périmètre : F-17 Wishlist persistante ;
- statut : « Modèle métier consolidé. »

La Wishlist supporte désormais les doublons volontaires, les lignes génériques, les sélections partielles via `selected_options`, les ProductVariant complètes et les actions ciblées par `wishlist_item.id`.

Septième jalon documenté (Phase A, 30/10/2026) :

- périmètre : contrôle du stock aux étapes sensibles, Checkout invité protégé et fondation interne des accès/sessions aux Orders invitées ;
- statut : « Implémentation interne et tests ciblés validés ; paiement et consultation publique invités non activés ».

Les limites et mécanismes de protection sont consignés dans les sections « Catalogue / Variantes / Inventaire / Stock » et « Cart / Payment / Order / Fulfillment ». Les règles permanentes sont consignées dans la section « Wishlist ».


Huitième jalon de conception (01/12/2026) : architecture B validée, Customers indépendants et identifiant Seller dédié validés ; Seller MVDW natif, code commun, feuille de route multivendeur distincte. Modèle simplifié d’appartenance par boutique recommandé par Sol et ChatGPT, à confirmer explicitement avant implémentation ; aucun test ni développement nouveau. Les conclusions historiques des études précédentes restent conservées.

Neuvième jalon de conception (03/12/2026) : documentation consolidée après validation utilisateur. B reste la référence ; B+ est conservée comme variante d’exploitation future ; A n’est pas supprimée de l’historique mais ne guide plus la feuille de route. Le formulaire Seller reste l’interface métier prévue, Medusa Admin n’étant pas l’outil imposé au commerçant. La distinction remise/commission et la stratégie d’évolution autour des SKU sont désormais explicitées dans ce socle pour éviter les confusions lors de B-01, B-03, B-05, B-06, V2-02 et V2-07.
