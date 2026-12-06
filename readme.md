# Projet e-commerce — Storefront + Medusa + PostgreSQL

**Version : v6**\
**Date de publication : 06/12/2026**

<a id="table-des-matieres"></a>

## Table des matières
- [Suivi des modifications](#suivi-des-modifications)
- [Utilisation quotidienne — à lire en premier](#utilisation-quotidienne)
  - [1. Démarrer les conteneurs existants](#demarrage-quotidien)
  - [2. Démarrer l’écouteur Stripe](#ecouteur-quotidien)
  - [3. Chrome DevTools et Pont (si utilisés)](#debugging-chrome)
    - [À quoi sert le Pont ChatGPT–Codex ?](#role-pont)
    - [Activer le débogage à distance de Chrome](#activer-debugging)
    - [Démarrer ou reprendre le Pont](#demarrer-pont)
    - [Utiliser le Pont pendant une Mission](#utiliser-pont)
    - [Mettre en pause ou arrêter le Pont et Chrome DevTools](#arreter-pont)
  - [4. Pendant le développement](#developpement-quotidien)
  - [5. Lancer les tests](#lancer-les-tests)
  - [6. Arrêter le projet](#arret-quotidien)
  - [7. Arbre de décision rapide](#arbre-decision-rapide)
- [Administration de l’accès magasin](#administration-de-lacces-magasin)
- [Identifiant de test](#identifiant-de-test)
- [Documents du projet et localisation](#documents-du-projet)
- [1. Qu'est-ce que Medusa ?](#medusa)
- [2. Objectif de la migration](#objectif)
- [3. Architecture locale en un coup d'œil](#architecture-locale)
- [4. Comprendre les principales commandes Docker Compose](#commandes-compose)
- [5. Storefront `server-dev`](#server-dev)
- [6. Medusa](#service-medusa)
- [7. PostgreSQL](#postgresql)
- [8. Stripe Checkout en local](#stripe-local)
- [9. Tests de non-régression](#tests)
  - [Catalogue Seller et catalogue public](#catalogue-seller-et-catalogue-public)
- [10. Logs et diagnostics rapides](#logs)
- [11. `server-prod`](#server-prod)
- [12. Commandes destructives / données](#commandes-dangereuses)
- [13. Résumé des règles à retenir](#regles)
- [14. Pour aller plus loin](#details)

---

<a id="suivi-des-modifications"></a>

## Suivi des modifications

| Version | Date de publication | Modification | Chapitre / paragraphe concerné |
|---|---|---|---|
| v6 | 06/12/2026 | Catalogue de l’Administrateur magasin B-02 validé localement, commandes transitoires et tests F-08/F-14. Renvois vers le Socle v7 et l’Infrastructure v16. | Administration de l’accès magasin, § 9 et références documentaires |
| v5 | 06/12/2026 | Administration du personnel B-01, mise en service locale protégée, parcours et commandes de test. Renvois vers le Socle v6 et l’Infrastructure v15. | Administration de l’accès magasin ; tests ; documents du projet |
| v4 | 04/12/2026 | Actualisation des 13 renvois vers le Socle v5 et l’Infrastructure v14 à la suite de la consolidation documentaire du 04/12/2026. Aucune modification des procédures, commandes ou règles techniques. | `Documents du projet et localisation` ; chapitres 1, 2, 3, 4, 6, 7, 8 et 14 |
| v3 | 21/11/2026 | 20/11/2026 — Consolidation de la procédure quotidienne validée, y compris après veille prolongée ; démarrage, santé Medusa, écouteurs Stripe, débogage à distance Chrome et rôle du Pont, commandes de démarrage/pause/reprise/arrêt et règles de transmission, arrêt, diagnostic Stripe et état du verrouillage invité (Express fermé, Medusa encore autorisé). Clarification des commandes génériques et des versions documentaires. Le double verrouillage approuvé reste à réaliser. | `Utilisation quotidienne`, `Documents du projet`, chapitres 3 à 8 et 10 à 14 (renvois et avertissements ciblés) |
| v3 | 21/11/2026 | 20/11/2026 — Commandes de reprise de l’infrastructure réelle locale sous configuration A2 et autorisation explicite du paiement invité dans Express. Validation locale initialement en attente, désormais acquise pour la reprise et la transition Express (voir ligne précédente). | `Utilisation quotidienne` |
| v2 | 30/10/2026 | Ajout des tests ciblés Phase A (Playwright, unitaires et intégrations) ; distinction entre simulation et PostgreSQL réel ; statut Checkout invité, procédure prudente de migration Medusa et mise à jour des références documentaires. | `Utilisation quotidienne — Lancer les tests`, `Documents du projet`, `Medusa`, `PostgreSQL`, `Stripe Checkout en local`, `Tests de non-régression`, `Pour aller plus loin` |
| v1 | 09/10/2026 | Première version suivie : mise à jour de la référence Playwright à 35 scénarios déclarés, ajout de l’inventaire actuel des tests, ajout des identifiants de test et mise à jour des références vers la documentation Infrastructure actuelle. | `Utilisation quotidienne — Lancer les tests`, `Identifiant de test`, `Documents du projet et localisation`, `Tests de non-régression`, références Infrastructure |

---

> **Schémas :** les images du README sont stockées dans `./docs/images/architecture/`.

<a id="utilisation-quotidienne"></a>

## Utilisation quotidienne — à lire en premier

Cette section rassemble uniquement ce qu'il faut pour reprendre le projet, travailler, tester et l'arrêter sans devoir relire toute la documentation.

**Procédure de référence au 20/11/2026 : infrastructure réelle locale sous configuration A2.** Elle a été validée après un cycle `stop` / `start`, puis après une veille prolongée du PC. Elle ne concerne ni le laboratoire A2 jetable ni un déploiement public. Toutes les commandes de cette procédure se lancent dans PowerShell depuis la racine du projet, sauf indication contraire.

<a id="demarrage-quotidien"></a>

### 1. Démarrer les conteneurs existants

Ouvrir Docker Desktop si nécessaire et attendre que Docker Engine soit disponible. Dans un terminal VS Code, à la racine du projet :

```powershell
docker --context desktop-linux compose --project-name ecom-modern-dockerise -f compose.yaml start postgres medusa server-dev
docker --context desktop-linux compose --project-name ecom-modern-dockerise -f compose.yaml ps
```

PostgreSQL doit être `Healthy`, Express et Medusa démarrés (`Started` / `Up`). Attendre que Medusa ait terminé son initialisation, puis exécuter **séparément** :

```powershell
Invoke-RestMethod http://127.0.0.1:9000/health
```

Résultat attendu : `OK`. Si Medusa vient de démarrer et que la connexion échoue, attendre son initialisation avant de refaire le contrôle. Si l'erreur persiste, examiner les logs ; ne pas recréer les conteneurs pour un simple délai.

Accès utiles sous configuration A2 :

```text
Storefront :     http://127.0.0.1:5000
Medusa :         http://127.0.0.1:9000
Medusa Admin :   http://127.0.0.1:9000/app
Medusa health :  http://127.0.0.1:9000/health
```

`start` réutilise les mêmes conteneurs et leur configuration enregistrée, notamment l'autorisation du paiement invité. Il ne reconstruit ni image ni conteneur. Si un conteneur manque, interrompre la reprise et identifier la configuration à restaurer. **Ne pas utiliser `up`, `up --build`, `-GuestStep5` ou `-SynchronizeSecret` comme commandes quotidiennes.** Les commandes Compose génériques des chapitres suivants ne suffisent pas à recréer la configuration A2.

<a id="ecouteur-quotidien"></a>

### 2. Démarrer l’écouteur Stripe

Pour le parcours Stripe Checkout A2 habituel (Customer ou invité en mode test), ouvrir un **terminal PowerShell distinct** à la racine du projet :

```powershell
& .\experiments\pay-isolation\listen-a2-checkout.ps1
```

Résultat attendu :

```text
A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True
```

Laisser ce terminal ouvert pendant les essais et les traitements de paiement. L'écouteur relaye les événements Stripe vers `http://localhost:9000/hooks/stripe-checkout` (Medusa). Un webhook reçu avec HTTP 200 confirme sa réception/acceptation HTTP ; la création de la commande doit être appréciée séparément selon le scénario.

**Un seul écouteur Stripe à la fois.** Pour les tests spécifiques de l'ancien parcours PaymentIntent, arrêter d'abord l'écouteur A2 avec `Ctrl+C`. La route native distincte est `/hooks/payment/stripe` :

```powershell
stripe listen --forward-to localhost:9000/hooks/payment/stripe
```

Cette seconde commande est réservée à ce parcours spécifique, avec sa propre configuration de signature à vérifier avant le test. Elle n'est pas nécessaire pour un achat Checkout A2 ; ses protections ne sont pas toutes validées. L'ancienne commande de relais vers Express (`/stripe-checkout/webhook`) est conservée comme référence historique au chapitre 8, et ne doit pas être utilisée pour A2.

**En cas de divergence constatée du secret Stripe uniquement** : arrêter tout écouteur actif, puis lancer le diagnostic :

```powershell
& .\experiments\pay-isolation\listen-a2-checkout.ps1 -DiagnoseOnly
```

Le diagnostic affiche les correspondances `CLI_MATCHES_BACKEND`, `COMPOSE_MATCHES_BACKEND` et `CLI_MATCHES_COMPOSE`, sans afficher les secrets. Si Compose et Medusa concordent mais pas Stripe CLI, vérifier notamment le compte utilisé. Lorsque le diagnostic le justifie, après accord pour la recréation ciblée de Medusa :

```powershell
& .\experiments\pay-isolation\listen-a2-checkout.ps1 -SynchronizeSecret
```

Résultat attendu : `A2_SIGNING_SECRET_SYNC=SUCCESS ACCOUNT_MATCH=True BACKEND_HEALTH=SUCCESS`. Relancer ensuite l'écouteur normal. La synchronisation cible Medusa seul et doit préserver la configuration invitée ; ne pas la lancer préventivement. Si le diagnostic refuse la configuration, ne pas contourner ni répéter à l'identique. La cause historique de la divergence du secret reste inconnue ; voir Infrastructure § 16.7 et § 16.20.

<a id="debugging-chrome"></a>

### 3. Chrome DevTools et Pont (si utilisés)

<a id="role-pont"></a>

#### À quoi sert le Pont ChatGPT–Codex ?

Le **Pont** est un outil de collaboration distinct du projet e-commerce, situé dans `ChatGPT-Codex-Bridge`. Il évite de copier manuellement chaque prompt de ChatGPT vers Codex et chaque rapport de Codex vers ChatGPT. Il ne fait pas partie de l'infrastructure de la boutique et n'est pas nécessaire pour la faire fonctionner.

ChatGPT aide à concevoir la solution, rédige les prompts et examine les rapports. Codex travaille dans le dépôt e-commerce, modifie le code et exécute les tests autorisés. L'utilisateur conserve les décisions structurantes, les validations manuelles et les autorisations nécessaires. GitHub sert de canal de transmission ; le coordinateur local surveille les échanges ; Chrome DevTools permet de notifier la conversation ChatGPT ciblée dans le navigateur habituel.

```text
Utilisateur : décisions, autorisations, validations
                     │
                     ▼
ChatGPT ── prompt ──► issue GitHub du Pont ──► Codex
   ▲                         ▲                   │
   │                         └── rapport ────────┘
   └── notification Chrome ◄── coordinateur local
          ChatGPT lit le rapport et publie son accusé de réception
```

Le dépôt de transmission est [HALLneufmilles/chatgpt-codex-bridge](https://github.com/HALLneufmilles/chatgpt-codex-bridge), différent du dépôt e-commerce. Une issue transporte un prompt et ses rapports ; l'accusé de réception est publié sur la même issue. Les paramètres du modèle et de l'effort accompagnent chaque prompt. Le compteur de séquence (par exemple `4/5`) représente les prompts de la séquence, **pas** le pourcentage de quota Codex. La fin d'une séquence ne vaut ni fin de Mission ni validation humaine.

<a id="activer-debugging"></a>

#### Activer le débogage à distance de Chrome

Le débogage à distance (*remote debugging*) permet à Chrome DevTools de dialoguer avec le navigateur habituel. Il est indépendant de Docker Engine et de Stripe CLI. Ne l'activer que si le Pont est utilisé, et ne pas le confondre avec les DevTools classiques (`Ctrl+Maj+I`) servant à inspecter une page manuellement.

1. Ouvrir Chrome et la conversation ChatGPT destinée à recevoir les notifications du Pont.
2. Dans un autre onglet, ouvrir `chrome://inspect/#remote-debugging`.
3. Cocher « Allow remote debugging for this browser instance » (ou le libellé équivalent de la version installée). Vérifier l'indication du serveur local `127.0.0.1:9222` si elle est affichée.
4. Accepter la demande de connexion de Chrome si elle apparaît. Garder le navigateur et la conversation cible ouverts.

Ne jamais exposer le port de débogage au réseau. Le Pont doit utiliser le navigateur et la conversation prévus, et non un autre onglet choisi au hasard.

<a id="demarrer-pont"></a>

#### Démarrer ou reprendre le Pont

Ouvrir un terminal PowerShell **distinct des terminaux e-commerce et Stripe**, dans le dossier du Pont :

```powershell
Set-Location "$HOME\Documents\CODEUR\ChatGPT-Codex-Bridge"
```

Vérifier que la conversation attendue est celle configurée dans `conversation-cible.json`. Le contrôle de connexion et de ciblage déjà utilisé est :

```powershell
node .\signal-chrome.mjs
```

Si le client Chrome DevTools déjà installé nécessite une reconnexion, la procédure utilisée avec son interface `chrome-devtools` est la suivante (dans PowerShell) :

```powershell
chrome-devtools stop
chrome-devtools start --autoConnect
chrome-devtools list_pages
```

Accepter l'autorisation de Chrome s'il la demande. Vérifier la conversation cible ; ne pas envoyer de notification si le ciblage est incorrect ou si un brouillon utilisateur est présent. Si ces commandes ne sont pas reconnues, consulter la procédure d'installation du Pont : ne pas installer ou réinitialiser un outil au hasard.

Pour démarrer la surveillance, sur décision explicite de l'utilisateur :

```powershell
node .\coordinateur.mjs --auto
```

Garder ce terminal ouvert. `--auto` peut reprendre le suivi de la Mission existante ; il ne faut pas l'utiliser comme un démarrage automatique quotidien. Les commandes de gestion suivantes s'exécutent **dans un second terminal du dossier du Pont**, séparément et uniquement selon le besoin :

| Besoin | Commande |
|---|---|
| Consulter l'état et le compteur | `node .\coordinateur.mjs --etat` |
| Mettre en pause | `node .\coordinateur.mjs --pause` |
| Reprendre une Mission en pause, avec accord de l'utilisateur | `node .\coordinateur.mjs --reprendre` |
| Démarrer une nouvelle séquence de la même Mission, après décision | `node .\coordinateur.mjs --nouvelle-sequence` |
| Arrêter la surveillance | `node .\coordinateur.mjs --stop` |
| Ouvrir une nouvelle Mission (et non reprendre l'ancienne) | `node .\coordinateur.mjs --nouvelle-mission` |

Ne pas enchaîner ces commandes systématiquement. Une pause pour validation, une limite de séquence ou un blocage exige de respecter l'état affiché. Ne pas créer de nouvelle Mission ni réinitialiser Codex pour contourner une pause ou un quota. Une reprise ne constitue jamais l'autorisation d'une opération non validée.

<a id="utiliser-pont"></a>

#### Utiliser le Pont pendant une Mission

- ChatGPT publie le prompt sur le dépôt du Pont, avec les lignes `MODELE_CODEX` et `EFFORT_CODEX`, et présente son contenu avant publication. Le coordinateur facilite les échanges entre les deux assistants.
- Lorsqu'un rapport Codex est annoncé, ChatGPT lit intégralement le commentaire sur l'issue correspondante, puis y publie `Accusé de réception ChatGPT` et, sur une ligne distincte, `[bridge-ack:NUMERO:confirmed]` (remplacer `NUMERO` par le numéro de l'issue).
- Si une Mission avance normalement avec Codex Sol 6.1 ou supérieur, le prompt suivant transmis par le Pont comporte uniquement `Continue` comme instruction, avec les lignes modèle/effort obligatoires. Si Codex attend une action humaine ou une autorisation, ChatGPT guide l'utilisateur et attend son résultat. Les règles de collaboration et les protections du projet demeurent applicables.
- Les commandes de test e-commerce sont exécutées dans le terminal du **dépôt e-commerce**, pas dans celui du Pont. Après une validation, transmettre le résultat sans relancer des tests déjà acquis.

Le Pont est un moyen de transmission, pas une autorisation d'exécution ni un moyen d'augmenter le quota. La collaboration directe reste possible sans lui. Au 20/11/2026, le Pont est en pause ; ne pas le relancer simplement parce que les conteneurs ou Chrome ont redémarré.

<a id="arreter-pont"></a>

#### Mettre en pause ou arrêter le Pont et Chrome DevTools

Pour suspendre la Mission sans en créer une autre :

```powershell
node .\coordinateur.mjs --pause
```

Pour arrêter la surveillance avant de quitter le poste, utiliser `node .\coordinateur.mjs --stop` depuis le dossier du Pont, ou `Ctrl+C` dans le terminal de surveillance s'il tourne encore. Vérifier l'état réel avant la prochaine reprise. Le maintien apparent de l'état « actif » après une veille prolongée a été observé le 20/11 ; sa cause n'est pas établie. Ne pas supposer que l'arrêt des conteneurs arrête aussi le Pont.

Lorsque la connexion Chrome DevTools n'est plus nécessaire :

```powershell
chrome-devtools stop
```

Revenir à `chrome://inspect/#remote-debugging` et décocher l'autorisation de débogage à distance. Le Pont et le débogage à distance restent facultatifs pour l'usage quotidien de la boutique.

<a id="developpement-quotidien"></a>

### 4. Pendant le développement

#### Recharger Express ou Medusa

Pour un changement Express nécessitant uniquement le redémarrage du conteneur existant :

```powershell
docker --context desktop-linux compose --project-name ecom-modern-dockerise -f compose.yaml restart server-dev
```

Pour actualiser le JavaScript ou les styles du navigateur sans utiliser le cache : `Ctrl+Maj+R` dans Chrome. Si le changement concerne une dépendance construite, une image, le Dockerfile ou le backend Medusa chargé dans l'image, suivre la procédure de reconstruction/reconfiguration A2 validée pour la modification concernée, avec les trois fichiers Compose et les fichiers d'environnement protégés nécessaires. Ne pas lancer directement les exemples génériques `up --build` ci-dessous. Pour Medusa, vérifier `/health` après le rechargement ; une migration de schéma est une opération distincte soumise à autorisation.

#### Autoriser ou fermer le paiement invité en mode test

À utiliser seulement pour un essai local autorisé, pas à chaque démarrage. Pour ouvrir les nouveaux paiements invités dans Express :

```powershell
& .\experiments\pay-isolation\activate-a2-local.ps1 -GuestCheckout Enable
```

Résultat attendu : `GUEST_CHECKOUT=ENABLED`.

Pour les fermer dans Express :

```powershell
& .\experiments\pay-isolation\activate-a2-local.ps1 -GuestCheckout Disable
```

Résultat attendu : `GUEST_CHECKOUT=DISABLED`.

**Périmètre actuel (20/11/2026) :** ces options, utilisées seules, recréent uniquement `server-dev` avec `compose.yaml`, `compose.a2-local.yaml`, `compose.guest-local.yaml` et les environnements protégés reconnus. Medusa et PostgreSQL ne sont pas recréés. Le lanceur vérifie les conditions d'autorisation avant et après recréation ; Express est fermé par défaut lors d'une nouvelle création. Un simple `stop` / `start` conserve l'état enregistré.

L'activation et la désactivation Express ont été validées sur les services principaux. Après désactivation, le Checkout invité affiche le message d'indisponibilité et le bouton « Passez Commande » est désactivé ; la livraison et les totaux restent fonctionnels. La dernière lecture de configuration a donné Express `false` et Medusa `true` pour `MVDW_GUEST_CHECKOUT_ENABLED === 'local-a2'`. Le verrouillage simultané des deux services est approuvé mais **pas encore implémenté ni validé** ; les preuves de continuité après verrouillage et la clôture 6.4 restent ouvertes. Aucune ouverture publique n'est autorisée.

Si une reconfiguration Medusa nécessite réellement `-GuestStep5`, préciser `-GuestCheckout Enable` pour conserver l'autorisation Express ou `-GuestCheckout Disable` pour la retirer. Sans choix explicite, le lanceur prépare Express fermé et refuse de recréer un Express déjà autorisé. Cette opération de mise en service/reconfiguration n'est pas une commande de reprise quotidienne. La première transition du 20 novembre a remplacé la surcharge temporaire du 18 novembre.

<a id="lancer-les-tests"></a>

### 5. Lancer les tests

Suite Playwright complète :

```powershell
node .\node_modules\playwright\cli.js test
```

Tests ciblés :

```powershell
node .\node_modules\playwright\cli.js test f04-product-cart
node .\node_modules\playwright\cli.js test f05-checkout
node .\node_modules\playwright\cli.js test f06-payment-order
```

Baseline historique validée avant les ajouts Phase A :

```text
35 scénarios Playwright déclarés
Wishlist activée : 34 réussis, 1 ignoré
Wishlist désactivée : les deux scénarios F-17 conditionnels inversent leur statut
```

Le scénario ignoré est attendu : un seul des deux scénarios F-17 (`wishlist` ON ou OFF) s’exécute selon la valeur du feature flag. **Ces 35 scénarios constituent la baseline historique** ; les nouveaux tests Phase A sont documentés séparément, sans annoncer une nouvelle suite complète validée.

Tests Playwright ciblés Phase A, depuis la racine du dépôt (à lancer soi-même dans VS Code) :

```powershell
node .\node_modules\playwright\cli.js test tests/phase-a-stock-checkout.spec.js
node .\node_modules\playwright\cli.js test tests/phase-a-guest-checkout.spec.js
```

Tests unitaires ciblés du service interne et du médiateur des commandes invitées, depuis la racine :

```powershell
docker compose exec -T -w /medusa/apps/backend medusa npm run test:unit -- src/modules/guest-order-access/__tests__/guest-order-access.service.unit.spec.ts
docker compose exec -T -w /medusa/apps/backend medusa npm run test:unit -- src/api/__tests__/guest-order-access.unit.spec.ts
```

**Résultats du jalon :** 10/10 pour le service, 4/4 pour le médiateur et 7/7 dans une base PostgreSQL temporaire, soit **21/21** pour ces trois vérifications. Les tests de PostgreSQL ont été exécutés avant l'application de la migration à la base locale habituelle.

Les tests d'intégration utilisant une base temporaire ou des **fixtures** (données d'essai préparées pour reproduire un scénario) nécessitent un environnement soigneusement isolé. Consulter la procédure du chapitre 9 avant de les exécuter : ne jamais lancer une commande destructive ou une migration de test contre la base de développement habituelle `medusa`.

Test unitaire du webhook Stripe, depuis `medusa\apps\backend` :

```powershell
$env:TEST_TYPE = 'unit'
$env:NODE_OPTIONS = '--experimental-vm-modules'

node ..\..\node_modules\jest\bin\jest.js --config jest.config.js --silent --runInBand --forceExit --runTestsByPath src/__tests__/stripe-checkout-billing.unit.spec.ts
```

<a id="arret-quotidien"></a>

### 6. Arrêter le projet en fin de session ou avant veille prolongée

Ne pas interrompre volontairement un essai de paiement en cours sans avoir prévu la suite du traitement. Lorsque les essais sont terminés :

1. Arrêter l'écouteur Stripe actif avec `Ctrl+C` dans son terminal.
2. Si le Pont a été utilisé, le mettre en pause, arrêter sa surveillance et désactiver le débogage à distance Chrome lorsqu'il n'est plus nécessaire (voir rubrique 3). Sinon, le laisser en pause.
3. Dans un terminal PowerShell à la racine du projet, arrêter les trois conteneurs :

```powershell
docker --context desktop-linux compose --project-name ecom-modern-dockerise -f compose.yaml stop server-dev medusa postgres
```

Attendre les trois statuts `Stopped`. Tu peux ensuite mettre le PC en veille prolongée ou l'éteindre. Il n'est pas nécessaire de fermer Docker Desktop ou VS Code pour une simple veille prolongée.

`stop` conserve les conteneurs, leur configuration et le volume PostgreSQL. La session suivante reprend avec `start`. Ne pas utiliser `down` pour cette pause quotidienne. **Ne jamais utiliser `down -v` pour conserver les données** : `-v` supprime aussi les volumes et peut effacer la base PostgreSQL locale.

<a id="arbre-decision-rapide"></a>

### 7. Arbre de décision rapide

```text
Je reprends le projet sous configuration A2
│
├── Les conteneurs existent et ont seulement été arrêtés
│   └── start → ps → attendre Medusa → /health (OK)
│       → écouteur Stripe A2 (READY)
│       → Chrome remote debugging uniquement si Pont utilisé
│
├── Un conteneur manque / un down a été fait
│   └── Interrompre la reprise ; identifier la configuration A2 à restaurer
│       Ne pas lancer up avec compose.yaml seul
│
├── Le code Express nécessite un simple redémarrage
│   └── restart server-dev avec contexte et projet explicites
│
├── Le backend Medusa / une image / une dépendance doit être reconstruit
│   └── Appliquer la procédure A2 adaptée à la modification autorisée
│       (pas de up --build générique, ni de --no-cache sans cause concrète)
│
├── Stripe refuse pour divergence du secret
│   └── DiagnoseOnly → examiner → SynchronizeSecret si justifié et autorisé
│       → relancer l'écouteur normal
│
├── Je veux ouvrir / fermer les nouveaux paiements invités locaux
│   └── -GuestCheckout Enable / Disable (Express seulement à ce jour)
│
└── Je termine ma session
    └── Ctrl+C écouteur → arrêt du Pont/DevTools si utilisés → stop des services
        → attendre Stopped → veille prolongée ou arrêt du PC
```

---

<a id="administration-de-lacces-magasin"></a>

## Administration de l’accès magasin

L’**Administrateur technique** prépare la boutique, précrée le compte nominatif et assiste la récupération après vérification de l’identité. L’**Administrateur magasin** utilise ce compte dans `/seller`. L’entreprise demeure l’entité stable qui porte le profil commercial. Le compte identifie la personne qui agit pour elle. Le premier socle local limite le nombre de comptes à un.

**Précréer le compte et remettre le premier accès.** Dans le terminal PowerShell de VS Code, depuis la racine du dépôt, saisir l’identifiant dédié et les noms à conserver dans la base locale. La commande de code s’exécute dans un terminal privé interactif.

```powershell
$identifiant = Read-Host 'Identifiant dédié'
$nomComplet = Read-Host 'Nom complet'
$entreprise = Read-Host 'Nom de l’entreprise'
docker compose exec -w /medusa/apps/backend medusa ../../node_modules/.bin/medusa exec ./src/scripts/provision-store-staff.ts $identifiant $nomComplet $entreprise
docker compose exec -w /medusa/apps/backend medusa ../../node_modules/.bin/medusa exec ./src/scripts/manage-store-staff.ts code $identifiant
```

Le provisionnement accepte aussi, dans cet ordre, l’adresse, la présentation, le téléphone et l’e-mail commercial en arguments facultatifs. Remettre le code par le canal convenu à la personne identifiée. Sur [l’espace magasin local](http://127.0.0.1:5000/seller), elle choisit **Premier accès ou récupération**, saisit l’identifiant et le code à usage unique valable 30 minutes, puis choisit son mot de passe d’au moins 12 caractères. Elle se connecte pour consulter le profil. Le changement de mot de passe depuis le profil demande le mot de passe actuel et impose une reconnexion. **Se déconnecter** révoque la session courante.

**Récupération et statut.** Après vérification d’identité, relancer la commande `manage-store-staff.ts code` avec le même identifiant. Elle invalide les sessions antérieures et remet le compte en attente d’activation. Les opérations suivantes sont des commandes distinctes, à exécuter selon le besoin. Après `reopen`, générer un nouveau code. Un compte révoqué ne peut plus être utilisé.

```powershell
docker compose exec -w /medusa/apps/backend medusa ../../node_modules/.bin/medusa exec ./src/scripts/manage-store-staff.ts suspend $identifiant
docker compose exec -w /medusa/apps/backend medusa ../../node_modules/.bin/medusa exec ./src/scripts/manage-store-staff.ts reopen $identifiant
docker compose exec -w /medusa/apps/backend medusa ../../node_modules/.bin/medusa exec ./src/scripts/manage-store-staff.ts revoke $identifiant
```

**Mise en service locale sous A2.** Le contrôle `-Inspect` est en lecture seule. La commande d’installation s’utilise uniquement si les migrations B-01 sont en attente et si leur application sur `medusa` locale est explicitement autorisée. Une fois les deux migrations appliquées, le rafraîchissement recrée Medusa et `server-dev` en préservant les surcharges A2 et l’état du checkout invité.

```powershell
.\experiments\pay-isolation\install-b01-local.ps1 -Inspect
.\experiments\pay-isolation\install-b01-local.ps1
.\experiments\pay-isolation\activate-a2-local.ps1 -StaffAccessRefresh
```

**Tests B-01.** Chaque invocation du lanceur vise un PostgreSQL jetable et sélectionne un scénario isolé. L’image `postgres:15-alpine` doit déjà être disponible localement.

```powershell
.\medusa\apps\backend\scripts\test-staff-auth-postgres.ps1
.\medusa\apps\backend\scripts\test-staff-auth-postgres.ps1 -Provisioning
.\medusa\apps\backend\scripts\test-staff-auth-postgres.ps1 -Lifecycle
.\medusa\apps\backend\scripts\test-staff-auth-postgres.ps1 -Storefront
node .\node_modules\playwright\cli.js test tests/customer-session-restore.spec.js tests/sec01-existing-customers.spec.js tests/f17-wishlist.spec.js
```

Le résultat du 06/12/2026 est consigné au § 6 de la [Feuille de route](docs/Feuille%20de%20route.md#bilan-de-validation-b-01). Le fonctionnement est validé sur le site local.

**Catalogue de l’entreprise.** Après connexion sur [l’espace magasin local](http://127.0.0.1:5000/seller), l’Administrateur magasin retrouve les cartes des 30 produits F-14 rattachés à son entreprise. Survolez une carte pour afficher ses actions. **Ouvrir** affiche la fiche publiée. **Modifier** ouvre le formulaire prérempli du produit autorisé. **Supprimer** ouvre le dialogue du produit sélectionné, que vous pouvez fermer. Le serveur vérifie la session et le rattachement lors des accès directs au formulaire. Après déconnexion, cet accès affiche `Unauthorized`.

Les commandes suivantes conservent leur emplacement et signalent leur indisponibilité par un message et un curseur d’interdiction.

| Commande temporairement désactivée | Étape de réactivation |
|---|---|
| **Add Product** du catalogue | B-03 pour la création, la publication et le rattachement automatique |
| **Add Product** et **Save Draft** du formulaire de modification | B-05 pour la recherche par SKU et la sauvegarde des modifications |
| **Delete** du dialogue | B-06 pour la suppression effective, le traitement des références historiques et le cycle de vie des médias |

Le parcours est validé sur le site local. L’adaptation des anciens formulaires et la traduction des libellés anglais sont des travaux différés. Les résultats figurent dans le [bilan B-02 de la Feuille de route](docs/Feuille%20de%20route.md#bilan-de-validation-b-02).

<a id="identifiant-de-test"></a>

## Identifiant de test

Ces identifiants sont réservés aux tests locaux du projet :

```text
Login : user2@user.fr
Mot de passe : user256000
```

> ⚠️ Ne jamais remplacer ces identifiants de test par de véritables identifiants personnels, mots de passe, clés API ou secrets.

---

<a id="documents-du-projet"></a>

## Documents du projet et localisation

Les documents permanents du projet doivent être retrouvables depuis cette section.

| Document / fichier | Localisation dans le projet | Rôle |
|---|---|---|
| `README.md` | **racine du projet** | utilisation quotidienne, commandes, tests, rappels pédagogiques |
| `AGENTS.md` | **racine du projet** | règles opérationnelles permanentes données à Codex |
| `compose.yaml` | **racine du projet** | définition des services Docker Compose |
| `.env` | **racine locale uniquement — non commité** | secrets et variables d'environnement locales |
| `docs/CARTOGRAPHIE_FONCTIONNELLE.md` | dossier `docs/` | fonctionnement métier, fiches F-01 à F-19 et cible fonctionnelle |
| `docs/CODEX_PROJECT_BOOTSTRAP_v2.md` | dossier `docs/` | méthode générique de reprise / bootstrap d'un projet avec Codex |
| `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md` | dossier `docs/` | architecture détaillée, socle modulaire, évolution multi-vendeur, production, Docker/Compose, Stripe, stockage, fournisseurs et coûts |
| `docs/SOCLE_ECOMMERCE_MVDW_v7.md` | dossier `docs/` | règles métier et décisions du socle : panier, Customer, stock, Checkout et accès aux commandes invitées |
| `ChatGPT-Codex-Bridge` | dossier séparé du dépôt e-commerce | outil facultatif de collaboration ; voir [Chrome DevTools et Pont](#debugging-chrome) |
| `docs/images/architecture/` | dossier `docs/` | schémas utilisés par le README et la documentation Infrastructure |

### Quelle documentation consulter ?

```text
Je veux travailler aujourd'hui
→ README.md

Je veux connaître les règles de Codex
→ AGENTS.md

Je veux comprendre une fonction F-xx
→ docs/CARTOGRAPHIE_FONCTIONNELLE.md

Je veux comprendre l'architecture ou un choix technique en détail
→ docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md

Je veux retrouver les règles métier du socle et du Checkout invité
→ docs/SOCLE_ECOMMERCE_MVDW_v7.md

Je veux réutiliser notre méthode sur un autre projet
→ docs/CODEX_PROJECT_BOOTSTRAP_v2.md
```

> **Convention documentaire du projet : tout document permanent doit comporter une table des matières.**

---

<a id="medusa"></a>

## 1. Qu'est-ce que Medusa ?

**Medusa est le moteur e-commerce headless de la boutique.**

Le storefront reste le site visible par le client. Medusa prend progressivement en charge la logique e-commerce : produits, variantes, prix, stock, Cart, clients, commandes, promotions, paiements et retours.

![Qu'est-ce que Medusa et quel était notre objectif ?](./docs/images/architecture/01-medusa-overview.png)

Medusa n'est donc pas une nouvelle interface graphique à la place de notre boutique : il devient le **moteur métier** auquel le storefront se connecte.

> 📚 **Plus de détails :** `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md`, sections *Rôle des composants* et *Architecture locale / production*.

---

<a id="objectif"></a>

## 2. Objectif de la migration

Le projet part d'une boutique front déjà réalisée.

L'objectif retenu est de :

1. conserver le storefront existant ;
2. faire de **Medusa le moteur e-commerce** ;
3. utiliser **PostgreSQL** comme stockage durable des données e-commerce ;
4. utiliser les API Medusa pour le catalogue, les variantes, le stock, le Cart, le checkout et l'Order ;
5. utiliser Stripe en environnement de test avec un vrai parcours Stripe Checkout ;
6. supprimer progressivement Firestore et la manipulation directe d'AWS S3 ;
7. obtenir un démonstrateur qui se comporte comme une vraie boutique e-commerce.


### Deux contraintes à préserver pour la suite

La version opérationnelle actuelle reste **mono-marchand**, mais l'architecture ne doit pas nous enfermer dans ce modèle :

- le socle doit pouvoir évoluer plus tard vers une option **multi-vendeur limitée à 2 ou 3 vendeurs**, sans reconstruire le cœur e-commerce ;
- le futur socle MVDW doit être **configurable par modules/options** : un noyau obligatoire, des modules optionnels et des providers remplaçables.

Ces capacités ne sont pas toutes à implémenter maintenant. Elles servent de contraintes d'architecture pour éviter de rendre la migration actuelle difficile à faire évoluer.

La migration ne consiste donc pas à remplacer :

```text
requête Firestore
→ requête PostgreSQL équivalente
```

mais à déplacer progressivement la responsabilité métier vers Medusa :

```text
Storefront
    │
    ▼
Medusa
    │
    ▼
PostgreSQL
```

> 📚 **Plus de détails :** `docs/CARTOGRAPHIE_FONCTIONNELLE.md` pour les fonctions F-01 à F-19 et `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md` pour les décisions d'architecture.

---

<a id="architecture-locale"></a>

## 3. Architecture locale en un coup d'œil

Le tableau et les schémas ci-dessous présentent l'architecture générale. Sous configuration A2 actuelle, utiliser l'origine exacte `http://127.0.0.1:5000` pour le Checkout, Medusa sur `127.0.0.1:9000`, et PostgreSQL sur la publication locale `127.0.0.1:5432`. `server-prod` reste fermé ; le port 5228 n'est pas publié dans la configuration locale validée. Voir la procédure quotidienne en tête de document.

![Architecture locale du projet](./docs/images/architecture/02-local-architecture.png)

Le projet utilise Docker Desktop, qui fournit notamment :

- **Docker Engine** : construit les images, exécute les conteneurs et gère volumes/réseaux ;
- **Docker CLI** : reçoit les commandes `docker ...` ;
- **Docker Compose** : lit `compose.yaml` et orchestre les services.

`compose.yaml` est le **fichier de configuration** lu par Docker Compose.

### Services principaux

| Service Compose | Rôle | Accès local |
|---|---|---|
| `server-dev` | storefront / serveur Express de développement | `http://localhost:5000` |
| `server-prod` | même storefront en mode production locale | `http://localhost:5001` |
| `postgres` | PostgreSQL local | port `5432` |
| `medusa` | moteur e-commerce / Store API / Admin | `http://localhost:9000` |

Redis viendra plus tard si l'architecture en a réellement besoin.

### Service, image et conteneur

Un **service Compose** est une fiche de configuration.

Une **image** est l'environnement préparé.

Un **conteneur** est une instance réellement exécutée à partir d'une image.

![Du Dockerfile au conteneur](./docs/images/architecture/03-docker-build-flow.png)

> 📚 **Plus de détails :** `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md`, section *Architecture locale Docker / Docker Compose*. On y retrouve `build:`, `image:`, `target`, ports, volumes, noms d'images/conteneurs et différence local / production.

---

<a id="commandes-compose"></a>

## 4. Comprendre les principales commandes Docker Compose

> **Configuration A2 actuelle :** ces exemples génériques expliquent Docker Compose et les opérations historiques. Pour l'utilisation réelle locale, suivre la [procédure quotidienne](#utilisation-quotidienne). Ne pas créer/recréer un service avec `up`, `--build` ou une configuration Compose incomplète ; conserver les surcharges et environnements protégés A2.

Toutes les commandes ci-dessous se lancent depuis la **racine du projet**.

### `start`

```powershell
docker compose start postgres medusa server-dev
```

Utilise les conteneurs qui existent déjà.

Il ne reconstruit pas les images et ne recrée pas des conteneurs supprimés.

### `up -d`

```powershell
docker compose up -d postgres medusa server-dev
```

Demande à Docker Compose de créer/recréer ce qui est nécessaire puis de démarrer les services ciblés.

`-d` signifie *detached* : les conteneurs restent en arrière-plan.

### `--build`

```powershell
docker compose up -d --build medusa
```

Demande une reconstruction de l'image avant le démarrage.

À retenir :

```text
build: dans compose.yaml
→ explique COMMENT construire

--build dans le terminal
→ demande de reconstruire MAINTENANT
```

### `restart`

```powershell
docker compose restart server-dev
```

Redémarre un conteneur existant sans reconstruire son image.

### `stop`

```powershell
docker compose stop server-dev medusa postgres
```

Arrête les conteneurs mais les conserve.

### `down`

```powershell
docker compose down
```

Supprime les conteneurs et le réseau Compose. Après cela, `start` ne suffit plus.

> 📚 **Plus de détails :** `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md`.

---

<a id="server-dev"></a>

## 5. Storefront `server-dev`

> **Configuration A2 actuelle :** ces exemples génériques expliquent Docker Compose et les opérations historiques. Pour l'utilisation réelle locale, suivre la [procédure quotidienne](#utilisation-quotidienne). Ne pas créer/recréer un service avec `up`, `--build` ou une configuration Compose incomplète ; conserver les surcharges et environnements protégés A2.

### Créer / démarrer

```powershell
docker compose up -d server-dev
```

### Reprendre après un simple `stop`

```powershell
docker compose start server-dev
```

### Redémarrer

```powershell
docker compose restart server-dev
```

### Reconstruire

```powershell
docker compose up -d --build server-dev
```

### Logs

```powershell
docker compose logs -f server-dev
```

Quitter les logs avec `Ctrl + C` n'arrête pas le service.

### Vérifier Node dans le conteneur

```powershell
docker compose exec server-dev node -v
```

### Ouvrir un shell

```powershell
docker compose exec server-dev sh
```

Quitter :

```text
exit
```

---

<a id="service-medusa"></a>

## 6. Medusa

> **Configuration A2 actuelle :** ces exemples génériques expliquent Docker Compose et les opérations historiques. Pour l'utilisation réelle locale, suivre la [procédure quotidienne](#utilisation-quotidienne). Ne pas créer/recréer un service avec `up`, `--build` ou une configuration Compose incomplète ; conserver les surcharges et environnements protégés A2.

Accès local :

```text
http://localhost:9000
```

Healthcheck :

```text
http://localhost:9000/health
```

### Démarrer

```powershell
docker compose up -d medusa
```

### Reprendre

```powershell
docker compose start medusa
```

### Arrêter

```powershell
docker compose stop medusa
```

### Logs

```powershell
docker compose logs -f medusa
```

### Après une modification du backend Medusa

Le backend Medusa n'est pas monté en bind mount dans son conteneur.

Il faut donc reconstruire/recréer le service :

```powershell
docker compose up -d --build medusa
```

Puis vérifier `/health` avant un test fonctionnel.

**Une reconstruction de l'image n'applique pas automatiquement une nouvelle migration de schéma.** L'image contient le code ; PostgreSQL conserve ses tables dans un volume distinct. C'est un peu comme installer une nouvelle version du logiciel de gestion d'un magasin : cela ne construit pas tout seul les nouveaux rayonnages prévus dans le plan de l'entrepôt.

Les migrations Medusa demandent une vérification préalable : voir le chapitre « PostgreSQL » ci-dessous et le §15.12 de la documentation Infrastructure.

### Relation avec PostgreSQL

```text
Medusa
  │
  │ DATABASE_URL
  ▼
PostgreSQL
  │
  └── base "medusa"
      └── tables e-commerce
```

> 📚 **Plus de détails :** `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md`, notamment le rôle du serveur Medusa, du Worker, de PostgreSQL et de Redis.

---

<a id="postgresql"></a>

## 7. PostgreSQL

> **Configuration A2 actuelle :** ces exemples génériques expliquent Docker Compose et les opérations historiques. Pour l'utilisation réelle locale, suivre la [procédure quotidienne](#utilisation-quotidienne). Ne pas créer/recréer un service avec `up`, `--build` ou une configuration Compose incomplète ; conserver les surcharges et environnements protégés A2.

L'environnement local utilise l'image :

```text
postgres:15-alpine
```

Les données sont conservées dans le volume nommé `postgres-data`.

### Démarrer

```powershell
docker compose up -d postgres
```

### Reprendre

```powershell
docker compose start postgres
```

### Arrêter

```powershell
docker compose stop postgres
```

### Logs

```powershell
docker compose logs -f postgres
```

### Ouvrir `psql`

```powershell
docker compose exec postgres psql -U medusa -d medusa
```

Commandes utiles dans `psql` :

```text
\conninfo
\dt
\q
```

### Migrations Medusa : application contrôlée

Les migrations correspondent aux changements de structure de PostgreSQL : ajout d'une table, d'une colonne ou d'un index. Le code de migration est enregistré dans Git ; **les données du volume PostgreSQL ne le sont pas**.

Au jalon Phase A du 30/10/2026, les migrations `Migration20261026120000` et `Migration20261027160000` du module `guest-order-access` sont appliquées à la base locale `medusa`.

⚠️ **Ne pas lancer `medusa db:migrate` sans analyse préalable.** Dans ce projet, la commande standard peut aussi exécuter des scripts historiques qui touchent au catalogue, aux stocks ou à Stripe.

La commande sécurisée utilisée après audit était :

```powershell
docker compose exec -T -w /medusa/apps/backend medusa ../../node_modules/.bin/medusa db:migrate --skip-scripts --skip-links --skip-search --all-or-nothing
```

**Ce n'est pas une commande à relancer systématiquement :** elle applique toutes les migrations de schéma réellement en attente, pas seulement un fichier précis. Avant toute réutilisation, vérifier la base cible, la liste des migrations actives et les effets attendus, puis demander une autorisation explicite. Le détail des options est expliqué dans `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md`, §15.12.

### Afficher les volumes

```powershell
docker volume ls
```

> ⚠️ `postgres-data` contient les données locales. Ne pas le supprimer par habitude.

> 📚 **Plus de détails :** `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md`, sections sur les stockages, PostgreSQL, sauvegardes et architecture de production.

---

<a id="stripe-local"></a>

## 8. Stripe Checkout en local

Le parcours **Customer** actif utilise **Stripe Checkout hébergé**. Le parcours invité complet a été validé localement en mode test avec la commande nº 44 du 18/11/2026. Le 20/11, les nouveaux paiements invités ont ensuite été verrouillés dans Express pour l'étape 6.4 ; l'interface affiche leur indisponibilité, la livraison reste fonctionnelle. Medusa conserve à ce jour sa valeur d'autorisation locale. Voir la [procédure quotidienne](#developpement-quotidien) pour la portée exacte du verrouillage. L'ouverture publique n'est pas autorisée ; le double verrouillage reste à réaliser.

![Flux Stripe Checkout, webhook et Order Medusa](./docs/images/architecture/04-stripe-payment-flow.png)

### Deux chemins après le paiement

```text
                        ┌──► navigateur ──► /stripe-checkout/return
                        │
Stripe ─ paiement OK ───┤
                        │
                        └──► webhook ──► Medusa ──► Order
```

La page de retour améliore l'expérience utilisateur.

Le **webhook reste la source de vérité du paiement** : le navigateur peut être lent, fermé ou déconnecté sans devenir nécessaire à la création de l'Order.

### Variables concernées

Noms utilisés notamment :

- `MEDUSA_BACKEND_URL`
- `MEDUSA_PUBLISHABLE_API_KEY`
- `stripe_key`
- `STOREFRONT_URL`
- `STRIPE_WEBHOOK_SECRET`

Les valeurs sont conservées dans les fichiers d’environnement locaux protégés, notamment sous `%LOCALAPPDATA%\MVDW\A2-local` pour A2 ; ne jamais les afficher ni les versionner. Voir Infrastructure § 16.18 et § 16.20.

### Stripe CLI

Le lanceur de référence pour Checkout A2 est `listen-a2-checkout.ps1`. Il vérifie la signature avant de relayer vers Medusa. Voir [Démarrer l’écouteur Stripe](#ecouteur-quotidien) pour les commandes exactes, le diagnostic et la distinction PaymentIntent.

**Ancienne commande (historique, hors configuration A2 actuelle)** :

```powershell
stripe listen --forward-to http://127.0.0.1:5000/stripe-checkout/webhook
```

Ce relais vers Express n'est plus la procédure quotidienne A2. Exemple historique de sortie : `checkout.session.completed`, puis `<-- [200] POST http://127.0.0.1:5000/stripe-checkout/webhook`. Ne pas lancer cet écouteur en parallèle avec le lanceur A2. Stripe CLI doit rester actif pendant les essais concernés.

### Retour navigateur

Le parcours Customer utilise le polling de `/stripe-checkout/return` pour attendre l’Order finalisée côté serveur. Le retour invité utilise une demande de confirmation serveur et une attente bornée de la preuve de finalisation ; le panier reste préservé si la confirmation ou l’accès est indisponible. Voir Infrastructure § 16.19 et les tests opérationnels invités.

Le projet ne conserve plus le délai artificiel de 5 secondes :

```text
aucun délai configuré
→ delay: 0
```

Un délai explicitement configuré reste respecté.

Carte bancaire et Link utilisent le même Checkout hébergé.

> 📚 **Plus de détails :** `docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md`, section *Paiement Stripe, webhook et création d'Order Medusa* : Payment Provider, événements, signature `whsec_...`, paiement synchrone/asynchrone, idempotence et différence local / production.

---

<a id="tests"></a>

## 9. Tests de non-régression

Baseline historique, avant les tests ajoutés spécifiquement en phase A :

```text
35 scénarios Playwright déclarés
Wishlist activée : 34 réussis, 1 ignoré
Wishlist désactivée : les deux scénarios F-17 conditionnels inversent leur statut
```

Le scénario ignoré est attendu : la suite contient un scénario F-17 pour la Wishlist activée et un autre pour la Wishlist désactivée. Ce décompte de 35 n'est **pas** un nouveau total de tous les tests ajoutés pendant la phase A.

### Catalogue Seller et catalogue public

Avec la boutique locale démarrée, lancez les tests ciblés depuis la racine du dépôt.

```powershell
node .\node_modules\playwright\cli.js test tests/f08-seller-catalog.spec.js tests/f14-home.spec.js
```

F-08 simule les réponses du profil et du catalogue, puis survole la carte avant de cliquer sur ses actions. Il vérifie l’ouverture du dialogue et des fiches ainsi que la désactivation HTML native, le curseur et le message des quatre commandes indisponibles. F-14 couvre le chargement du catalogue public depuis Medusa. Pour le contrôle d’intégration de B-02 sur PostgreSQL jetable, utilisez le lanceur suivant avec l’image locale `postgres:15-alpine`.

```powershell
.\medusa\apps\backend\scripts\test-staff-auth-postgres.ps1 -Catalogue
```

Les deux tests Playwright, le contrôle d’intégration et le parcours manuel ont réussi en local. Le contrôle TypeScript global conserve 56 diagnostics préexistants. La validation de B-02 en production reste à réaliser.

### Suite complète

```powershell
node .\node_modules\playwright\cli.js test
```

### Ciblés

```powershell
node .\node_modules\playwright\cli.js test f04-product-cart
node .\node_modules\playwright\cli.js test f05-checkout
node .\node_modules\playwright\cli.js test f06-payment-order
node .\node_modules\playwright\cli.js test f17-wishlist
node .\node_modules\playwright\cli.js test f18-cart-update
node .\node_modules\playwright\cli.js test f19-images
```

### Inventaire historique des 35 scénarios (avant les ajouts Phase A)

| Fichier / périmètre | Scénarios | Couverture principale |
|---|---:|---|
| F-01 / F-02 / F-03 | 1 | inscription, déconnexion, reconnexion, persistance du Cart et bascule Standard ↔ Express sans cumul |
| F-04 | 5 | fiche produit Medusa, variante, ajout Cart, libellés Couleur, indisponibilités et galeries |
| F-05 Checkout | 3 | formulaire, reset Checkout, livraison, quantités, totaux, refresh, retour et BFCache |
| F-06 Stripe / Order | 4 | retours Stripe carte/Link, retour non confirmé et attente d’une Order finalisée |
| F-07 à F-14 | 8 | un scénario de non-régression par fonctionnalité |
| F-15 Recherche | 3 | recherche par clic/Entrée, aucun résultat et erreur |
| F-16 Recommandations | 6 | sélection catégorielle, carrousel, limites, vide/erreur et ON/OFF |
| F-17 Wishlist | 2 | persistance Customer/Product et scénario ON/OFF conditionnel |
| F-18 Panier | 1 | modification et suppression d’une ligne du Cart |
| F-19 Images | 1 | retrait puis remplacement d’une image produit |
| Smoke | 1 | disponibilité de la page d’accueil |
| **Total** | **35** | **34 exécutés et réussis + 1 ignoré avec Wishlist activée** |

F-05 protège notamment :

- reset du Checkout à chaque nouvelle entrée ;
- formulaire vide après entrée, refresh, retour ou restauration BFCache ;
- aucune méthode de livraison active après reset ;
- remplacement Standard ↔ Express sans cumul ;
- conservation des lignes produit du Cart pendant le reset ;
- `Delivery = 0` lorsqu'aucune livraison n'est sélectionnée ;
- quantités `+` / `-` et résumé synchronisé ;
- cohérence des sous-totaux et totaux Medusa ;
- récupération après erreur API ;
- abandon / retour Stripe sans perdre le Cart.

F-06 protège notamment :

- retour Stripe carte ;
- retour Stripe Link ;
- retour non confirmé conservant le Cart ;
- polling jusqu'à une Order finalisée par le webhook ;
- priorité donnée à la finalisation d’un paiement réussi avant tout reset Checkout.

### Tests ciblés Phase A : ce qu'ils vérifient

| Catégorie | Fichiers concernés | Ce que le résultat prouve |
| --- | --- | --- |
| Playwright (parcours simulés) | `tests/f05-checkout.spec.js`, `tests/f06-payment-order.spec.js`, `tests/phase-a-stock-checkout.spec.js`, `tests/phase-a-guest-checkout.spec.js` | Les écrans et comportements prévus dans les scénarios, **sans prouver un débit bancaire Stripe réel** |
| Tests unitaires Medusa | `guest-order-access.service.unit.spec.ts`, `guest-order-access.unit.spec.ts`, `guest-cart-access.unit.spec.ts`, `cart-inventory-availability.unit.spec.ts` | Les fonctions et règles de sécurité vérifiées de manière ciblée |
| Intégration avec fixtures | `tests/phase-a-guest-checkout.integration.test.js`, `tests/phase-a-customer-ownership.integration.test.js` | Les restrictions Guest/Customer sur les données d'essai et le périmètre préparé |
| Intégration PostgreSQL réelle | `guest-order-access.postgres.integration.spec.ts` | Le stockage des empreintes, la révocation, les expirations et la concurrence **sur une base PostgreSQL temporaire** |

**Analogie :** un test simulé ressemble à une répétition avec une fausse carte bancaire ; un test d'intégration PostgreSQL vérifie une vraie porte et sa serrure, mais dans un bâtiment d'essai. Aucun des deux ne remplace à lui seul la validation complète de la boutique en production.

Les commandes unitaires du service et du médiateur figurent aussi dans « Utilisation quotidienne — Lancer les tests ».

Pour les tests PostgreSQL isolés :

- utiliser le runner d'intégration Medusa avec une base temporaire nommée `mvdw_goa_it_*` ;
- vérifier avant l'exécution que cette base et sa base `-template` n'existent pas déjà ;
- conserver la préparation de connexion PostgreSQL adaptée à notre environnement de test (`ssl: false` et `sslmode: disable` lorsque le runner l'exige) ;
- vérifier après exécution le **nettoyage effectif** des deux bases temporaires ;
- ne pas remplacer cette procédure par une commande qui pointe vers la base locale `medusa`.

Le test d'intégration réel du jalon a donné **7/7**, en complément des **10/10** tests unitaires du service et **4/4** du médiateur. Les suites plus larges n'ont pas été relancées après l'application de `Migration20261027160000` à la base locale habituelle.

### Test unitaire du webhook Stripe

Depuis `medusa\apps\backend` :

```powershell
$env:TEST_TYPE = 'unit'
$env:NODE_OPTIONS = '--experimental-vm-modules'

node ..\..\node_modules\jest\bin\jest.js --config jest.config.js --silent --runInBand --forceExit --runTestsByPath src/__tests__/stripe-checkout-billing.unit.spec.ts
```

### Vérifier le diff

```powershell
git diff --check
```

Les avertissements `LF will be replaced by CRLF` ne constituent pas, à eux seuls, un échec de `git diff --check`.

---

<a id="logs"></a>

## 10. Logs et diagnostics rapides

Sous A2, les commandes de lecture peuvent cibler explicitement le contexte `desktop-linux`, le projet `ecom-modern-dockerise` et `-f compose.yaml`, comme dans la procédure quotidienne. `config --quiet` avec le fichier de base seul ne valide pas la configuration A2 complète ; utiliser les trois fichiers et les environnements protégés lors d'une validation de configuration A2.

État :

```powershell
docker compose ps
```

Inclure les services arrêtés :

```powershell
docker compose ps -a
```

Logs combinés :

```powershell
docker compose logs -f server-dev medusa postgres
```

Valider la configuration Compose sans imprimer les variables résolues :

```powershell
docker compose config --quiet
```

---

<a id="server-prod"></a>

## 11. `server-prod`

> **Sous configuration A2 actuelle, `server-prod` reste arrêté et le paiement invité y est fermé.** Les exemples suivants décrivent le mode production locale générique, non la procédure A2 ni un déploiement public. Ne pas les exécuter pour la reprise quotidienne.

Production locale :

```powershell
docker compose up -d server-prod
```

Accès :

```text
http://localhost:5001
```

Reconstruire :

```powershell
docker compose up -d --build server-prod
```

Arrêter :

```powershell
docker compose stop server-prod
```

En développement courant, `server-prod` n'a généralement pas besoin de tourner en même temps que `server-dev`.

---

<a id="commandes-dangereuses"></a>

## 12. Commandes destructives / données

> Les commandes ci-dessous expliquent leurs effets ; elles ne constituent pas une procédure d'arrêt A2. Utiliser `stop` en fin de session. Après suppression d'un conteneur, ne pas reconstruire la configuration A2 avec `up` générique.

### `down`

```powershell
docker compose down
```

Supprime les conteneurs et le réseau Compose mais conserve normalement les volumes nommés.

### `down -v`

```powershell
docker compose down -v
```

ou :

```powershell
docker compose down --volumes
```

supprime également les volumes.

Pour PostgreSQL :

```text
suppression de postgres-data
→ suppression potentielle de la base locale
```

> ⚠️ Utiliser `-v` uniquement lorsqu'on veut réellement effacer les données locales.

---

<a id="regles"></a>

## 13. Résumé des règles à retenir

Sous A2, `STOP → START` est la procédure quotidienne validée ; arrêter d'abord l'écouteur Stripe et, si utilisé, le Pont. Les équivalences `DOWN → UP` et `UP --BUILD` ci-dessous décrivent les commandes génériques, pas une autorisation de reconstruction avec la configuration de base seule. Se référer à la procédure A2 appropriée si une recréation est nécessaire.

```text
STOP
→ START

DOWN
→ UP

Dockerfile / dépendance construite / backend Medusa dans l'image
→ UP --BUILD

DOWN -v
→ supprime aussi les volumes
→ ATTENTION aux données
```

Architecture :

```text
Storefront
→ interface client

Medusa
→ logique e-commerce

PostgreSQL
→ données durables

Stripe
→ paiement

Webhook
→ confirmation serveur fiable
```

---

<a id="details"></a>

## 14. Pour aller plus loin

Le README doit rester rapide à utiliser.

Pour les explications de référence, consulter :

```text
docs/INFRASTRUCTURE_MEDUSA_STOREFRONT_v16.md
```

Ce document détaille notamment :

- architecture Medusa / storefront ;
- Docker Engine, Docker CLI, Docker Compose, images, conteneurs, volumes et réseaux ;
- infrastructure de production ;
- Worker Medusa et Redis ;
- PostgreSQL, sauvegardes et PITR ;
- Cloudflare R2 et alternatives de stockage ;
- Render ;
- Stripe Checkout, webhook, Payment Provider et Order Medusa ;
- différence développement local / production ;
- email transactionnel / marketing ;
- monitoring ;
- portabilité et archivage ;
- fournisseurs, coûts et alternatives ;
- principes du futur socle MVDW configurable par modules/options ;
- accès sécurisé aux Orders invitées (jeton 90 jours, session 24 heures, module interne) et migrations PostgreSQL contrôlées ;
- contraintes d'évolution vers une option multi-vendeur limitée à quelques vendeurs.
