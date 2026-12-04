# B-01-CONCEPTION-MULTIBOUTIQUE-08 — Rapport de concertation

**La feuille de route rédigée par Astra décrit l’architecture B.** Le rapport #177 exprimait une préférence pour des déploiements séparés. La feuille de route #179 a traduit cette orientation en actions précises, notamment une instance Express, une instance Medusa, une base PostgreSQL et un rôle SQL propres à chaque boutique. La mission actuelle rouvre le choix de la cible V2. B reste la référence documentaire à laquelle comparer A. [Rapport #177](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/177#issuecomment-7313188226) · [Rédaction #179](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/179)

**Je recommande la stratégie intermédiaire.** Dès la V1, donner une identité stable à l’entreprise, rattacher le gestionnaire et les produits gérables à cette entreprise, puis utiliser les relations natives Medusa pour retrouver variantes et stocks. Rattacher séparément les objets qui peuvent exister sans produit, notamment les tags préparés, les médias en attente et les imports. Cela donne au formulaire et au CSV la même règle d’autorisation en A comme en B.

**La principale limite de cette préparation concerne les Customers.** Dans Medusa 2.19.0, permettre à une même adresse e-mail de détenir deux comptes réellement indépendants dans une base commune touche à la fois le modèle Customer et l’authentification. Un lien Produit–Entreprise ou un préfixe de SKU ne résout ni cette difficulté ni l’isolation des API publiques et des paniers. Je garderais donc **A comme option conditionnelle**. Son intérêt économique devra couvrir le développement et l’exploitation de ces mécanismes. B offre une voie plus directe si l’indépendance des commerçants prime.

## 1. Architectures A et B

**Architecture A — deux magasins utilisent la même application e-commerce.**

```mermaid
flowchart TB
    H["Page d’accueil commune"] --> S1["Storefront du magasin 1"]
    H --> S2["Storefront du magasin 2"]
    S1 --> E["1 instance Express commune"]
    S2 --> E
    E --> M["1 instance Medusa commune"]
    M --> D[("1 base dans 1 serveur PostgreSQL")]
    D --- I["Données des deux entreprises<br/>Séparation à assurer dans les accès et traitements"]
```

**Architecture B — le même code est déployé pour chaque magasin.**

```mermaid
flowchart TB
    H["Page d’accueil commune"] --> S1["Storefront du magasin 1"]
    H --> S2["Storefront du magasin 2"]
    S1 --> E1["Express 1"] --> M1["Medusa 1"] --> D1[("Base 1 · rôle SQL 1")]
    S2 --> E2["Express 2"] --> M2["Medusa 2"] --> D2[("Base 2 · rôle SQL 2")]
    D1 --- P["Un serveur PostgreSQL managé peut héberger les deux bases"]
    D2 --- P
```

Pour trois magasins, A ajoute un storefront et un contexte commercial dans l’application commune. B ajoute un troisième déploiement Express/Medusa et une troisième base. Dans les deux cas, la page commune peut présenter une sélection de produits publiés et des liens, sans disposer d’accès aux Customers, aux stocks privés ou aux commandes.

| Configuration de référence | A, 2 magasins | A, 3 magasins | B, 2 magasins | B, 3 magasins |
| --- | ---: | ---: | ---: | ---: |
| Sources MVDW / pages d’accueil communes | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| Storefronts commerciaux | 2 | 3 | 2 | 3 |
| Instances Express | 1 | 1 | 2 | 3 |
| Instances Medusa | 1 | 1 | 2 | 3 |
| Processus applicatifs de référence, un Express et un Medusa en mode `shared` par déploiement | 2 | 2 | 4 | 6 |
| Services applicatifs PaaS si chaque processus précédent est déployé séparément | 2 | 2 | 4 | 6 |
| Services workers supplémentaires en mode `shared` | 0 | 0 | 0 | 0 |
| Bases PostgreSQL | 1 | 1 | 2 | 3 |
| Instances serveur PostgreSQL managées | 1 | 1 | 1 à 2 | 1 à 3 |
| Machines physiques ou virtuelles sous-jacentes | Selon l’hébergeur | Selon l’hébergeur | Selon l’hébergeur | Selon l’hébergeur |

Le mode `shared` regroupe le traitement HTTP et les tâches de fond Medusa dans le processus considéré. Si les imports ralentissent les achats, un worker séparé ajoute un processus et généralement un service facturé. En B, chaque worker doit travailler dans le contexte de sa boutique. Les nombres du tableau supposent une seule réplique, hors page commune éventuellement hébergée à part. Les conteneurs Docker locaux ne déterminent ni le nombre de machines ni le nombre d’unités facturées en production. Le fichier Compose déclare bien PostgreSQL, Medusa et les deux variantes de service Express `server-dev` et `server-prod`. Il ne permet pas à lui seul d’affirmer quels conteneurs tournent à un instant donné. [Configuration Compose](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/compose.yaml:55>)

**Deux configurations intermédiaires méritent une réponse distincte.**

- **Un Express commun devant plusieurs Medusa** est réalisable en principe. Express doit associer chaque origine autorisée à une configuration fixe comprenant le backend, la clé publique, les cookies et les adresses de retour. Toute configuration absente doit fermer l’accès. Cela économiserait un service Express pour deux boutiques, deux pour trois, avec un domaine de panne commun et une responsabilité supplémentaire sur le routage des sessions. C’est une variante à examiner si son économie mesurée le justifie.
- **Un Medusa commun qui choisirait une base par requête** n’est pas une capacité démontrée du projet. Le backend configure une seule `databaseUrl`. Le routage devrait aussi fonctionner pour les migrations, événements, workers et reprises qui ne disposent d’aucune requête HTTP. Je l’écarterais du plan de préparation V1. La mutualisation du **serveur PostgreSQL** entre plusieurs Medusa offre déjà une économie concrète avec des frontières plus simples. [Configuration Medusa](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/medusa/apps/backend/medusa-config.ts:7>)

## 2. Hébergement managé, coûts et exploitation

Render documente la création de plusieurs bases logiques dans une même instance PostgreSQL. **B avec PostgreSQL mutualisé est donc une option commerciale concrète.** Pour l’utiliser, MVDW devra provisionner un rôle applicatif par boutique, limiter ses droits de connexion et ses privilèges sur les objets, séparer les identifiants de maintenance et valider les accès effectifs. Les boutiques partageront la capacité, les connexions disponibles, les incidents et les opérations sur l’instance serveur. [Render, bases multiples](https://render.com/docs/postgresql-creating-connecting)

### Scénario de comparaison au 2 décembre 2026

Hypothèse illustrative en dollars US par mois de fonctionnement continu, avec **7 $ pour Express**, **25 $ pour Medusa en mode `shared`** et **40 $ de calcul pour une instance PostgreSQL de 1 CPU et 2 Go**. Garder les mêmes tailles rend visible le coût de duplication. La puissance requise pour les charges cumulées de plusieurs boutiques reste inconnue. [Tarifs Render](https://render.com/pricing) · [Unités de calcul Render](https://render.com/docs/compute-plans) · [Exemple officiel de calcul PostgreSQL et de stockage facturé séparément](https://render.com/articles/how-do-i-fail-over-to-another-region-if-one-goes-down)

| Calcul mensuel illustratif | 2 magasins | 3 magasins |
| --- | ---: | ---: |
| **A**, Express, Medusa et PostgreSQL communs | 7 + 25 + 40 = **72 $** | **72 $** |
| **B**, applications distinctes, serveur PostgreSQL mutualisé | 2 × 32 + 40 = **104 $** | 3 × 32 + 40 = **136 $** |
| **B**, applications et serveurs PostgreSQL distincts | 2 × 72 = **144 $** | 3 × 72 = **216 $** |
| Variante, Express commun, Medusa distincts et serveur PostgreSQL mutualisé | 7 + 2 × 25 + 40 = **97 $** | 7 + 3 × 25 + 40 = **122 $** |

Dans cet exemple, **B avec PostgreSQL mutualisé coûte 384 $ de calcul supplémentaires par an pour deux magasins, ou 768 $ pour trois**, par rapport à A. C’est un seuil commercial exploitable. Pour justifier A par le coût, il faut comparer cette économie au temps de conception, de maintenance et de restauration sélective qu’ajoute la base commune. Une hausse de capacité nécessaire à A réduit l’écart. Une exigence d’instances PostgreSQL distinctes en B l’augmente.

Ces sous-totaux excluent stockage PostgreSQL, workspace, haute disponibilité, Redis, worker dédié, page commune, domaines, transfert facturable, médias, observabilité supplémentaire, frais Stripe, taxes et travail MVDW. Le stockage R2 Standard est affiché à **0,015 $/Go-mois**, auquel s’ajoutent les opérations après les franchises applicables. Séparer les buckets ne duplique pas le volume des images. Pour chaque future offre client, il faudra préciser volume, trafic, durée de restauration acceptable et responsabilité opérationnelle. [Tarification Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) · [Tarification Render](https://render.com/pricing)

| Sujet | Conséquence pratique |
| --- | --- |
| **Storefront et page commune** | L’Express actuel exécute des routes, gère les sessions et relaie des appels. Il nécessite un service applicatif. La référence historique au Static Site convient à une page commune purement publique ou à des fichiers statiques. |
| **Redis et workers** | Introduire Redis lorsque les modules de production retenus le nécessitent. En B, un Redis partagé demande une séparation effective des accès, files, événements, verrous et caches, avec des politiques de persistance et d’éviction compatibles. Des préfixes seuls laissent subsister un risque opérationnel. Si l’offre ne fournit pas les droits requis, prévoir des services distincts ou conserver un déploiement sans cette mutualisation. [Render Key Value](https://render.com/docs/key-value) |
| **Médias** | En B, bucket et jeton serveur limités à chaque boutique offrent une frontière simple. En A, il faut aussi sélectionner le bon contexte de stockage côté serveur et contrôler toute écriture ou suppression. Le nom du fichier et le préfixe de sa clé restent des conventions. [Droits des jetons R2](https://developers.cloudflare.com/r2/api/tokens/) |
| **Sauvegarde et restauration** | Render restaure le PITR vers une nouvelle instance. En B mutualisé, on peut récupérer la base de la boutique concernée depuis cette copie et préserver l’état courant des voisines. En A, restaurer un seul commerçant oblige à sélectionner un ensemble cohérent de lignes et de relations. Dans les deux cas, les objets R2 et les événements de paiement survenus depuis la sauvegarde demandent un rapprochement. [Sauvegardes et récupération Render](https://render.com/docs/postgresql-backups) |
| **Mises à jour et supervision** | En B, publier une version commune, migrer chaque base avec suivi de version et déployer progressivement. Une boutique peut rester temporairement sur la version antérieure si les contrats de compatibilité le permettent. En A, une migration dessert tout le monde et son échec également. Les alertes doivent identifier la boutique et l’opération sans exposer de secrets. |
| **Départ d’un commerçant** | En B, exporter la base et les objets de la boutique, révoquer les accès et traiter séparément les historiques à conserver. En A, prévoir l’export et le retrait par entreprise, y compris les identités d’authentification et les objets orphelins. Une suppression par adresse e-mail pourrait affecter le compte du même acheteur ailleurs. |
| **Responsabilités MVDW** | Le PaaS et PostgreSQL managé délèguent l’exploitation du système et des mécanismes de sauvegarde selon l’offre. MVDW conserve les migrations, les droits, la rotation des secrets, les déploiements, la cohérence des restaurations, les incidents applicatifs et la procédure de départ. Un VPS auto-administré déplacerait vers MVDW les mises à jour système, la supervision et la reprise de l’hôte. |

Je retiendrais **Render comme référence de calcul**, sans arrêter l’hébergeur définitif. Scalingo ou une combinaison Scaleway/Clever Cloud méritent un devis si une contrainte de localisation, de restauration ou de contrat apparaît. Le tarif d’un serveur partagé ne suffit pas à comparer ces offres. Il faut obtenir pour chacune la granularité réelle de facturation, de délégation des droits et de restauration.

## 3. Ce que montrent les projets déjà étudiés

Les rapports #176 et #177 permettent de réutiliser les observations déjà acquises sans refaire l’audit des projets. **La pratique récurrente dans les deux familles examinées qui mutualisent Medusa est de représenter explicitement le périmètre commercial et de filtrer les opérations côté serveur.** Les sources ne permettent pas d’en déduire une convention dominante pour les préfixes SKU, les paniers simultanés ou des comptes `emailpass` indépendants par commerçant. [Étude #176](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/176) · [Étude #177](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/177#issuecomment-7313188226)

| Référence | Enseignement applicable à MVDW |
| --- | --- |
| **MercurJS et Bazaar Commerce** | Mercur distingue vendeur, membre et association entre eux. Ses Offers et commandes séparées servent un besoin de marketplace plus large. Bazaar dérive de Mercur et fournit une piste pour le CSV. Le rapport #176 relève des réserves sur les tests CSV. Mercur 2.4.1 étudié est MIT et demande une version Medusa supérieure à 2.19.0. Bazaar étudié épingle Medusa 2.18.0, avec du code Apache-2.0 et des composants hérités MIT. Ce sont deux produits apparentés. [Mercur](https://github.com/mercurjs/mercur/blob/v2.4.1/packages/core/package.json) · [Bazaar](https://github.com/Cubitrek/bazaar-commerce/blob/e02290edae744f4c8322eb8adc6caf405f305a23/NOTICE) |
| **Tech-Labi, DrunkOldDog et Medusa 2 Marketplace Demo** | Tech-Labi montre un contexte boutique, des liens et des contrôles serveur. C’est la référence la plus proche pour raisonner sur A. Son filtre de liste ne démontre pas à lui seul le comportement de toutes les mutations. La version étudiée demande Medusa `^2.22.0`, modifie l’Admin et relève d’Apache-2.0. Le fork et la démo constituent des variantes de cette famille. [Contexte boutique](https://github.com/Tech-Labi/medusa-marketplace-plugin/blob/dev/src/api/middlewares/register-current-store.ts) · [Contrôle des commandes](https://github.com/Tech-Labi/medusa-marketplace-plugin/blob/dev/src/api/middlewares/validate-order-in-current-store.ts) |
| **Rigby et Pinwheel** | Rigby montre la possibilité d’un filtrage PostgreSQL par ligne, avec propagation de contexte et adaptations du framework. Il reste à traiter identités, contraintes uniques, tâches asynchrones et stockage. Pinwheel décrit plusieurs marques partageant entrepôt et exploitation, situation plus favorable à la mutualisation que celle de commerçants indépendants. [Tutoriel Rigby](https://www.rigbyjs.com/blog/multi-tenancy-in-medusa) · [Cas Pinwheel](https://www.pinwheelagency.co.uk/blog/building-multi-tenant-headless-ecommerce-medusa-js) |
| **Vendora, Pevey Access et Medusa Permissions** | Vendora illustre des parcours Connect sur une autre pile technique. Pevey traite les permissions Admin. Medusa Permissions apporte des contrôles d’action, auxquels il faudrait ajouter les contrôles d’appartenance. #177 n’a pas établi la licence de Pevey ou de Vendora pour une intégration. Le paquet Medusa Permissions étudié est MIT, avec une différence de version UI. [Vendora](https://github.com/kachicelestine/multi-tenant-ecommerce/blob/main/package.json) · [Pevey](https://pevey.com/medusa-plugin-access/) · [Medusa Permissions](https://github.com/tax1driver/medusa-permissions/blob/master/package.json) |

**Recommandation de réutilisation** — conserver les workflows natifs Medusa et les opérations déjà acquises de F-14/F-19. S’inspirer de la distinction entreprise/gestionnaire et des contrôles de périmètre observés. Je ne recommande l’intégration d’aucun des plugins étudiés en V1. Pour le CSV, évaluer un éventuel composant isolé de Bazaar seulement si les capacités déjà disponibles ne couvrent pas le besoin concret.

## 4. Entreprise, gestionnaire et propriété des ressources

| Modèle | Appréciation |
| --- | --- |
| **Identifiant d’entreprise sur chaque ligne** | Lisible en première approche, mais multiplie les valeurs à maintenir pour produit, variante, inventaire et niveau de stock. Une incohérence entre deux valeurs devient un nouveau cas métier et de sécurité. Ce modèle ajoute beaucoup de travail dès la V1. |
| **Propriétaire explicite pour certaines ressources, relations natives pour les autres** | **Recommandé.** Fonctionne en B et prépare les points d’entrée de A. Les liens explicites vont là où l’objet a une existence autonome, où l’historique doit survivre, ou là où le serveur doit prendre une décision d’autorisation. |
| **Appartenance déduite exclusivement de la base** | Solution cohérente en B pour les ressources locales. En A, plusieurs entreprises utilisent la même base. Il faudrait alors introduire les liens, retrouver les objets orphelins et revoir les opérations dont le périmètre serait implicite. |

### Modèle minimal proposé

| Ressource | Proposition |
| --- | --- |
| **Entreprise et gestionnaire** | Identité commerciale stable en PostgreSQL. Un lien vers le gestionnaire authentifié et son statut. Compte précréé par le propriétaire avec identifiant Seller dédié et mot de passe, un gestionnaire actif en V1, limite contractuelle. Lors d’un remplacement, révoquer les sessions et confirmations en attente de l’ancien gestionnaire. L’entreprise et ses biens gardent leur identité. |
| **Produit** | Lien explicite entre entreprise et produit gérable, de préférence par une association du domaine Seller utilisant l’identifiant natif `Product`. Une seule entreprise propriétaire dans le périmètre actuel. Rattacher les 30 produits F-14 désignés. Éviter d’attribuer automatiquement tout produit présent en base. |
| **Variante et SKU** | Retrouver l’entreprise depuis le produit parent. Contrôler cette relation pour les listes, les accès directs, les modifications et les suppressions. Le SKU sert à sélectionner la variante qui mène au bon produit. |
| **Article et niveau d’inventaire** | Pour les fiches Seller V1, exiger un lien d’inventaire non ambigu et un emplacement autorisé. Refuser une écriture qui toucherait un article partagé avec un produit hors périmètre. Un lien Entreprise–InventoryItem devient utile si des articles existent sans produit, sont administrés directement ou peuvent être partagés. Avec des stocks indépendants en A, deux commerçants revendant le même article fournisseur doivent disposer de stocks commerciaux distincts. |
| **Tags** | La liste préparée appartient à l’entreprise et persiste même lorsqu’aucun produit n’utilise un tag. Les associations produit–tag restent natives. Si deux entreprises utilisent le mot « coton », le retrait du mot de la liste de l’une doit préserver l’autre liste et ses associations. |
| **Médias** | Établir le propriétaire dès l’entrée dans le registre `managed_media`, y compris au statut `pending`. Une référence d’entreprise sur le média géré, ou une association équivalente, est justifiée pour A. Conserver les liens produit/image et les contrôles F-19. Un média partagé exige des règles de référence avant suppression. Pour la V1, limiter les réutilisations au périmètre gérable suffit. |
| **Import CSV** | Le dossier d’import porte l’entreprise, l’auteur, le contenu analysé et l’état d’exécution. La confirmation vérifie la session courante, le droit, le contenu et l’état des ressources. Le bilan reste consultable selon les droits de l’entreprise après remplacement du gestionnaire. |
| **Commandes et paiements** | Conserver une attribution commerciale historique indépendante du gestionnaire, du SKU courant et de la survie du produit. En B, la base situe la boutique tant qu’elle reste en place. Lors d’un export ou d’une consolidation, une identité commerciale explicite conserve cette information. La création de cette trace sur le parcours de paiement doit intervenir au moment où elle devient nécessaire, avec le travail C/V2 correspondant. |

**Divergence avec Sol.** La propriété par base est suffisante pour plusieurs besoins de B. Comme principe unique de la V1, elle reporte trop de décisions sur A. **Divergence avec une lecture extensive des premières feuilles de route.** Un contrôle de propriété sur la variante ou le stock ne nécessite pas automatiquement une colonne propriétaire sur ces objets. L’identité de l’entreprise et la chaîne de relations contrôlée suffisent dans les cas simples.

## 5. SKU, références fournisseur et URL

Medusa 2.19.0 impose des contraintes d’unicité qui concernent les SKU des variantes, ceux des articles d’inventaire et les `handle` produits. La base dédiée de B permet à deux magasins de réutiliser les mêmes valeurs. Une base commune impose un traitement de collision avant import ou regroupement. Le contrôle doit aussi couvrir l’article d’inventaire, car résoudre seulement le SKU de variante laisse subsister une deuxième collision possible. [Constats de version du rapport #177](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/177#issuecomment-7313188226)

Je recommande de distinguer **l’identifiant technique Medusa**, **la référence de variante utilisée par le vendeur** et, si elle existe, **la référence originale du fournisseur**. Cette dernière peut être identique chez deux fournisseurs ou désigner une gamme entière. Elle ne constitue une clé de mise à jour qu’après rapprochement vers une variante unique dans l’entreprise concernée.

- **En V1**, garder les SKU et liens des 30 produits existants. La liste déroulante et le CSV utilisent la référence connue du commerçant. Toutes les recherches sont bornées à son entreprise. Les identifiants Medusa servent aux associations et écritures.
- **Pour A**, le préfixe proposé par l’utilisateur est une solution viable pour fabriquer un SKU interne unique. Employer un code boutique stable et réservé, indépendant du nom commercial, une règle d’encodage sans ambiguïté et un contrôle d’unicité final. Le serveur peut fabriquer cette valeur et conserver la référence d’origine. Un identifiant interne généré accompagné d’une correspondance commerciale fournit une autre solution lorsque les références fournisseurs sont instables.
- **Pour B**, chaque magasin peut continuer d’utiliser ses SKU. Une fusion ultérieure de bases nécessiterait de résoudre les collisions et de conserver une correspondance des anciennes références. Le préfixage dès aujourd’hui simplifierait une partie de cette opération, au prix d’un changement immédiat des listes, exports et rapprochements. **Je recommande de concevoir la correspondance maintenant et de différer le préfixage systématique.**
- **Pour les URL**, deux boutiques sur des origines distinctes peuvent publier le même chemin. En A, si le `handle` natif doit rester unique, séparer le segment public local de la valeur interne qualifiée, ou accepter des handles internes uniques avec un routage public stable. Préserver les anciennes URL lors d’une migration. Un préfixe SKU ne règle pas cette question.
- **Pour GTIN/EAN, lecteurs et ERP**, conserver les références externes dans leurs champs ou correspondances propres. Deux revendeurs peuvent vendre le même article identifié par un même GTIN. Le préfixer comme un SKU interne détruirait sa signification pour le lecteur. Les connecteurs et la prise en charge des lecteurs peuvent attendre.

## 6. Identités Customer, paniers et contexte boutique

**B satisfait le besoin de comptes indépendants avec le moins d’adaptations.** Chaque Medusa possède ses données Customer et Auth. Une même adresse peut correspondre à deux comptes, deux secrets et deux historiques. Chaque boutique doit néanmoins isoler ses cookies, ses secrets et ses preuves invitées. Le départ d’un magasin se traite dans son périmètre, en distinguant retrait des profils et conservation des historiques nécessaires.

**En A, il existe deux obstacles distincts confirmés dans la version installée.** Le modèle Customer comporte un index unique sur `(email, has_account)` pour les lignes actives. Le modèle d’identité du provider impose l’unicité de `(entity_id, provider)`. Qualifier uniquement la connexion par boutique laisserait la collision Customer. Modifier uniquement le profil laisserait la collision d’identité. [Modèle Customer installé](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/medusa/node_modules/@medusajs/customer/dist/models/customer.js:33>) · [Modèle ProviderIdentity installé](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web\Ecom_Part_1-2-3-4\ecom-modern-dockerise\medusa\node_modules\@medusajs\auth\dist\models\provider-identity.js:21>)

**Solution envisageable pour A.** Introduire un espace d’identité par entreprise avec une correspondance unique `(entreprise, e-mail normalisé)` vers une identité Auth et un Customer distincts. Il faudrait soit adapter le modèle d’unicité et le provider, soit employer des identifiants internes qualifiés derrière une couche qui conserve l’adresse réelle de contact. Cette seconde option affecte les workflows qui lisent directement `customer.email`, notamment notifications, récupération de compte, administration et checkout. Un compte Customer global avec plusieurs profils commerciaux ne satisfait pas votre exigence de secrets et de suppression indépendants. **La faisabilité complète de A reste non validée à l’exécution.** Avant d’engager A en V2, une preuve ciblée devra couvrir inscription, connexion, réinitialisation et retrait du compte d’une boutique tout en maintenant l’autre compte. Aucune modification du Customer V1 n’est nécessaire aujourd’hui pour conserver cette piste.

**Contexte serveur commun recommandé.** En V1, la configuration serveur identifie l’unique entreprise. En B, chaque déploiement fournit sa configuration. En A, associer une origine autorisée à une entreprise dans une configuration contrôlée. Un en-tête libre, une valeur `company_id` du navigateur, un SKU ou un identifiant de panier ne donne aucun droit. Le backend doit retrouver et confronter le contexte de l’opération avec l’identité Seller, Customer ou invitée. Les routes Medusa accessibles directement doivent appliquer la même frontière. Les travaux asynchrones transportent un contexte validé et conservé avec l’opération.

| Parcours | Traitement à préserver ou à préparer |
| --- | --- |
| Deux magasins dans deux onglets du même navigateur | Origines distinctes recommandées pour réduire les collisions de stockage. Cookies limités à l’hôte. En A sur origine commune, nommer et résoudre chaque contexte de session et de panier par boutique devient nécessaire. Le « magasin courant » global écrasé par le dernier onglet serait incorrect. |
| Un navigateur par magasin, ou invité dans l’un et Customer dans l’autre | Chaque navigateur garde sa preuve invitée locale. Chaque session Customer agit pour sa boutique. Aucune synchronisation du panier invité entre navigateurs n’est requise. |
| Retour dans un magasin | Restaurer le panier associé au bon Customer ou à la bonne preuve invitée. `medusa_cart_id` côté navigateur est un indice. Le serveur reste l’autorité. Avec un Customer effectivement distinct par boutique, `customer.metadata.active_cart_id` peut rester unique **par Customer**. |
| Ajout, connexion et inscription | Contrôler le panier, la variante et le contexte sur Express et Medusa. Maintenir AUTH-01 à la connexion et AUTH-02 à l’inscription, avec preuve invitée valide. Limiter la boutique dans toutes les lectures et écritures, pas seulement dans l’affichage du panier. |
| Commande et nettoyage | Effacer uniquement la référence du panier effectivement commandé. Le subscriber existant compare déjà l’identifiant actif au panier concerné. En phase D, conserver le nettoyage après sept jours depuis la dernière activité, hors commande ou paiement en cours. [Subscriber de fin de commande](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/medusa/apps/backend/src/subscribers/clear-active-cart-on-order-placed.ts:27>) |

Ces adaptations relèvent de la V2 lorsqu’une deuxième boutique existe. La préparation V1 consiste à porter le contexte dans les **nouvelles** opérations Seller et à préserver les mécanismes Customer, invité et checkout validés en phase A.

## 7. Administration Seller, CSV et médias

Le storefront JavaScript/Express et les pages Seller existantes restent la base visuelle. `/seller` accueille la connexion dédiée. L’accès personnel au catalogue requiert une session autorisée. Retirer le lien Seller de la navigation publique, protéger les URL directes et les fichiers HTML sensibles, et garder les privilèges Admin côté serveur. L’identifiant dédié est acquis. Le choix du mécanisme qui délivre et révoque la session reste une décision de conception B-01.

**Formulaire et CSV doivent appeler les mêmes opérations métier** pour sélectionner le produit autorisé, créer ou modifier une variante, appliquer prix et stock, associer un média et décider de la publication. Le formulaire conserve les brouillons privés, même avec le seul nom, l’édition du produit parent par SKU et la confirmation de suppression du produit et de ses variantes.

**Pour le CSV**, conserver un bouton sous « Ajouter un produit », un fichier, un modèle téléchargeable, un aperçu avant écriture métier et une confirmation unique. Le serveur rattache chaque action à l’entreprise du gestionnaire, y compris les recherches de SKU, d’articles d’inventaire, de tags et de médias. À la confirmation, il recontrôle les droits, le contenu et les valeurs pertinentes. Un aperçu périmé, une session révoquée ou un rapprochement ambigu bloque l’écriture concernée. Le stock est un total physique absolu, zéro est une valeur, une cellule vide conserve la valeur existante. Les réservations, les ventes concurrentes et les produits absents du fichier restent protégés. Le bilan distingue réussites, échecs et opérations à reprendre, sans double application. La limitation des mises à jour aux prix de base EUR et aux stocks est **une proposition à décider en B-09**.

**Pour les médias**, les images initiales peuvent provenir d’URL fournisseur. Conserver les protections de récupération, de redirection et de validation de fichier, le File Module, R2 et l’association fiable au produit et à la couleur. Enregistrer le média avec son entreprise avant qu’il soit lié à une fiche. La présence d’un objet dans R2 ou la connaissance de son URL ne donne aucun droit de suppression. F-19 documente une limite pour la suppression d’un produit entier. B-06 doit préserver les médias encore utilisés et traiter les références connues, sans présumer une purge complète déjà opérationnelle. [Infrastructure, limites F-19](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v13.md:494>)

## 8. Commandes, Stripe et attribution financière

**Je recommande la proposition d’attribution commerciale explicite de ChatGPT.** Le préfixe SKU peut aider un humain à identifier une référence. Il peut changer, le produit peut disparaître et le compte Stripe peut être remplacé. Pour toute opération financière, les références fiables sont l’entreprise, la commande, la tentative de paiement, l’environnement et le compte Stripe **effectivement utilisé**. Une commande reste associée à un commerçant, avec un paiement indépendant et des lignes identifiées par `variant_id`. Les besoins ne justifient ni panier mixte, ni commande parent, ni redistribution entre vendeurs.

- **V1 et C** — stabiliser l’identité commerciale et définir comment conserver l’attribution d’une commande lors de sa création ou de son export. Le code de suivi comporte déjà des références de compte Stripe et de commande. Examiner leur couverture au moment où le parcours concerné change. Une migration préventive des commandes ou une modification du checkout en B n’apporte pas de bénéfice établi. [Suivi de paiement](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/medusa/apps/backend/src/modules/payment-tracking/models/payment-case.ts:7>)
- **V2-02** — décider titulaire, bénéficiaire, responsabilités, frais et litiges, commission facultative, assiette, taxes, livraison, remises, arrondis et remboursement de la commission. **V2-02 précède V2-07. V2-03 et V2-04 peuvent progresser selon leurs propres dépendances.**
- **V2-07 et V2-08** — si Direct Charges est retenu, résoudre le compte connecté côté serveur, conserver son identifiant sur l’opération et le réutiliser pour lectures, rapprochements et remboursements. Vérifier la signature du webhook et le compte attendu, corréler panier, session Stripe, collection, session Medusa, montant et devise, puis assurer l’idempotence. Autoriser les remboursements sur le bon commerçant, la bonne commande et le solde restant. Le retour navigateur ne prouve pas l’encaissement. La compatibilité du provider MVDW reste à démontrer en environnement autorisé. [Stripe Direct Charges](https://docs.stripe.com/connect/direct-charges) · [Constats du rapport #177](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/177#issuecomment-7313188226)

## 9. Avis sur les cinq remarques de Sol

| Remarque | Avis après réouverture de A/B |
| --- | --- |
| **1. Conception et validation effective de l’authentification** | **Approuvée.** Décider le mécanisme avant le code, valider son comportement après réalisation. Express et Medusa peuvent avoir des responsabilités complémentaires. Chaque point d’entrée exposé doit être protégé, sans exiger deux authentifications identiques. |
| **2. Attribution persistante des ressources** | **Approuvée avec correction.** Le critère de propriété laisse le choix de la représentation. Je retiens un lien explicite sur le produit gérable et les ressources autonomes pour préserver A. L’appartenance par base seule reste une optimisation spécifique à B. |
| **3. Médias V1 et preuve d’isolation V2** | **Approuvée.** Établir le propriétaire dès l’import en V1, conserver F-19 et sa limite de nettoyage, puis démontrer les permissions entre boutiques lors de la V2. |
| **4. Anciennes hypothèses de marketplace** | **Approuvée avec nuance.** Offers, sous-commandes, `VendorAdmin` imposé et activation par `multiVendor` restent historiques. En revanche, la réouverture de A rend de nouveau pertinente l’étude de liens explicites et de contrôles de périmètre. Présenter toute idée issue d’une architecture commune comme obsolète serait désormais excessif. |
| **5. Noms et autorisation documentaire** | **Noms corrigés dans le dépôt local.** La remarque sur le lien cassé est soldée. Il reste pertinent de dater l’autorisation exceptionnelle de rédaction `-05` et d’indiquer que ChatGPT assure la rédaction après validation. |

## 10. Comparaison des trois stratégies

| Stratégie | Développement V1 | Passage en V2 | Conséquence commerciale et opérationnelle |
| --- | --- | --- | --- |
| **1. Optimiser pour A** | Élevé si l’on traite maintenant Customer, identités, catalogue public, paniers, workers et isolation logique. Surface de régression importante. | Moins de travail pour A si l’ensemble a été démontré. Une partie de cet investissement serait peu utile en B. | Économie possible sur les services PaaS. Maintenance plus spécialisée, restauration sélective et responsabilité d’isolation plus coûteuses. |
| **2. Optimiser pour B** | Le plus faible pour la propriété locale. Bon alignement avec Medusa natif et la proposition de Sol. | B est directe. Pour A, il faut réintroduire le contexte dans les écritures et retrouver le propriétaire de ressources autonomes. | Coût fixe applicatif supérieur, mais déploiement progressif, retrait et récupération d’un commerçant plus simples. |
| **3. Préparer les deux avec des liens ciblés** | Faible à modéré au-delà des besoins Seller déjà prévus. Ajouter le contexte aux nouvelles opérations, attribuer le catalogue et les objets autonomes. | B peut utiliser les mêmes règles. A demande encore une adaptation importante de Customer/Auth, des accès publics, des paniers et de l’exploitation. | Meilleur compromis actuel pour décider plus tard avec un client, un budget et des volumes connus. Limite la reprise de Seller sans promettre une bascule générale à faible coût. |

**La préparation initiale d’Astra offre davantage de liberté que la propriété exclusivement déduite de la base.** La simplification de Sol reste intéressante pour les variantes et niveaux de stock dont le propriétaire peut être établi sans ambiguïté. Je combinerais ces deux apports.

## 11. Plan minimal et validations futures

| Classement | Actions | Développement ou décision | Coût relatif et validation future |
| --- | --- | --- | --- |
| **Développer en V1** | **B-01 / B-12** | Profil entreprise et gestionnaire distincts, session Seller dédiée, révocation, contexte résolu côté serveur, protection des routes directes et du HTML. Déjà prévus. Préciser le contrat de contexte constitue le complément A/B. | **Modéré.** Connexion et déconnexion normales, refus Customer/visiteur, session révoquée et accès direct. |
| **Développer en V1** | **B-02 / B-05 / B-06** | Association entreprise–produit gérable, rattachement explicite des 30 produits, recherche SKU limitée au périmètre, édition du parent et suppression confirmée. | **Faible à modéré.** Liste attendue, bonne fiche, conservation des autres variantes, refus d’un identifiant hors périmètre et préservation des médias encore référencés. |
| **Développer en V1** | **B-03 / B-04 / B-07** | Opérations communes du formulaire et du CSV, relations natives d’inventaire, prix, publication, brouillon privé et liste de tags de l’entreprise. | **Modéré**, essentiellement prévu. Vérifier stocks distincts par variante, brouillon inaccessible publiquement et persistance d’un tag inutilisé. |
| **Développer en V1** | **B-08 / B-09 / B-10** | Un fichier, modèle, aperçu et bilan. Rattacher import et média en attente à l’entreprise. Appliquer la même règle d’accès pendant la préparation, la confirmation et la reprise. | **Modéré à élevé**, surtout pour concurrence stock, reprises et médias, déjà exigés par B. Valider confirmation périmée ou répétée, réservation, interruption et association d’image. |
| **Développer en V1** | **B-11 / B-13** | Retirer Firebase/Firestore et S3 direct après remplacement. Conserver les pages comme base visuelle. Bilan en conditions normales sur Seller et les seuls parcours Customer touchés. | **Selon les dépendances remplacées.** Conserver les validations A déjà acquises. |
| **Concevoir maintenant, développer en V2** | **V2-01 / 03 / 04 / 06** | Contrat d’origine vers entreprise, identité Customer par boutique en A, sessions et preuves par origine, stratégie de collisions SKU/handle, isolation des workers et du stockage, export et restauration. | **Élevé en A pour Customer/Auth et les accès directs.** La démonstration de deux comptes avec la même adresse et de deux paniers simultanés relève de la décision de réaliser A. |
| **Concevoir maintenant, développer au besoin en C/V2** | **C / V2-02 / 07 / 08** | Attribution commerciale historique, compte Stripe utilisé et politique de changement de compte. Préserver le checkout actuel. | **Élevé pour Connect.** Preuve ciblée en mode test au moment autorisé, avec rejeu, incohérence de compte et remboursement. |
| **Différer entièrement** | **V2 / exploitation** | Choix final du fournisseur et de la taille des instances, worker dédié, troisième magasin, gestionnaires multiples, ERP, codes-barres, RLS généralisé, moteur de rôles et automatisation de la page commune. | Dépend d’une charge réelle, d’un contrat ou d’une limite mesurée. La page commune elle-même reste exigée dès le deuxième magasin. |

Les changements V1 toucheraient principalement les routes Express et Medusa Seller, les pages et scripts Seller existants, le module léger entreprise/gestionnaire, les opérations catalogue/inventaire et le registre des médias. **La règle transversale doit être arrêtée avant les premières écritures Seller.** Les champs CSV modifiables peuvent attendre B-09, et la stratégie de nettoyage lors d’une suppression complète peut être traitée en B-06 avec B-10. Aucun de ces points ne nécessite de commencer Connect ou de déployer deux boutiques pour réaliser B-01.

## 12. Conséquences documentaires et décisions utilisateur

| Document et passage | Ajustement proposé à ChatGPT après concertation |
| --- | --- |
| **Feuille de route V1**, chapitre 6, préparation V1 et traçabilité | Conserver B-01 à B-13, le compte dédié, les 30 produits et les critères fonctionnels. Présenter le modèle intermédiaire proposé, la différence entre appartenance et autorisation, et les ressources autonomes. Distinguer conception avant code et validation effective après code. Aucune nouvelle condition de clôture multiboutique en B. [Préparation V1](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/docs/Feuille de route.md:262>) |
| **Feuille de route multivendeur**, §§3 à 7 | Conserver B comme proposition historique détaillée. Présenter A comme option rouverte, avec une décision avant la réalisation dépendante de V2-03. Les critères SQL par base s’appliquent à B. A aurait ses propres critères d’identité, d’isolation et de récupération. Maintenir les dépendances V2-02/V2-07 et l’autorisation distincte d’ouverture. [Plan V2](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/docs/Feuille de route multivendeur.md:73>) |
| **Socle**, « Multi-vendeur », Catalogue, Customer/Auth, Médias et état de conception | Conserver entreprise stable, relations natives, séparation Seller/Customer/Admin et commandes mono-commerçant. Identifier la propriété par base comme option B et le lien Produit–Entreprise comme préparation à valider. Garder la trace des anciennes hypothèses de marketplace. [Socle, cible et historique](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/docs/SOCLE_ECOMMERCE_MVDW_v4.md:48>) |
| **Infrastructure**, §§4.1.6, 5, 14.5 et 14.6 | Conserver les limites F-19 et l’étude mono-boutique datée. Distinguer application, processus, service facturé, serveur PostgreSQL et base logique. Ajouter les variantes A/B et la portée du PITR et de R2. Les budgets historiques restent identifiés par date. [Infrastructure, §14.5](<C:/Users/40mru/Documents/CODEUR/Projet_Ecom_Front_Back_Express_Firebase_JS_Modern_Web/Ecom_Part_1-2-3-4/ecom-modern-dockerise/docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v13.md:866>) |

**Deux arbitrages suffisent pour cadrer B-01.**

1. **Valider ou amender le modèle intermédiaire** — entreprise stable, gestionnaire révocable, lien explicite sur les produits gérables et les objets autonomes, relations natives pour les variantes et stocks simples. L’arbitrage porte sur la représentation et le périmètre. Le besoin d’indépendance commerciale est déjà acquis.
2. **Arrêter le mécanisme technique de connexion Seller** compatible avec l’identifiant dédié et le mot de passe déjà choisis, ainsi que la responsabilité de contrôle de la session sur chaque point d’entrée exposé. La preuve effective viendra après réalisation de B-01/B-12.

**A et B peuvent donc rester ouvertes après B-01.** La décision d’investir dans A devra se prendre avant de construire la deuxième boutique, sur trois éléments concrets : une solution démontrable aux comptes Customer indépendants, un coût total d’exploitation comparé et un besoin commercial qui justifie la mutualisation. En leur absence, B demeure la solution de référence la plus directement compatible avec le fonctionnement natif étudié.

**Bilan de mission.** Analyse documentaire et technique réalisée en lecture seule. Les tarifs illustrent les unités commerciales consultées le 2 décembre 2026. Le dimensionnement réel, l’isolation multiboutique en exécution, l’adaptation Customer de A et l’intégration Connect restent **non validés à l’exécution**. Aucun fichier modifié, aucun test, aucune opération sur service réel, aucun commit ni push.