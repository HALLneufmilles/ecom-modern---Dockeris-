# Feuille de route — E-commerce - Cloud / MVDW

## 1. Table des matières

- [2. Tableau de suivi des modifications](#2-tableau-de-suivi-des-modifications)
- [3. Objet, périmètre et règles de suivi](#3-objet-périmètre-et-règles-de-suivi)
- [4. Travaux préparatoires et migrations principales](#4-travaux-préparatoires-et-migrations-principales)
- [5. Phase A — Fiabiliser les parcours critiques](#5-phase-a--fiabiliser-les-parcours-critiques)
  - [5.1. A1 — Audit des parcours critiques](#51-a1--audit-des-parcours-critiques)
  - [5.2. A2 — Corrections indispensables](#52-a2--corrections-indispensables)
  - [5.3. A3 — Validation par tests ciblés](#53-a3--validation-par-tests-ciblés)
  - [5.4. A4 — Clôture de la phase A](#54-a4--clôture-de-la-phase-a)
- [6. Phase B — Reprendre F-07 à F-13](#6-phase-b--reprendre-f-07-à-f-13)
  - [Explications détaillées des actions B-01 à B-13](#explications-détaillées-des-actions-b-01-à-b-13)
    - [Plan de réalisation B-01](#plan-de-réalisation-b-01--conception-validée-le-03122026)
    - [Bilan de validation B-01](#bilan-de-validation-b-01)
    - [Bilan de validation B-02](#bilan-de-validation-b-02)
  - [Préparation V1 et dépendances vers V2](#préparation-v1-et-dépendances-vers-v2)
  - [Traçabilité des ajustements B-01 à B-13](#traçabilité-des-ajustements-b-01-à-b-13)
- [7. Phase C — Fonctions métier complémentaires](#7-phase-c--fonctions-métier-complémentaires)
  - [Espace Service Client](#espace-service-client)
- [8. Phase D — Déploiement et réutilisation](#8-phase-d--déploiement-et-réutilisation)
  - [Nettoyage automatique des paniers invités abandonnés](#nettoyage-automatique-des-paniers-invités-abandonnés)
- [9. Évolutions reportées et frontière avec la version 2](#9-évolutions-reportées-et-frontière-avec-la-version-2)

## 2. Tableau de suivi des modifications

| Date | Statut documentaire | Description | Chapitre(s) / paragraphe(s) |
|---|---|---|---|
| 06/12/2026 | Publication v3 | Réalisation et validation locale de B-02 · F-08. Rattachement des 30 produits, lectures Seller protégées et commandes transitoires. B-03 devient la prochaine action. | § 3 et 6, suivi et sommaire |
| 06/12/2026 | Publication v2 | Clôture de B-01 après validation locale, résultats des cinq étapes et passage de la prochaine action à B-02. | § 3 et 6 ; suivi et sommaire |
| 04/12/2026 | Première publication documentaire v1 | Consolidation des mises à jour précédentes, accès magasin, responsabilité des actions B-01 à B-13 et périmètre consultatif en C. | § 3, 6, 7 ; suivi et sommaire |
| 03/12/2026 | En attente du prochain commit | Décisions validées du 03/12 : B-01 plan et critères de session/activation, rattachement parent, formulaire et SKU, conflits CSV, droits futurs ; treize actions et phase A conservées. | 6 à 9 ; traçabilité |
| 01/12/2026 | En attente du prochain commit | Concertation B-01-CONCEPTION-MULTIBOUTIQUE-06 : identifiant Seller dédié validé ; précision du modèle simplifié d’appartenance par boutique proposé par Sol et des protections maintenues ; confirmation utilisateur du modèle encore attendue. | 6 : B-01, préparation V1, traçabilité |
| 01/12/2026 | En attente du prochain commit | B-01-CONCEPTION-MULTIBOUTIQUE-05 : mise en cohérence du statut local ; harmonisation B-01/B-11 avec les décisions acquises ; préparation minimale entreprise/gestionnaire et propriété des ressources ; traçabilité de tous les ajustements B ; articulation avec la feuille V2. Rédaction autorisée exceptionnellement, plan à examiner par ChatGPT puis à valider par l’utilisateur avant exécution. | 3, 6 à 9 ; sommaire |
| 30/11/2026 | Mise à jour privée — hors Git | Validation de la clôture A3-04 · SEC-01 et A3-05, consolidation des preuves et limites, clôture d’A3 approuvée par l’utilisateur, puis clôture d’A4 et de la phase A sans nouveau critère ni test. Phase B prochaine étape, critères figés inchangés. | 5, 5.3 et 5.4 |
| 30/11/2026 | Mise à jour privée — hors Git | Clôture de suivi d’A3-03 · AUTH-02 à la demande de l’utilisateur après deux validations fonctionnelles réussies (inscription et récupération du panier depuis le même onglet, puis depuis deux onglets d’une même fenêtre). Conservation de l’échec initial non expliqué sous surveillance passive ; refus d’un panier tiers non démontré par ces essais et toujours à vérifier dans A3-04 · SEC-01, sans modifier les critères figés. | 5.3 |
| 30/11/2026 | Mise à jour privée — hors Git | Ajout en phase D de la règle approuvée : conservation des paniers invités pendant 7 jours après la dernière activité puis nettoyage automatique des paniers éligibles, hors commande ou paiement en cours ; maintien de la restauration après fermeture de l’onglet ou du navigateur. Ajout des repères visuels ✅ / ⬜ pour distinguer les actions terminées des actions restantes ; A3-01 et A3-02 validées, les autres actions A3 et B restant à réaliser. | 4, 5, 6, 7 et 8 ; sommaire |
| 29/11/2026 | Mise à jour privée — hors Git | Ajout des explications détaillées des actions **B-01 à B-13**, sans modifier la liste figée : comptes vendeurs créés par le propriétaire avant livraison, nombre arrêté au contrat, connexion sur `/seller` par identifiant et mot de passe, catalogue F-14 géré par le vendeur unique, abandon autorisé des données Firebase/Firestore, priorité au fonctionnement et sélection d’un produit par SKU pour modification et suppression. Conservation des règles de sécurité et de la frontière avec la version 2. | 6, « Explications détaillées des actions B-01 à B-13 » |
| 29/11/2026 | Document initial privé — hors Git | Transcription de la feuille de route existante en Markdown ; maintien des phases et états connus ; intégration des **5 actions de clôture A3** et des **13 actions de clôture de phase B** déjà arrêtées ; application de la correction explicitement approuvée pour **A3-01** ; emploi de « validation sur site » lorsque la vérification porte sur la boutique réellement exécutée. | 3 à 9, particulièrement 5.3 et 6 |

## 3. Objet, périmètre et règles de suivi

**Nom :** Feuille de route  
**Projet :** E-commerce - Cloud / MVDW  
**Date de création du présent fichier :** 29/11/2026  
**Statut documentaire :** publication documentaire du 06/12/2026. La TODO reste privée. Les anciennes mentions « hors Git » et « en attente » du tableau décrivent les éditions de travail.
**Version documentaire : v3**. V1 désigne par ailleurs la version fonctionnelle mono-marchand.
**Architecture et périmètre conservés :** storefront JavaScript/Express et design existants, Seller MVDW natif, Medusa **2.19.0**, PostgreSQL, médias Medusa/Cloudflare R2 ; aucun basculement général en React.

Cette feuille de route **pilote l'ordre des travaux**. La TODO privée conserve les améliorations et tâches différées, sans bloquer automatiquement l'étape en cours.

**Règles de clôture :**

- La liste du chapitre **5.3 (A3 : 5 actions)** reste **figée**. La liste du chapitre **6 (phase B : 13 actions)**, auparavant figée, fait l’objet de l’autorisation documentaire exceptionnelle **B-01-CONCEPTION-MULTIBOUTIQUE-05** : ajustements nécessaires permis, explicités dans la traçabilité du chapitre 6. Les treize références sont conservées. Les arbitrages sont validés en conception ; B-01 a été réalisée et validée localement le 06/12/2026 ; cette autorisation ne crée aucun précédent. Toute suppression d’une idée ou décision incompatible exige une proposition motivée, sa trace et un accord explicite avant suppression.
- Les validations déjà obtenues en **A2 restent acquises** : pas de revalidation générale de ses paiements, commandes ou stocks. Un contrôle ciblé n'est admissible qu'en cas de changement touchant effectivement le parcours concerné ou de problème concret.
- **Validation sur site** : vérification d'un parcours sur la boutique locale réellement exécutée, par l'utilisateur. **Test technique ciblé** : contrôle automatisé ou requête HTTP précise, lorsque le navigateur ne suffit pas à démontrer une protection. Les tests simulés ne sont pas présentés comme une validation sur site.
- Réutiliser l'environnement local existant. Ne l'adapter **que si un problème concret empêche une validation ou risque d'affecter d'autres services** ; ne pas construire un nouveau laboratoire par principe.
- Préserver le fonctionnement, les protections, le design et l'expérience utilisateur hors des changements explicitement approuvés. Les décisions techniques ouvertes se règlent dans le périmètre des actions existantes, avant implémentation.

## 4. Travaux préparatoires et migrations principales

**État : ✅ Terminés.**

Les préparations et migrations principales sont les acquis de départ de la suite du projet ; elles ne sont pas rouvertes par la présente feuille de route.

## 5. Phase A — Fiabiliser les parcours critiques

**État général : ✅ Terminée le 30/11/2026 — A1 à A4 clôturées. Prochaine étape : phase B.**

### 5.1. A1 — Audit des parcours critiques

**État : ✅ Terminé.**

### 5.2. A2 — Corrections indispensables

**État : ✅ Terminé — base opérationnelle validée ; Mission A2-OPERATIONNEL-01 terminée.**

- ✅ Étapes 1 à 5 : terminées.
- ✅ 6.1 — Branchements validés.
- ✅ 6.2 — Changements vérifiés.
- ✅ 6.3 — Premier achat invité Stripe validé.
- ✅ 6.4 — Verrouillage et bilan terminés.

**Ces résultats ne sont pas à revalider globalement pendant A3 ou B.**

### 5.3. A3 — Validation par tests ciblés

**État : ✅ Terminée — clôture globale validée par l’utilisateur le 30/11/2026 ; les cinq actions sont satisfaites, avec maintien de la surveillance passive AUTH-02.**

**Objectif conservé :** terminer les validations réelles restantes du Pont ChatGPT ↔ Codex dans l'environnement local, avec les tests techniques ciblés nécessaires. **A3 ne contient pas la reprise fonctionnelle Seller F-07 à F-13**, qui relève de la phase B.

#### Liste figée — 5 actions à valider pour fermer A3

**Suivi visuel :** ✅ action validée ; ⬜ action restant à réaliser. Les actions et critères de clôture restent inchangés.

| Réf. | Action et condition de validation | Modalité de validation |
|---|---|---|
| ✅ **A3-01** | **Utiliser l'environnement local existant** pour réaliser les validations sur site et les tests techniques ciblés d'A3, **sans créer de nouveau laboratoire sauf nécessité concrètement démontrée**. | Validation sur site et/ou tests techniques existants ; adaptation seulement si un problème concret empêche la validation ou risque d'affecter d'autres services. |
| ✅ **A3-02 · AUTH-01** | Valider la connexion et la restauration du panier du bon Customer, **sans fusion ni modification du panier invité**. | **Validation sur site** du parcours avec compte et panier appropriés ; assertions ciblées si nécessaires à la preuve. |
| ✅ **A3-03 · AUTH-02** | Valider l'inscription et le rattachement du **seul panier invité autorisé par une preuve valide** ; refuser tout panier appartenant à autrui. | **Validation sur site** du parcours d'inscription et du panier ; test technique ciblé pour le refus d'une preuve non autorisée lorsque nécessaire. |
| ✅ **A3-04 · SEC-01** | Valider les protections réelles des accès et modifications entre **Customer A, Customer B et invité**, sur Express et les accès Medusa concernés, **y compris les commandes visées par les tests existants**. | **Validation sur site** des comportements visibles et **requêtes HTTP / tests techniques ciblés** pour les refus d'accès impossibles à prouver à l'écran seul. |
| ✅ **A3-05** | Obtenir les **résultats effectifs** des tests ciblés, **sans considérer un test ignoré comme réussi** ; corriger les échecs constatés, revalider uniquement ce qui a été affecté et consigner le bilan de clôture. | Bilan des validations sur site et tests techniques ciblés réellement effectués, avec leurs résultats et leurs limites. |

**Critère de clôture A3 :** les cinq actions ci-dessus sont satisfaites, sur la base de preuves réelles adaptées à chaque cas ; aucune revalidation générale d'A2 n'est ajoutée.

**Résultats acquis au 30/11/2026 :** **A3-01 ✅** — environnement local existant opérationnel (Express, Medusa, PostgreSQL, boutique visible). **A3-02 · AUTH-01 ✅** — validation sur site de la restauration du panier Customer de 89 € sans fusion avec le panier invité de 95 €, puis contrôle ciblé dans PostgreSQL confirmant l'existence du panier invité et de sa ligne produit avec des dates de création et de modification identiques. Le comportement validé n'exige pas que le panier invité réapparaisse après la reconnexion puis la déconnexion du Customer. **A3-03 · AUTH-02 ✅ (clôture du suivi fonctionnel à la demande de l’utilisateur)** — premier essai du 30/11/2026 en échec : compte créé mais panier invité conservé, cause non établie par les diagnostics Codex #160 et Astra #161. Deux nouveaux essais sur site réussis le même jour : inscription puis récupération du panier depuis le même onglet, puis depuis deux onglets de la même fenêtre. **Sous surveillance passive** en cas de nouveau symptôme ; aucun correctif ni ajout de journalisation demandé à ce stade. **Limite explicite :** ces deux essais ne prouvent pas le refus d’un panier appartenant à un autre visiteur ; cette protection a ensuite été traitée dans le périmètre d’**A3-04 · SEC-01**, sans assimiler ces deux essais à une validation de tous les scénarios d’inscription.

**A3-04 · SEC-01 ✅ — clôture validée par l’utilisateur le 30/11/2026.** Six contrôles manuels GET Express entre Customer A, Customer B et invité réussis ; mutations croisées A ↔ B refusées et paniers inchangés ([#166](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/166)) ; accès directs Medusa contrôlés ([#168](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/168)) ; accès à la commande existante n°42 contrôlés pour A, B et invité sur Express et Medusa ([#169](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/169)) ; six mutations impliquant un invité et l’absence de preuve valide exécutées avec succès en local réel, états des paniers inchangés ([#173](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/173)). Les trois tests des gardes Checkout ([#164](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/164)) sont des tests simulés réussis, non des validations sur site. Les scénarios non exécutés ou aux préconditions non satisfaites des rapports #165 et #170 à #172 ne sont pas comptés comme réussis ; les six scénarios concernés ont ensuite été exécutés dans #173. La cause du panier A non retrouvé lors de #165 reste indéterminée ; #166 a ensuite réussi. Aucun paiement ni commande créé pour SEC-01. Le panier invité de test créé par #173 persiste dans PostgreSQL ; son nettoyage automatique à sept jours reste prévu en phase D.

**A3-05 ✅ — bilan final validé par l’utilisateur le 30/11/2026.** Le rapport [#174](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/174) a recensé les preuves SEC-01 sans identifier d’échec réel encore ouvert, mais ne disposait pas des résultats AUTH-01 et AUTH-02. ChatGPT les a retrouvés dans les échanges précédents et a complété le bilan sans relancer Codex ni répéter les tests. Les cinq actions sont satisfaites dans leur périmètre figé. Les validations restent locales et ciblées ; elles ne constituent ni une validation générale de production ni une autorisation d’ouverture publique de la commande invité. La réserve AUTH-02 et les limites des tests restent consignées. Aucun nouveau test ni correctif n’est requis pour cette clôture.

### 5.4. A4 — Clôture de la phase A

**État : ✅ Terminée le 30/11/2026.**

Étape de clôture après A3. Aucun nouveau critère fonctionnel n'est ajouté par cette transcription. Les cinq actions A3 étant validées, A4 clôture la phase A sans nouveau test ni modification du code. Les réserves et travaux différés restent conservés. La phase B constitue la prochaine étape.

## 6. Phase B — Reprendre F-07 à F-13

**État au 06/12/2026.** B-01 et B-02 sont réalisées et validées sur le site local. La prochaine étape est **B-03 · F-09 — Création et publication des produits**, dont la réalisation reste à commencer.

Dans les treize actions B, l’utilisateur des fonctions commerciales est l’**Administrateur magasin**. Les noms techniques historiques `/seller`, `seller.html` et `tagsSeller` désignent son espace. Le Service Client relève de la phase C.
**Objet conservé :** administration du catalogue et fonctions restantes. La reprise Seller comprend maintenant l'import CSV validé comme besoin de **première version**, sans transformer la boutique en marketplace.

#### Liste de travail révisée — 13 actions à valider pour fermer la phase B

**Suivi visuel :** ✅ action validée ; ⬜ action restant à réaliser. Aucun critère n’est modifié par ces repères.

| Réf. | Action et condition de validation | Modalité de validation |
|---|---|---|
| ✅ **B-01 · F-07** | Faire fonctionner l’accès au **compte Administrateur magasin précréé par l’Administrateur technique**, sans inscription libre : entreprise à identité stable distincte du gestionnaire authentifié, profil PostgreSQL léger, informations commerciales, statut et droits serveur, **un seul compte Administrateur magasin actif**. Utiliser un identifiant dédié du personnel, distinct du compte Customer ; réaliser Medusa Auth + provider personnel distinct, compte nominatif et session opaque PostgreSQL révocable ; code unique 30 min, inactivité 60 min, maximum 12 h ; autorité Medusa, rôle commercial et plafond contractuel ; appliquer la décision d’abandon des données legacy sans opération externe implicite. | **Validation sur site** de la connexion, du profil et de la déconnexion ; contrôle ciblé de la séparation Customer/personnel/Medusa Admin, du premier accès, de la révocation, des échéances, du plafond et des refus directs ; lien stable entreprise/compte personnel. |
| ✅ **B-02 · F-08** | Faire fonctionner le **catalogue Seller** : attribution persistante des **30 produits F-14** à l’entreprise de la boutique par lien parent (Module Link qualifié et appliqué localement), liste et cartes, consultation et ouverture des actions de modification et de suppression (sans enregistrement ni suppression effective à cette étape). **Retirer le lien Seller de la navigation publique** et conserver son accès personnel sécurisé, les pages existantes comme base/repli sans réexposer les routes legacy. | **Validation sur site** de la liste, des cartes, de la navigation et des accès ; contrôle ciblé du rattachement à l’entreprise. |
| ⬜ **B-03 · F-09** | Valider la **création et la publication manuelles** : informations produit, variantes et SKU, prix, réductions, stocks par variante, images et tags, **sans répartition arbitraire du stock global ni changement visuel non approuvé**. Partager les opérations métier avec le CSV ; contrôler la chaîne variante/inventaire/emplacement autorisé ; SKU texte, prix commun avec exceptions, stock physique par variante entier ≥ 0, produit sans taille possible ; rattachement du parent et règles de publication arrêtées avant réalisation. | **Validation sur site** du formulaire et de la fiche publiée ; contrôles ciblés des opérations communes et de la propriété du stock. |
| ⬜ **B-04 · F-10** | Valider **l'enregistrement, la reprise et la consultation privée des brouillons incomplets**, y compris avec le seul nom, **sans exposition dans le catalogue public**. | **Validation sur site** du brouillon et du refus d'accès public ; requête ciblée si nécessaire. |
| ⬜ **B-05 · F-11** | Valider **l'édition d'une fiche existante** et sa sauvegarde sous la même identité : champs commerciaux, variantes, prix, stocks, tags et médias, sans altération involontaire. | **Validation sur site** d'une modification ciblée et de sa persistance. |
| ⬜ **B-06 · F-12** | Valider la **suppression avec confirmation**, contrôle de propriété, traitement correct des références produit et cycle de vie sécurisé des médias Medusa/R2. | **Validation sur site** de la confirmation ; test technique ciblé des droits et des références médias. |
| ⬜ **B-07 · F-13** | Valider la **création, la sélection, le retrait, le filtrage et la persistance des tags personnels de l’Administrateur magasin**, rattachés à l’entreprise même lorsqu’ils sont inutilisés, et leur association aux produits Medusa. | **Validation sur site** des interactions et de la persistance après reconnexion ; contrôle ciblé du rattachement indépendant du gestionnaire. |
| ⬜ **B-08 · CSV** | Valider le **modèle CSV téléchargeable** et l'import de plusieurs nouveaux produits avec variantes, SKU, prix, quantités et références d'images, depuis le **bouton approuvé** dans Seller ; réutiliser les opérations métier du formulaire et rattacher l’import à l’entreprise autorisée. | **Validation sur site** d'un import de fichier unique avec données de test pertinentes ; contrôle ciblé de cohérence formulaire/CSV. |
| ⬜ **B-09 · CSV** | Valider **l'aperçu, la confirmation, les règles de mise à jour, les contrôles de doublons, conflits de quantités sur un même InventoryLevel et stock physique absolu, la protection des réservations, les brouillons, la gestion des erreurs, des imports partiels et des relances**. Aucun effacement implicite. Lier aperçu/confirmation/bilan à l’entreprise, à la session autorisée et au contenu ; recontrôler l’état avant écriture et empêcher une double application. | **Validation sur site** du parcours et tests techniques ciblés sur les conflits, réservations, reprises et confirmation non autorisée ou répétée. |
| ⬜ **B-10 · Médias** | Valider la **récupération d'images par URL fournisseur**, leur association fiable aux produits et couleurs, puis leur enregistrement par Medusa dans R2, **en réutilisant les protections F-19** ; établir leur propriétaire dès l’import, même avant association au produit. | **Validation sur site** du résultat visible ; contrôles techniques ciblés pour l'import, la propriété et le suivi des médias. |
| ⬜ **B-11 · Migration** | **Retirer les dépendances actives Firebase/Firestore** des parcours concernés, y compris inscription, connexion, Seller, produits, tests et dépendances logicielles ; supprimer les **anciens accès directs S3** devenus inutiles. L’abandon des données legacy est autorisé depuis le 29/11/2026, sans opération externe automatique ni suppression des 30 produits déjà importés dans Medusa. Aucun secours Firebase maintenu. | Contrôle technique ciblé des dépendances actives et **validation sur site** des parcours directement affectés. |
| ⬜ **B-12 · Sécurité** | Valider les **autorisations côté serveur** sur toutes les actions Seller et CSV : session du personnel distincte du Customer, identité, statut, propriété des produits/variantes/stocks/tags/médias, accès direct aux pages et routes (y compris fichiers HTML statiques), contrôle des fichiers, aperçus et confirmations, et **absence de privilèges Admin dans le navigateur**. | **Tests techniques ciblés** de refus des accès non autorisés, dont session révoquée et accès par identifiant, complétés par validation sur site lorsque visible. |
| ⬜ **B-13 · Clôture** | Valider **en conditions normales** les parcours Seller F-07 à F-13 et CSV, les protections et les intégrations directement modifiées ; **recontrôler de façon ciblée les parcours Customer affectés par le retrait de Firebase**. Fournir le bilan final, **sans recommencer les validations générales A2**. | **Validation sur site** et bilan technique ciblé, uniquement sur les modifications de la phase B. |

**Critère de clôture de la phase B :** les treize actions ci-dessus sont satisfaites, les fonctions Seller F-07 à F-13 et le CSV sont opérationnels, sans régression démontrée sur les parcours directement touchés ; A2 et A3 ne sont pas rejouées globalement.

**Décisions techniques :** conception B-01 validée le 03/12 ; choix local du provider et preuve de fonctionnement pendant B-01. Les modalités catalogue, variantes, brouillons, CSV, concurrence et médias sont à préciser dans leurs actions respectives, pas comme préalables globaux à B-01. Le compte précréé, l’attribution des 30 produits à la boutique et l’abandon des données legacy sont déjà décidés. Ne pas changer l’interface hors des ajouts approuvés sans accord.

#### Schémas de référence pour la phase B

![Entreprise vendeuse, compte gestionnaire et ressources Seller](./images/admin/entreprise-gestionnaire-ressources.png)

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*

![Panier actuel : produit → variante → `variant_id` → panier](./images/commerce/panier-produit-variante.png)

![Commande unique créée à partir du panier de la boutique](./images/commerce/commande-unique-par-boutique.png)

### Explications détaillées des actions B-01 à B-13

**Portée de ces explications :** les décisions du **29/11/2026** restent conservées ; les compléments du **01/12/2026** sont explicités dans « Préparation V1 et dépendances vers V2 » et dans la traçabilité. La numérotation B-01 à B-13 est conservée ; le tableau et ses compléments distinguent les décisions de conception validées des résultats qui restent à démontrer. La priorité reste un site **fonctionnel et sécurisé**, sans refonte générale du storefront. Les adaptations visuelles déjà approuvées restent limitées à leur périmètre ; toute autre modification significative attend un accord préalable.

#### B-01 · F-07 — Compte Administrateur magasin, accès et profil

**Objectif :** un compte Administrateur magasin permet d'administrer les produits de la boutique sans confondre cette autorisation avec un simple compte client (*Customer*). Les informations commerciales de l'ancien formulaire (nom du commerce, adresse, présentation, numéro de téléphone et données utiles) restent associées à un **profil d’entreprise léger dans PostgreSQL**, en lien avec l'identité authentifiée par Medusa.

MVDW et l’entrepreneur fixent au contrat le plafond de comptes autorisés. L’Administrateur technique prépare la boutique, enregistre l’entreprise et précrée le compte nominatif Administrateur magasin. Il remet à l’entrepreneur son identifiant et un code temporaire à usage unique. L’entrepreneur active son compte et choisit lui-même son mot de passe, inconnu de l’Administrateur technique. Le nombre autorisé est fixé avant livraison et ne peut pas être augmenté unilatéralement après livraison. En B-01, une entreprise exploitante et un seul compte Administrateur magasin actif sont livrés. Le plafond de comptes est contrôlé côté serveur. Aucune inscription libre. « F-07 — Devenir vendeur » reste l’intitulé historique.

**Accès :** l'URL **`/seller` affiche la page de connexion Seller**, demandant un **identifiant et un mot de passe**. Après authentification et contrôle du statut côté serveur, l’Administrateur magasin accède à son espace de gestion. Les informations d'identification ne doivent ni apparaître dans le code du navigateur ni être utilisées comme unique preuve d'autorisation ; Medusa et le serveur doivent vérifier la session et les droits. **Décision du 01/12/2026 : identifiant dédié Seller, et non adresse e-mail de connexion.** La réalisation retenue doit rester cohérente avec les derniers arbitrages :

- l’Administrateur magasin travaille depuis **le formulaire et les pages Seller MVDW**, pas depuis Medusa Admin dans le navigateur ;
- le **premier accès** doit être organisé de manière contrôlée (code temporaire à usage unique de 30 minutes puis choix personnel du mot de passe), sans inscription libre ;
- la **session du personnel** est opaque, conservée par empreinte dans PostgreSQL, distincte de Customer et révocable ; 60 minutes d’inactivité, 12 heures absolues ;
- l’**adresse e-mail commerciale** reste une donnée de profil, pas l’identifiant de connexion.

**Validation sur site :** l’Administrateur magasin disposant de ses identifiants se connecte à `/seller`, atteint son espace, le retrouve après une reconnexion conforme à la session et se déconnecte ; un visiteur ou Customer ordinaire ne peut pas obtenir les droits de l’Administrateur magasin ni accéder aux opérations protégées. Un contrôle technique ciblé vérifie les droits du serveur. La capacité à modifier son mot de passe ne doit pas être confondue avec la possibilité interdite d'augmenter le nombre de comptes autorisés. La validation doit aussi confirmer que le commerçant peut administrer sa boutique depuis les pages Seller MVDW sans dépendre d’un accès Medusa Admin exposé au navigateur.

##### Plan de réalisation B-01 — conception validée le 03/12/2026

Un compte `store_admin` actif livré, entreprise stable, modèle nominatif permettant plusieurs comptes ultérieurs dans la limite contractuelle. Les trois profils sont retenus, Service Client consultatif en C. Provider `staff-password` / acteur `staff` envisagés pour les identifiants techniques ; privilégier l’interface publique Medusa si proportionnée, qualifier l’adaptateur pendant la première étape. Codes de premier accès et récupération assistée : 30 minutes, usage unique ; sessions PostgreSQL 60 minutes d’inactivité / 12 heures maximum, sans Redis nécessaire. Aucun accès commercial à Medusa Admin. Les cinq étapes ci-dessous reprennent le plan -13 ; les résultats acquis au 06/12/2026 figurent dans le bilan ci-dessous. Le lancement effectif et les migrations suivent le périmètre autorisé ; tests isolés uniquement si conditions de sécurité réunies.

La précréation ne demande pas d’interface graphique complète. Le moyen technique sera qualifié en B-01. La récupération est assistée par l’Administrateur technique après vérification d’identité.

![Accès Seller prévu](./images/conception/auth-seller.png)

*Illustration historique conservée. Les appellations et les responsabilités applicables sont celles du registre du Socle, § 4, au 04/12/2026.*



| Étape | Résultat attendu |
|---|---|
| **1. Raccorder le provider et borner les entrées Auth** | Démontrer sur ressources jetables que l’identifiant dédié, l’ID du provider et le `staff_id` concordent, que les secrets Customer/Admin restent indépendants et que l’enregistrement générique ne peut pas créer ou reprendre une identité du personnel. Trancher ici la forme de l’adaptateur. |
| **2. Créer entreprise, compte et provisionnement** | Migration locale du domaine, précréation rejouable, rôle initial, limite contractuelle et états du compte. Conserver les informations commerciales utiles du profil. |
| **3. Implémenter le cycle de vie et la session** | Initialisation, connexion, consultation du profil, changement/récupération du secret, déconnexion, suspension et révocation. Garantir une issue sûre en cas d’échec ou de concurrence. |
| **4. Brancher Express et `/seller`** | Formulaire de connexion approuvé, accès privé au profil, cookie dédié, protections des chemins HTML et neutralisation de l’auto-attribution legacy. Conserver les comportements Customer et panier invité. |
| **5. Valider B-01 dans son périmètre** | Contrôles techniques ciblés, puis parcours normal de la feuille de route : connexion, profil, reconnexion conforme à la session et déconnexion. Le catalogue complet arrive en B-02. |

##### Contrôles ciblés après implémentation

| Contrôle proposé | Risque concret couvert |
|---|---|
| **Provider et acteur** — compte précréé, identifiant valide, secret erroné, identité sans `staff_id`, tentative d’inscription ou de mise à jour publique, autre acteur avec le provider personnel | Index par provider, identité non rattachée potentiellement récupérable et règle permissive en l’absence de liste par acteur. |
| **Premier accès** — code expiré, réémis, utilisé deux fois ou soumis simultanément. Échec de définition du secret puis récupération | Éviter la double activation et les comptes partiellement créés qui resteraient utilisables. |
| **Session** — expiration inactive et absolue avec horloge contrôlée, déconnexion et présentation de l’ancien cookie, changement de mot de passe et suspension avec session déjà ouverte | Prouver la révocation côté serveur. Effacer un cookie du navigateur ne prouve pas ce comportement. |
| **Coexistence** — Customer et Administrateur magasin présents dans le même navigateur, avec preuve de panier invité lorsque pertinente. Vérifier les en-têtes `Set-Cookie` séparément et la conservation des autres cookies à la déconnexion Seller | Le projet a plusieurs cookies sur le même hôte. Une écriture d’en-tête ou une déconnexion trop large peut perdre un autre contexte. |
| **Entrées privées** — page nominale, alias HTML statique, route métier directe, requête d’écriture depuis une origine non autorisée, e-mail ou entreprise fournis par le client | L’ordre d’`express.static` et les anciennes routes JSON constituent des chemins distincts du parcours visible. |
| **Remplacement** — révoquer le premier compte, activer le suivant, vérifier le plafond et retrouver le même profil d’entreprise | Préserver l’entreprise et empêcher la réactivation des anciens accès. |
| **Parcours normal** — ouvrir `/seller`, se connecter, lire le profil, rafraîchir, se déconnecter et revenir à la page privée | Confirmer sur le site le résultat fonctionnel demandé pour B-01. Le scénario F-07 existant porte sur « devenir vendeur » et devra être adapté à la nouvelle cible avant de servir de référence. |


Les tests rapides et sûrs sont réalisés par Codex ; le parcours normal et les contrôles visuels par l’utilisateur. Le navigateur interactif Codex n’est pas autorisé sans accord. Les protections indispensables sont mises en place dès ouverture de la route. Le compte suspendu ou révoqué ne peut pas ressusciter une session ; les cookies Customer/invité restent intacts. En cas de blocage réel, attendre la décision ou validation requise. B-01 ne livre pas le catalogue complet ni le Service Client.

##### Bilan de validation B-01

| Étape | Résultat acquis |
|---|---|
| 1 — Provider personnel | Séparation effective du personnel, de Customer et de Medusa Admin validée en laboratoire. |
| 2 — Entreprise et compte nominatif | Plafond contractuel concurrent et précréation rejouable validés sur PostgreSQL jetable. Précréation réussie sur le site local. |
| 3 — Cycle de vie et sessions | Activation, usage unique et échéances du code, délais de session, changement de mot de passe, récupération assistée, suspension et révocation validés en laboratoire. |
| 4 — Express et espace magasin | Raccordement, cookie dédié, accès directs et refus des écritures depuis une origine externe validés en laboratoire HTTP. |
| 5 — Parcours et régressions | Précréation, génération du code temporaire, activation, première connexion, profil commercial, session après F5, changement du mot de passe, reconnexion et déconnexion validés sur le site local le **06/12/2026**. Après déconnexion, `/seller` affiche le formulaire, `/seller/access/profile` répond **401 Unauthorized** et `/addProduct.html` répond **404 Not Found**. |

**Régressions Playwright.** `customer-session-restore.spec.js`, `sec01-existing-customers.spec.js` et `f17-wishlist.spec.js` ont donné **14 réussis, 1 ignoré attendu et 0 échoué** sur 15 scénarios en **40,8 secondes**. Les six mutations SEC-01 ont obtenu **PASS**. « F-17 - wishlist désactivée » est ignoré avec `wishlist: true` et nécessite `MVDW_FEATURE_WISHLIST=false`. La surveillance passive AUTH-02 reste applicable.

**Travail différé.** Le contrôle TypeScript global reste échoué avec 56 diagnostics dans 15 fichiers préexistants, tous étrangers à B-01. Aucun diagnostic ne vise les fichiers de B-01. Cette limite ne conditionne pas le démarrage de B-02.

#### B-02 · F-08 — Catalogue de l’Administrateur magasin et accès personnel

**Objectif :** retrouver la page Seller et ses cartes de produits, avec les actions existantes **ouvrir, modifier, supprimer** et le bouton **« Ajouter un produit »**. Le catalogue doit être lu dans **Medusa/PostgreSQL**, et non dans Firestore.

**Décision déjà prise et retrouvée :** la première version du site est une **boutique mono-marchand**. Les **30 produits de démonstration F-14 déjà importés dans Medusa**, avec leurs variantes, constituent le catalogue de **cette boutique** : il n'y a pas à décider d'une répartition entre plusieurs vendeurs. L’**Administrateur magasin** gère le catalogue existant. Sur le plan technique, le rattachement à l’entreprise doit rester fiable, sans déduire les droits d'une adresse e-mail ou d'un champ envoyé par le navigateur ; les produits de démonstration ne doivent pas être codés en dur comme catalogue universel de toutes les futures boutiques.

**Navigation :** retirer le lien « Seller » de la navigation publique, **sans toucher aux autres liens**. L'accès à `/seller` reste possible, mais **cette URL est désormais le formulaire de connexion Seller** ; après connexion, l’Administrateur magasin retrouve son tableau de bord/catalogue. Si un raccourci figure dans un espace personnel, il ne remplace pas ce contrôle d'accès. Le choix précis de la route interne du tableau de bord appartient à l'implémentation et ne doit pas provoquer une refonte visuelle.

**Validation sur site :** l’Administrateur magasin authentifié voit les produits, leurs images, descriptions, prix et états correctement affichés ; il peut ouvrir les actions prévues. Un autre utilisateur ne voit pas le catalogue d'administration et ne peut pas agir sur les produits par une URL directe.

##### Bilan de validation B-02

**Réalisation et validation locale le 06/12/2026.** Les 30 produits F-14 existants sont rattachés à l’entreprise grâce à un **Module Link Medusa** : un mécanisme qui associe l’identifiant de l’entreprise à celui de chaque fiche produit principale (produit parent). PostgreSQL garantit qu’un produit ne peut pas avoir deux propriétaires actifs. L’entreprise conserve donc son catalogue même si la personne qui le gère change. Les identifiants produit, variantes, SKU (références des variantes), stocks, prix et médias existants ont été préservés.

La session du personnel identifie l’entreprise côté serveur. Les lectures du catalogue et du formulaire vérifient le rattachement au produit. Après connexion sous `/seller`, l’Administrateur magasin retrouve les cartes et leurs données. **Ouvrir** mène à la fiche publiée, **Modifier** ouvre le formulaire existant prérempli et **Supprimer** ouvre le dialogue du produit sélectionné, avec fermeture possible. Le lien Seller a été retiré de la navigation publique. Les anciennes routes d’écriture restent fermées. **Ouvrir une action ne signifie pas encore pouvoir enregistrer ou supprimer un produit.**

| Validation | Résultat |
|---|---|
| PostgreSQL jetable | Réussi. Attribution de 30 produits de test utilisant les références F-14 dans une base temporaire indépendante, seconde exécution sans doublon, refus d’un second propriétaire et lecture du prix Medusa. |
| Autorisations | Réussi. Accès refusé sans session, sur un produit non rattaché et après révocation. |
| Base `medusa` locale sous A2 | Réussi. Après autorisation A2, les 30 associations réelles sont créées. Le rôle PostgreSQL utilisé par l’application peut lire le lien (`SELECT`), mais ne dispose d’aucun droit d’écriture sur cette table. Les historiques contrôlés sont restés intacts. Medusa et Express ont été relancés et leur état a été contrôlé. |
| Tests Playwright locaux | F-08 et F-14 réussis. F-08 simule les réponses Seller et reproduit le survol avant les clics ; il vérifie l’interface, pas à lui seul l’accès réel à la base. F-14 vérifie le chargement du catalogue public depuis Medusa. |
| Parcours sur le site local | Réussi. Les 30 cartes, la fiche publique, le formulaire prérempli, le dialogue, les quatre commandes indisponibles et la navigation publique ont été validés. L’accès direct au formulaire après déconnexion affiche `Unauthorized`. |

**Limites transitoires validées.** Les quatre boutons **Add Product** du catalogue, **Add Product** et **Save Draft** du formulaire, et **Delete** dans le dialogue sont désactivés nativement avec un curseur d’interdiction et un message explicite. Leurs dimensions, emplacements et libellés sont conservés. B-03 couvre la création, la publication et le rattachement automatique des futurs produits. B-04 couvre l’enregistrement et la reprise privée des brouillons ; B-05 couvre la recherche par SKU et la sauvegarde des modifications de fiches existantes. B-06 couvre la suppression effective, les références historiques et le cycle de vie des médias. L’adaptation des anciens formulaires et la traduction des libellés anglais restent différées.

**Limites de validation.** Aucun défaut B-02 connu après validation locale. Le contrôle TypeScript global reste échoué avec les 56 diagnostics préexistants, dont aucun ne vise les fichiers B-02. La validation en production reste à réaliser.

#### B-03 · F-09 — Création et publication manuelles d'un produit

**Objectif :** conserver la création directe dans le formulaire Seller. L’Administrateur magasin peut saisir le nom, la description, les catégories et collections applicables, les tags, les images, les prix et remises, puis publier le produit lorsque ses informations sont complètes. **La remise commerciale du produit ne doit pas être confondue avec une éventuelle commission contractuelle MVDW** : cette dernière ne sera pas pilotée par une simple case du formulaire produit.

**Variantes et stocks :** Medusa gère les variantes, par exemple la taille **S, M ou L** d'un vêtement, chacune identifiée par son **SKU** (référence unique de variante) et son propre stock. Si l’Administrateur magasin possède 6 unités en S, 12 en M et 4 en L, le système enregistre **6 / 12 / 4**, et non 22 unités sur chacune. L'ancien formulaire possède un seul stock global : il faut donc adapter la saisie au fonctionnement par variante **sans répartir arbitrairement une quantité globale**.

**Priorité visuelle décidée :** ne pas perdre de temps à perfectionner le design maintenant ; effectuer les **adaptations indispensables pour que la saisie et la publication fonctionnent**, en conservant autant que possible les repères de l'interface. La finition graphique pourra être reprise **après** stabilisation des fonctions, sans autoriser pour autant une refonte hors périmètre.

**Validation sur site :** créer une fiche complète avec plusieurs variantes/SKU, prix, stocks et photos ; la publier ; vérifier son affichage public et la sélection correcte des variantes et quantités. Il n'est pas nécessaire de rejouer tout le paiement Stripe déjà validé en A2.

##### Adaptations du formulaire à cadrer en B-03

Réutiliser les champs et composants existants : nom, descriptions, tags, tailles et images, remise et prix. SKU texte par variante, couleurs selon produit, prix commun avec exceptions, stock physique par variante (zéro autorisé, pas de minimum 20), variante simple sans taille. Catégories et collection distinctes des tags si applicables. Définir les valeurs de prix faisant foi, cohérence du calcul et règles de publication. Les informations techniques et l’entreprise sont déterminées côté serveur. Les recommandations détaillées et défauts constatés figurent dans le Socle et le rapport -13 §6. La case de retenue 30 % n’est plus une condition financière de publication ; sa suppression ou nouvelle signification visible reste à approuver. Conservation de la saisie en cas d’expiration de session à concevoir ; une sauvegarde refusée n’est jamais annoncée réussie. Pas de refonte du design ni changement visuel non approuvé.

![Recherche commune catalogue et stock](./images/conception/sku.png)

#### B-04 · F-10 — Enregistrement et consultation privée des brouillons

**Objectif :** l’Administrateur magasin peut commencer une fiche, la sauvegarder **avec son seul nom**, quitter Seller, puis la retrouver et la compléter ultérieurement. Le produit reste marqué **« Draft »** dans son catalogue.

**Protection :** un brouillon incomplet ne doit pas apparaître dans la boutique publique, la recherche publique ou les recommandations. Le bouton **« Ouvrir »** ne doit pas publier la fiche : il doit mener à une consultation **privée** ou à l'écran adapté pour l’Administrateur magasin, selon le parcours retenu lors de la réalisation.

**Validation sur site :** sauvegarder une fiche partielle, quitter et rouvrir Seller, retrouver son contenu, continuer la saisie puis éventuellement publier. Confirmer qu'un visiteur ne peut pas la consulter avant publication ; compléter si nécessaire par un test d'accès direct.

#### B-05 · F-11 — Modification d'un produit existant, avec recherche par SKU

**Objectif :** modifier une fiche sans créer un deuxième produit ni perdre les informations non touchées : nom, description, prix, variantes, stocks, tags et images selon ce qui a effectivement été édité. Après enregistrement, la fiche conserve son identité et ses liens Medusa.

**Décision du 29/11/2026 :** pour retrouver facilement une fiche, l’Administrateur magasin dispose d'une **liste déroulante des SKU** ; **une recherche avancée n'est pas demandée**. En choisissant un SKU, le système retrouve la variante et **le produit auquel elle appartient**, puis ouvre la fiche de ce produit en modification. Le formulaire ne doit pas confondre produit entier et variante sélectionnée : par exemple, choisir `TSHIRT-01-M` ouvre le produit « T-shirt » portant aussi ses autres tailles.

**Préparation V2 à conserver :** la recherche par SKU doit passer par une opération commune, réutilisable et centralisée. La V1 n’a pas à décider définitivement si le futur distinguera un **SKU interne** et une **référence fournisseur** ; elle doit simplement éviter de supposer partout dans le code que le SKU affiché à l’Administrateur magasin restera éternellement l’unique identifiant global.

**Validation sur site :** sélectionner un SKU dans la liste, charger la bonne fiche, changer certaines données, enregistrer, recharger et vérifier que les changements persistent **sans modifier ni effacer les autres variantes/champs**.

#### B-06 · F-12 — Suppression d'un produit, avec recherche par SKU

**Objectif :** supprimer un produit à la demande de l’Administrateur magasin, en conservant le **dialogue de confirmation** de l'interface et les contrôles de propriété. Les références et médias sont traités avec les mécanismes Medusa/R2 et **F-19**, sans supprimer une image encore utilisée ailleurs.

**Décision du 29/11/2026 :** la **même simplicité de recherche** est attendue pour la suppression : une **liste déroulante de SKU** suffit pour localiser le produit. Le SKU sélectionné sert à retrouver le **produit parent**. **Avant confirmation, préciser clairement qu'il s'agit de supprimer le produit et ses variantes, pas simplement la variante dont le SKU a été choisi** ; ne rien supprimer silencieusement. Si la suppression isolée d'une variante devient nécessaire, elle devra être distinguée du bouton de suppression du produit, sans la présumer dans cette action.

**Validation sur site :** sélectionner le produit par SKU, ouvrir l'alerte, vérifier que l'annulation ne change rien, puis confirmer la suppression d'un produit de test et constater qu'il disparaît du catalogue. Les autorisations et le cycle de vie des images sont validés par tests techniques ciblés.

#### B-07 · F-13 — Tags de l’entreprise et des produits

**Objectif :** conserver la gestion des mots-clés de l'ancien formulaire : **créer, sélectionner, retirer, filtrer et retrouver** des tags comme « été », « coton », « sport » ou « promotion ».

**Distinction :** la **liste personnelle de l’Administrateur magasin** doit pouvoir inclure des tags préparés mais non encore utilisés ; elle ne peut donc pas être reconstruite uniquement à partir des tags des produits. Les associations effectives avec les fiches s'appuient sur les tags de catalogue Medusa, tandis que la liste personnelle est conservée dans les données du profil Seller.

**Validation sur site :** préparer des tags, les associer à un produit, les filtrer et les modifier ; revenir après déconnexion/reconnexion pour vérifier que les tags personnels et les associations produits persistent correctement.

#### B-08 · CSV — Import groupé initial de produits et de stocks

**Objectif :** proposer sous **« Ajouter un produit »** le bouton **« Importer un CSV »**, de même style, et un **modèle CSV téléchargeable**. Le commerçant peut reprendre des données issues d'un tableur ou d'un fournisseur et importer plusieurs produits en une seule intervention.

**Un seul fichier côté vendeur :** ce fichier contient les données produits, les variantes identifiées par **SKU**, les prix, les quantités de stock et des **références d'images**. Une ligne par variante constitue le principe proposé. Le serveur se charge de faire correspondre les opérations Catalogue et Inventaire de Medusa : il ne doit **ni demander un deuxième CSV pour les stocks ni imposer une seconde saisie manuelle**. Un CSV fournisseur devra correspondre au modèle retenu ou être converti ; aucune compatibilité automatique avec tous les fournisseurs n'est promise pour la version 1.

**Validation sur site :** importer un fichier comprenant plusieurs produits et variantes, puis retrouver les informations, les bonnes quantités et les associations d'images dans Seller et, après publication, sur les fiches publiques.

#### B-09 · CSV — Vérification, mise à jour, conflits et bilan

**Objectif :** l’Administrateur magasin sélectionne son CSV, voit un **récapitulatif avant toute écriture**, puis confirme **une seule fois**. Le récapitulatif distingue les nouveaux produits, les modifications proposées et les erreurs ou conflits ; un bilan final indique ce qui a été réellement enregistré.

**Stocks :** si une variante passe de 20 unités physiques à **15** dans le fichier, **15 est le nouveau stock total**, pas un ajout de 15. Une valeur **0** peut signifier une rupture, tandis qu'une cellule vide ne doit pas effacer une donnée existante. Les réservations et ventes en cours doivent rester protégées : un aperçu devenu périmé ou un conflit détecté doit empêcher une écriture aveugle. Les SKU dupliqués ou rattachés à un produit contradictoire sont refusés ; les produits absents du fichier ne sont pas supprimés.

**Mises à jour :** les colonnes modifiables doivent être définies explicitement dans cette action avant réalisation. La proposition technique initiale de Codex limite la mise à jour CSV des fiches existantes aux **prix de base EUR et aux stocks** ; **une modification groupée des descriptions ou images existantes n'a pas été demandée** et ne devient pas une exigence de première version. L'import **initial** de nouvelles fiches comprend, lui, leurs descriptions et images associées selon les données fournies.

**Échecs partiels :** si le traitement d'un fichier de 10 produits s'interrompt au sixième, l’Administrateur magasin doit savoir quels produits ont réussi, lesquels ont échoué et ce qui reste à examiner. Éviter les doublons ou relances répétées ; ne pas garantir un retour arrière intégral non démontré. Les fiches incomplètes restent en **brouillon** jusqu'à satisfaction des règles de publication.

**Validation sur site :** contrôler l'aperçu, la confirmation, le résultat réel des créations/mises à jour, les refus d'entrées invalides et le bilan. Les cas de réservation, concurrence et reprise justifient des tests techniques ciblés plutôt qu'un nouvel achat Stripe de bout en bout.

**Complément validé du 03/12 :** plusieurs lignes visant le même article d’inventaire et le même emplacement avec quantités absolues différentes = conflit ; valeurs identiques = une seule écriture. La recherche commune retrouve le parent et la variante ; le stock est résolu uniquement quand nécessaire. Un SKU inconnu en mise à jour est refusé. La confirmation recontrôle compte, contenu et état ; zéro n’est pas vide.

![Aperçu et confirmation CSV](./images/conception/csv.png)

#### B-10 · Médias — Images par URL fournisseur et R2

**Objectif :** la première version prend en charge les **URL d'images contenues dans le CSV**. Le fournisseur n'a pas besoin de donner des noms de fichiers parfaits, tant que le fichier identifie de manière fiable le produit et, si besoin, la couleur de chaque image.

**Traitement :** le serveur récupère les images autorisées puis les enregistre par le **File Module Medusa** vers **Cloudflare R2**, en respectant **F-19** et le suivi `managed_media`. Les fichiers doivent être associés au bon produit et aux bonnes couleurs, sans fabriquer de fausses URL R2 ni contourner le module de médias. Si une image est inaccessible ou son association ambiguë, l'erreur est signalée et une fiche incorrecte n'est pas publiée automatiquement.

**Frontière avec la version 2 :** l'import d'un **catalogue accompagné d'un dossier de photos** et l'exploitation des **GTIN/EAN** ou conventions **GS1** pour les références d'images restent des évolutions différées dans la TODO ; elles ne sont pas exigées pour fermer B.

**Validation sur site :** importer plusieurs produits avec des URL d'images différentes et vérifier sur les fiches le bon produit, la bonne couleur et la présence des médias dans le stockage géré par Medusa.

#### B-11 · Migration — Retrait complet des anciens services

**Objectif :** la boutique cesse d'utiliser **Firebase/Firestore**, y compris pour l'inscription, la connexion, le profil vendeur, les fiches produits et les anciens tests, et cesse d'utiliser directement **AWS S3** dans les parcours remplacés. Medusa/PostgreSQL et Medusa/R2 deviennent les systèmes de référence.

**Décision explicite du 29/11/2026 :** **aucune donnée historique Firebase/Firestore n'a besoin d'être conservée ni migrée** : anciens comptes, profils Seller, tags et produits exclusivement présents dans ces services peuvent être **abandonnés et supprimés**. Ne pas conserver une passerelle de connexion ou un comportement de secours Firebase. Cette autorisation métier lève la décision antérieurement ouverte sur le sort des anciennes données, **sans commander ici une opération immédiate sur un service externe**.

**Retrait technique :** après remplacement des fonctions actives, supprimer leurs imports, initialisations, dépendances et configuration Firebase inutiles, ainsi que les chemins S3 directs obsolètes ; adapter les tests concernés sans perdre les contrôles de sécurité. Les anciennes données ne doivent pas être confondues avec les produits du catalogue **déjà importés dans Medusa**, qui doivent rester utilisables.

**Validation sur site :** les parcours Customer et Administrateur magasin concernés fonctionnent sans Firebase ; un contrôle technique ciblé confirme l'absence de dépendances actives, tout en évitant de rouvrir les tests A2 sans lien concret avec cette migration.

#### B-12 · Sécurité — Droits de l’Administrateur magasin et opérations sensibles

**Objectif :** le serveur décide qui peut créer, modifier, supprimer ou importer des produits. Masquer un lien ou vérifier `sessionStorage.user.seller` côté navigateur ne constitue **pas** une protection suffisante.

**Règle de sécurité :** `/seller` est accessible comme **page de connexion**, mais **le catalogue Seller et les opérations sensibles** nécessitent des identifiants valides, une session reconnue, le rôle Administrateur magasin établi côté serveur et l'autorisation sur les produits concernés. Vérifier aussi l'accès direct aux routes, la liste de SKU, les fichiers CSV, les médias, la confirmation d'import et les erreurs ; aucun jeton ni privilège Admin Medusa ne doit être exposé au navigateur.

**Validation sur site :** l’Administrateur magasin autorisé peut travailler normalement ; un client ordinaire ou un visiteur ne peut pas accéder à l'administration ni modifier un produit. Les requêtes HTTP ciblées vérifient les refus et les protections que l'interface seule ne peut pas démontrer.

#### B-13 · Clôture fonctionnelle de la phase B

**Objectif :** constater que les fonctions **F-07 à F-13**, l'import CSV et les sécurités associées sont opérationnelles **en conditions normales**. Ce bilan ne crée pas de nouvelle fonctionnalité ni de nouvelle campagne de tests générale.

**Validation sur site :** avec le compte Administrateur magasin créé avant livraison, se connecter via `/seller` puis utiliser le catalogue ; créer une fiche, enregistrer et reprendre un brouillon, sélectionner un SKU pour modifier ou supprimer un produit avec confirmation, gérer les variantes et stocks, les images et les tags, importer un CSV et consulter son bilan. Les contrôles techniques portent uniquement sur les protections et intégrations réellement touchées.

**Non-régression :** le retrait de Firebase peut toucher l'authentification Customer ; les seuls parcours réellement affectés sont recontrôlés de façon **ciblée**. **Aucune revalidation générale d'A2 ni répétition des achats Stripe déjà validés** n'est demandée sans fait nouveau. Le bilan final distingue les validations sur site, les tests techniques réussis, les limites et les éventuelles décisions restantes.

### Préparation V1 et dépendances vers V2

**Décisions acquises et portée :** Seller MVDW natif, une entreprise exploitante et un seul compte Administrateur magasin actif en V1 ; comptes précréés par l’Administrateur technique dans la limite contractuelle. Une identité d’entreprise stable, distincte du gestionnaire, porte la propriété du catalogue, des stocks, des tags et des médias. Le changement de personne gestionnaire ne doit pas changer cette propriété. La conception du modèle et de l’authentification est validée le 03/12 ; la réalisation de B-01 a été validée localement le 06/12/2026 ; aucun moteur de rôles générique ni second compte actif n’est requis pour fermer B.

**Précision issue de B-01-CONCEPTION-MULTIBOUTIQUE-06 (Sol) :** Une entreprise exploitante par boutique, avec un identifiant stable distinct de celui du gestionnaire. L’appartenance des ressources au périmètre de la boutique découle de sa base dédiée : la proposition de Sol est de ne pas ajouter de `company_id` redondant sur chaque produit, variante, stock ou média. Les liens natifs Medusa, le périmètre des fiches gérables et les autorisations serveur restent à respecter. Les tags personnels inutilisés restent liés au profil d’entreprise ; les médias sont rattachés à la boutique dès leur import via le registre local `managed_media`, avec droits effectifs sur R2. Les imports locaux relèvent du contexte serveur de la boutique ; session, contenu, confirmation et reprise restent contrôlés. Les commandes et références historiques restent indépendantes du gestionnaire courant ; en V2 le compte Stripe historique doit être conservé. Ce modèle simplifié était une proposition de Sol, conservée pour mémoire. Arbitrage du 03/12/2026 : conserver un lien explicite Produit–Entreprise au niveau du parent (Module Link qualifié et appliqué en B-02 pour F-14, rattachement des futurs produits à traiter dans leurs parcours de création), sans dupliquer systématiquement company_id sur les variantes et stocks ; relations natives et autorisations restent nécessaires. La présence dans la base dédiée ne confère pas à elle seule un droit de modification ; l’Administrateur magasin gère la totalité du catalogue commercial local, selon ses droits ; le lien parent est conservé.

**Compléments techniques du plan à mettre en œuvre :**

- **B-01/B-12 :** distinguer la session du personnel de celle du Customer et contrôler le statut serveur. Le constat acquis #177 sur `emailpass` Medusa 2.19.0 signifie qu’un acteur Seller différent ne garantit pas, seul, deux secrets indépendants pour une même adresse. Le choix métier de l’identifiant dédié est arrêté le 01/12/2026 ; le provider personnel a été réalisé et l’indépendance des secrets et sessions a été validée pendant B-01. Aucune attribution de droits par égalité d’e-mails.
- **B-02/B-05/B-06 :** conserver les pages Seller et formulaire comme base visuelle et possibilité de repli, mais sans restaurer leurs anciennes routes ou opérations non protégées. Les 30 produits F-14 ont été attribués à l’entreprise en B-02 ; limiter la liste SKU et la résolution du produit parent au catalogue autorisé. Conserver les identités produit/variante et les références historiques utiles après suppression.
- **B-03/B-08 :** partager les opérations métier Catalogue/Inventaire/Médias entre formulaire et CSV. Contrôler variante, article d’inventaire et emplacement autorisé, sans répartir arbitrairement un stock global. Cette mutualisation vise les besoins B existants, sans framework d’import générique.
- **B-04 :** maintenir toutes les exclusions publiques des brouillons, y compris les accès par identifiant ; aucun changement de critère.
- **B-07 :** la liste dite « personnelle du vendeur » appartient à l’entreprise ; elle conserve les tags inutilisés, indépendamment du gestionnaire. Les associations aux produits Medusa restent distinctes.
- **B-09 :** aperçu sans écriture métier, confirmation autorisée liée au contenu, recontrôle de l’état courant, protection contre la double application et bilan de reprise. Le mécanisme de concurrence reste à décider sur les opérations retenues. Toutes les règles détaillées existantes sont conservées : fichier unique, stock absolu, zéro distinct du vide, réservations, aucun effacement des absents, doublons refusés, brouillons, erreurs partielles et absence de promesse de retour arrière intégral.
- **B-10 :** propriétaire du média établi dès l’import, même en attente d’association ; réutiliser F-19 et `managed_media`, avec contrôles des URL, redirections et fichiers reçus. L’isolation de plusieurs espaces R2 relève de V2.
- **B-11/B-13 :** retirer le legacy après remplacement effectif, puis valider uniquement les parcours Customer réellement touchés. AUTH-01 sans fusion et AUTH-02 avec preuve restent protégés ; la réserve AUTH-02 demeure passive, sans investigation nouvelle en l’absence de symptôme.

**Frontière ferme :** ne pas modifier le checkout pour anticiper Connect. L’identité de l’entreprise exploitante ne doit pas dépendre du gestionnaire ou du produit courant ; le traitement des commandes et responsabilités financières est précisé dans C/V2 au besoin, sans migration préventive des commandes en B. La preuve multi-boutiques, la page commune et Connect ne sont pas des conditions de clôture B.

**Dépendances proposées, sans renumérotation ni déplacement de phase :** arrêter B-01 et les règles transversales B-12 avant les écritures Seller ; B-02 fournit le catalogue, B-03/B-04 les opérations communes, B-05/B-06/B-07 les fonctions associées ; B-08/B-09 dépendent des opérations communes et de B-10 pour les images. B-12 accompagne ces actions, sans attendre la fin pour sécuriser les routes. B-11 retire chaque dépendance après son remplacement ; B-13 consolide les résultats. C puis D restent à leur place.

### Traçabilité des ajustements B-01 à B-13

Cette matrice décrit les écarts par rapport à la rédaction du 30/11/2026, leur justification et leurs limites. Les harmonisations reprennent des décisions déjà acquises ; les propositions ci-dessous retracent la préparation du plan. Les choix validés sont précisés dans B-01 et dans les sections de chaque action ; B-01 est validée en conditions normales sur le site local et les actions suivantes restent à valider. Aucune action B ajoutée, supprimée ou renumérotée ; aucun critère de phase A modifié.

| Réf. | Changement précis du tableau ou des explications | Raison, impact V1 et dépendance V2 |
|---|---|---|
| B-01 | Remplace dans le tableau la « demande » par la connexion au compte précréé ; explicite entreprise stable/gestionnaire distinct et validation de leur lien. La question legacy n’est plus présentée comme indécise. | Résout le décalage avec la décision du 29/11 ; évite d’attribuer l’entreprise à une personne ou à un Customer. Prérequis des droits B et de chaque boutique V2 ; identité/session à décider avant code. L’intitulé historique F-07 est conservé dans les explications. |
| B-02 | Précise les 30 produits F-14, leur rattachement à l’entreprise, la conservation des pages comme base/repli sans routes legacy ; ajoute le contrôle ciblé d’attribution. | Évite un catalogue universel ou une attribution par e-mail ; dépend de B-01, réutilisable dans chaque instance V2. Aucune nouvelle boutique en V1. |
| B-03 | Ajoute opérations métier communes formulaire/CSV et chaîne variante/inventaire/emplacement autorisé, avec contrôle ciblé. | Évite deux règles de stock/publication ; prépare B-08/B-09 et leur réutilisation V2. Aucun changement de design supplémentaire. |
| B-04 | Tableau et critère conservés ; rappel du refus public par identifiant. | Protection existante des brouillons maintenue ; réutilisable par boutique sans nouvelle exigence multi-boutiques en B. |
| B-05 | Tableau et critère conservés ; précise que la liste SKU et le produit parent restent dans le catalogue autorisé. | Applique les droits B-01/B-02 à la recherche déjà décidée ; aucune recherche avancée ajoutée. |
| B-06 | Tableau et critère conservés ; précise le périmètre SKU et les références historiques utiles. | Maintient confirmation, propriété et F-19 après suppression du produit ; aucune suppression isolée de variante présumée. |
| B-07 | Explicite la propriété entreprise des tags personnels, y compris inutilisés ; ajoute contrôle du rattachement indépendant du gestionnaire. | Évite leur perte lors d’un changement de personne ; dépend de B-01 et conserve les interactions existantes. Aucun partage global entre boutiques ajouté. |
| B-08 | Ajoute opérations communes avec B-03, rattachement de l’import et contrôle de cohérence formulaire/CSV. | Même règles métier pour les deux entrées ; dépend de B-03/B-10. Aucun second CSV ni adaptateur fournisseur universel. |
| B-09 | Explicite le lien entreprise/session/contenu, recontrôle avant écriture et prévention de double application ; ajoute les refus correspondants à la validation ciblée. | Rend vérifiables les protections de confirmation/reprise déjà demandées ; dépend de B-08 et B-12. Stock absolu, réservations et toutes règles CSV conservés. |
| B-10 | Ajoute propriété dès l’import avant association au produit et contrôle ciblé correspondant. | Évite les médias sans propriétaire ; dépend de B-01/F-19. Les permissions entre espaces R2 sont réalisées en V2. |
| B-11 | Harmonise la réserve « sans décision » avec l’abandon déjà autorisé ; explicite absence de secours Firebase et maintien des produits Medusa. Modalité de validation conservée. | Supprime l’ambiguïté du tableau sans ordonner une opération externe ; remplacement effectif préalable et non-régression Customer ciblée. |
| B-12 | Explicite session Seller distincte, statut, ressources associées et fichiers HTML statiques ; ajoute refus par identifiant et session révoquée. | Le constat #177 sur le service des fichiers statiques justifie ce périmètre ; filtrer une liste seule ne protège pas les mutations. Transversal à B, sans moteur de rôles ni activation V2. |
| B-13 | Tableau et critère conservés ; bilan incluant les seuls compléments B effectivement réalisés. | Aucun achat Stripe répété ni campagne A2/A3 générale. La validation multi-boutiques reste dans V2. |

**Complément de traçabilité du 01/12/2026 — concertation Sol :** B-01 : choix de l’identifiant dédié validé ; B-02/B-03/B-05/B-06 : rattachement durable par le périmètre de la boutique proposé plutôt que des liens individuels redondants ; B-07 : tags inutilisés dans le profil entreprise ; B-08/B-09 : contexte local et contrôles de confirmation conservés, y compris refus après révocation ; B-10 : registre local `managed_media` et droits R2 ; B-12 : contrôle Seller commun sans affaiblissement des protections. Cette clarification ne supprime aucun résultat attendu et ne change ni les treize références B ni la phase A. Le modèle simplifié est historique ; le lien parent est retenu le 03/12.

**Suppressions :** aucune idée ni décision supprimée ; aucune proposition de suppression supplémentaire en attente. L’ancien parcours libre « Devenir vendeur » reste tracé en B-01 comme comportement historique déjà remplacé par la décision du 29/11/2026. La protection des données historiques reste subordonnée à une décision : celle concernant Firebase/Firestore est désormais explicitement rappelée. L’autorisation documentaire du présent appel ne vaut pas autorisation d’opération sur les services.

## 7. Phase C — Fonctions métier complémentaires

**État : ⬜ À venir.**

Retours, remboursements, e-mails, promotions, transporteurs et marketing. Ces fonctions ne sont pas ajoutées artificiellement aux critères de clôture A3 ou B.

### Espace Service Client

En phase C, le **Service Client** utilisera un espace de consultation distinct. Les noms envisagés sont `/service-client` et `service-client.html`. Il pourra rechercher et suivre les commandes de sa boutique, consulter les états de paiement, de livraison et les informations nécessaires sur les anomalies, puis transmettre les demandes à l’Administrateur magasin. Il ne modifie aucune donnée commerciale, ne déclenche ni annulation ni remboursement et n’accède pas à Medusa Admin. Les deux interfaces pourront réutiliser les lectures de commandes côté serveur, avec les permissions du compte. L’Administrateur magasin peut assurer cette assistance avec son propre compte. Sa faculté de créer des comptes Service Client dans le plafond contractuel reste à définir en C.

**Articulation proposée avec V2 :** les fonctions réalisées en C doivent rester liées à l’entreprise et aux commandes de la boutique. Préciser l’autonomie de l’Administrateur magasin pour commandes, expéditions, retours et remboursements avant leur ouverture en V2 ; ne pas déplacer ces fonctions dans B. Le propriétaire historique d’une commande ne doit pas dépendre du gestionnaire courant ni de l’existence actuelle du produit.

## 8. Phase D — Déploiement et réutilisation

**État : ⬜ À venir.**

Infrastructure, sécurité, sauvegardes et réutilisation du Socle MVDW. Cette phase conserve son ordre après la phase C.

**Articulation V2 :** conserver un code source commun ; les instances Express/Medusa, bases et rôles SQL seront séparés par boutique. La définition détaillée du déploiement, des sauvegardes par boutique et de l’isolation secrets/médias est différée à la demande de l’utilisateur, le chiffrage illustratif du 02/12 est documenté dans Infrastructure, les devis et dimensionnements réels restent différés. Cette attente ne supprime ni D ni les protections requises avant mise en production.

### Nettoyage automatique des paniers invités abandonnés

**Décision validée le 30/11/2026 — à réaliser pendant la phase D, avant mise en production :**

- **Conservation pendant 7 jours après la dernière activité du panier invité**, puis suppression automatique s'il est devenu inactif pendant cette durée.
- **Aucune suppression immédiate** simplement parce que l'invité ferme un onglet ou son navigateur : sa capacité à retrouver le panier à leur réouverture a été **validée sur site le 30/11/2026** et doit être conservée pendant la période autorisée.
- **Exclusion des paniers associés à une commande ou à un paiement en cours** : le nettoyage ne doit pas perturber ces opérations.
- **Maintien de la séparation AUTH-01** : lorsqu'un invité se connecte à un Customer existant, le panier Customer est restauré sans fusion ; l'ancien panier invité ne réapparaît pas automatiquement après une nouvelle déconnexion. Son éventuel nettoyage ultérieur suit la règle des 7 jours, sans suppression déclenchée par la connexion.
- **Validation ciblée lors de la réalisation** : vérifier que les paniers inactifs éligibles sont supprimés et que les paniers encore actifs ou liés à une commande ou à un paiement en cours sont préservés.

Cette règle est **approuvée mais non encore implémentée**. Elle ne modifie ni les actions ni les critères de clôture de la phase A ou de la phase B révisée et ne bloque pas A3-03.

## 9. Évolutions reportées et frontière avec la version 2

Les idées suivantes restent consignées dans la **TODO privée**, comme pistes différées au-delà de V1, **sans devenir toutes obligatoires en V2** ni conditions de clôture A3 ou B :

- Import d'un **catalogue accompagné d'un dossier d'images** avec correspondance aux produits.
- Exploitation des références **GTIN/EAN** et des **conventions GS1 pour référencer les images par produit**.
- Adaptation avancée des fichiers fournisseurs (Excel/CSV) aux formats du catalogue.
- **Lecteurs de codes-barres** pour la gestion des stocks.
- **Connexion ou synchronisation avec un logiciel de gestion**, un ERP ou une caisse.
- Passage à **deux ou trois commerçants indépendants** : l’idée auparavant éventuelle devient une cible V2 validée, avec instances Express/Medusa séparées, une base et un rôle SQL par boutique, code commun et Customers indépendants. **Aucune marketplace multivendeur à développer dans la première version**.

La [Feuille de route multivendeur](<Feuille de route multivendeur.md>) porte le **plan V2 proposé** : page commune dès le deuxième vendeur, boutiques et paniers indépendants, autonomie métier et intégration Connect différée dont la compatibilité effective reste non démontrée. Les sous-domaines et modalités contractuelles/financières détaillées attendent arbitrage. B+ reste future, A conditionnelle et A+ différée ; voir Socle. Le plan attend examen ChatGPT puis validation utilisateur, sans autoriser son exécution.

**Références conservées :** acquis [#175](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/175), étude [#176](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/176), [rapport #177](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/177#issuecomment-7313188226) et [contexte #178](https://github.com/HALLneufmilles/chatgpt-codex-bridge/issues/178). Les restrictions documentaires contradictoires de #178 sont remplacées par B-01-CONCEPTION-MULTIBOUTIQUE-05 ; les analyses acquises ne sont pas recommencées.

**La première version doit rester une boutique mono-vendeur entièrement fonctionnelle**, comprenant création manuelle des fiches Seller et import CSV unique des produits et stocks, avec images par URL fournisseur selon les règles de la phase B.
