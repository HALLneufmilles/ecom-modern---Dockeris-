# A2-OPERATIONNEL-01-EXEC-07 — Livraison des étapes 1 à 4

## Table des matières

- [Suivi des modifications](#suivi-des-modifications)
- [Implémentation et limites](#implémentation-et-limites)
- [Validation et commandes](#validation-et-commandes)
- [Suite soumise à autorisation](#suite-soumise-à-autorisation)

## Suivi des modifications

| Date | Modification |
| --- | --- |
| 16/11/2026 | Raccordement transactionnel du premier accès, adaptateurs HTTP, préparation Checkout et tests ciblés ; aucune activation du paiement invité. |

## Implémentation et limites

Fichiers créés ou modifiés pendant cette intervention (sans attribution des changements préexistants du prompt #77) :

| Zone | Fichiers |
| --- | --- |
| Express | `server.js`, `guest-internal-client.cjs`, `guest-order-prepared.cjs`, `guest-order-router.cjs`, `guest-checkout-prepared.cjs` |
| Navigateur | `public/js/guest-checkout-return.js` |
| API Medusa | `src/api/guest-internal-prepared.ts`, `src/api/internal/guest/[operation]/route.ts`, `src/api/middlewares.ts` |
| Module Medusa | `src/modules/guest-order-access/service.ts`, `financial-proof.cjs`, `first-access-store.cjs`, `internal-bridge.cjs`, `http-adapter.cjs` dans ce module |
| Tests Node ajoutés | `tests/guest-operational-http.test.js`, `tests/guest-checkout-prepared.test.js` |
| Tests Medusa adaptés | `src/modules/guest-order-access/__tests__/guest-order-access.service.unit.spec.ts`, `guest-order-access.postgres.integration.spec.ts` dans ce même dossier ; `src/api/__tests__/guest-internal-prepared.unit.spec.ts` |
| Lanceur | `medusa/apps/backend/scripts/test-reconciliation-postgres.ps1` |
| Compatibilité laboratoire | `experiments/pay-isolation/guest-access-candidate.cjs`, `guest-access-candidate.test.cjs`, `guest-access-port.test.cjs`, `medusa-isolated.cjs` dans ce même dossier |
| Bilan | `docs/A2_OPERATIONNEL_01_EXEC_07.md` |

Les chemins `src/` de ce tableau sont relatifs à `medusa/apps/backend/`. Le protocole `first-access-prepared.cjs` existant est réutilisé sans modification.

`first-access-store.cjs` raccorde le protocole existant à PostgreSQL : transaction, verrou panier partagé avec PAY, verrou commande partagé avec renouvellement/révocation/sessions, verrouillage des preuves financières et consultation de tout l’historique des accès. Une reprise retrouve le même jeton sans révoquer les accès ou sessions. Un historique révoqué, expiré, supprimé logiquement, différent ou ambigu interdit l’émission. Durées conservées : jeton 90 jours, session 24 heures.

`financial-proof.cjs` centralise la preuve durable déjà disponible : reçu Checkout finalisé, corrélation panier/session/commande/collection, capture intégrale, montants/devises concordants et absence de remboursement ou d’opération de remboursement. Le statut `completed` ne dispense plus de cette preuve. Les garde-fous financiers PAY et le parcours Customer ne sont pas modifiés.

Express monte `/guest-orders` ; Medusa expose `/internal/guest/:operation`. Les octets bruts de la requête sont signés ; le stockage anti-rejeu et les limites persistantes existants sont réutilisés. Sans configuration exploitable, les routes refusent les requêtes. Le POST de retour exige l’origine et la preuve du panier, que Medusa authentifie également. Le navigateur reçoit uniquement une référence de commande et un cookie de session HttpOnly ; le jeton de premier accès reste côté serveur. La consultation réutilise la projection limitée existante.

Les noms de configuration consommés sont `MVDW_GUEST_INTERNAL_URL`, `MVDW_GUEST_INTERNAL_SECRET`, `MVDW_GUEST_LIMIT_PEPPER`, `MVDW_GUEST_FIRST_ACCESS_SECRET`, `MVDW_GUEST_ORDER_ORIGIN`, `MVDW_GUEST_TRUSTED_PROXIES` et la preuve panier existante `MVDW_GUEST_CART_SECRET`. Aucune valeur opérationnelle n’est configurée. La clé du premier accès doit être durable et distincte des trois autres clés ; son changement ne doit pas être traité comme une reprise normale.

`guest-checkout-prepared.cjs` prépare une opération réutilisant les adaptateurs existants : preuve panier, livraison, contrôles de stock, projection Stripe et corrélation de la collection/session. Cette opération n’est pas appelée par l’endpoint de paiement actif : son refus invité est conservé. `public/js/guest-checkout-return.js` prépare la confirmation serveur et la consultation limitée ; aucune page ne le charge. Aucun changement de design ni de parcours Customer.

## Validation et commandes

Réussi : tests Node du protocole, du pont, du routeur, de la préparation Checkout, du retour navigateur et de l’adaptation du laboratoire ; tests unitaires Medusa du service et de sa composition interne ; syntaxe ciblée JavaScript/TypeScript et du lanceur PowerShell.

Les tests HTTP utilisent deux véritables serveurs éphémères sur loopback, mais simulent le stockage métier et les quotas. Ils couvrent signature, rejeu, octets altérés, cookie HttpOnly, origine, absence de preuve panier, adresse IP et consultation limitée. Ils ne démarrent pas l’application Medusa et ne valident ni PostgreSQL ni Stripe.

Bloqué : Docker Engine refuse l’accès depuis l’environnement Codex. Aucun contournement ni nouvelle tentative identique. La suite PostgreSQL adaptée reste **non validée** : elle utilise le garde existant d’identité Docker, port exclusif et stockage tmpfs ; elle teste de vrais verrous/transactions sur des tables financières fictives minimales et les migrations natives d’accès/session. Elle ne représente pas une validation de l’application Medusa complète. Les anciens scénarios de renouvellement, expiration, révocation, sessions et concurrence sont conservés avec une preuve financière explicite.

Le contrôle Git final est **bloqué** par `dubious ownership` ; `git diff --check` n’a pas réussi. Aucune configuration Git n’a été modifiée pour le contourner. Aucun test exécuté n’a échoué.

Depuis la racine du dépôt, lancer uniquement cette validation jetable quand Docker est accessible. Le lanceur crée puis nettoie son propre conteneur ; il ne cible pas PostgreSQL principal.

Copier :

```powershell
& .\medusa\apps\backend\scripts\test-reconciliation-postgres.ps1 -FirstGuestAccessIntegration
```

Tests existants non modifiés à relancer en raison du raccordement : `guest-order-access.unit.spec.ts` protège la projection limitée et sa seconde vérification d’autorisation ; les tests de signature et de fragment protègent les frontières partagées et l’ancien accès par fragment. Ils ne nécessitent aucune ressource métier persistante.

Copier :

```powershell
node --test tests/guest-internal-auth.unit.test.js tests/guest-order-fragment.unit.test.js
Push-Location .\medusa\apps\backend
$taskPreviousTestType = $env:TEST_TYPE
try {
    $env:TEST_TYPE = 'unit'
    node --experimental-vm-modules ../../node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/api/__tests__/guest-order-access.unit.spec.ts
} finally {
    $env:TEST_TYPE = $taskPreviousTestType
    Pop-Location
}
```

Les tests existants du protocole, du pont et du routeur ont déjà été exécutés pour cette livraison ; aucune répétition demandée. Aucun autre test métier Customer ou PAY ne justifie une nouvelle campagne à ce stade : leur code et leur comportement attendu ne sont pas modifiés. Une validation fonctionnelle du serveur principal nécessitera son rechargement explicite ; elle n’a pas été effectuée.

## Suite soumise à autorisation

Les étapes 5 et 6 ne sont pas exécutées. La livraison n’autorise ni migration sur PostgreSQL principal, ni configuration de secrets, ni activation/appel opérationnel du paiement invité, ni chargement du contrôleur dans le storefront, ni achat Stripe complet sur le véritable site local. Ces actions nécessitent une autorisation explicite distincte. Le parcours Stripe invité complet reste **non validé**. La commande nº 40 n’a fait l’objet d’aucune intervention.
