# Orchestration contrôlée R5 — v1

## Table des matières

- [Suivi des modifications](#suivi-des-modifications)
- [Invocation et interfaces](#invocation-et-interfaces)
- [Persistance et preuves](#persistance-et-preuves)
- [Limites](#limites)
- [Validation ciblée](#validation-ciblée)

## Suivi des modifications

| Version | Date | Modification |
| --- | --- | --- |
| v1 | 04/11/2026 | Première tranche invocable par import explicite, dépendances injectées et tests mockés ; aucune activation. |

## Invocation et interfaces

Importer directement `ReconciliationOrchestrator` depuis `./orchestrate` et
injecter les lecteurs R2/R3, `service.persistence` R4 et un résolveur `caseId`.
Ce dernier lit un identifiant `paycase_*` existant ou déjà réservé explicitement,
stable pour le scope ; il ne crée aucun dossier. `null` diffère l'intention.
Aucun point d'entrée opérationnel, route, script actif, job ou loader n'est ajouté.

- `scan(request)` exige compte réel `acct_*`, mode, direction, fenêtre explicite,
  `observedAt`, `retryAt`, `pageSize` (1–100), `maxPages` (1–1000).
  `openRevision: null` ouvre la première fenêtre explicitement choisie ; un nombre
  ouvre la suivante contiguë via R4. L'absence de ce champ reprend exclusivement
  une fenêtre existante aux mêmes bornes. Aucune date historique par défaut.
- En direction `stripe_to_medusa`, les bornes portent exclusivement sur
  **Checkout Session.created**, en secondes UTC entières, intervalle `[gte, lt)`.
  `complete` signifie seulement que les pages de cette fenêtre ont été commises,
  pas que ses paiements sont résolus ni que l'historique est couvert.
- En direction `medusa_to_stripe`, `scan` rend `incomplete` avec
  `medusa_inventory_not_supported`, sans ouvrir/avancer de checkpoint.
- `inspectMedusa(accountScope, paymentSessionIds, observedAt, retryAt)` examine
  1–100 identifiants distincts explicitement fournis : lecture R3 complète au
  scope exact, provider Checkout, lien Session Stripe, puis références et relations
  recoupées par R2/R3. Ce contrôle positif reste globalement `incomplete`, car il
  n'est pas un inventaire. `unresolved` compte les entrées sans preuve exploitable.
- `recheckDue(accountScope, observedAt, retryAt, limit)` traite 1–1000 sessions
  échues, par compte/mode, sans filtre de fenêtre ou de création et sans toucher
  au checkpoint. Les sessions sont partagées entre directions comme prévu en R4.

Les dates d'observation et les futures échéances sont explicitement attestées par
l'appelant backend fiable ; aucun calcul de cadence ou de délai de retry n'est
introduit. Les lecteurs réels convertissent leurs erreurs d'accès en lectures
incomplètes. Une exception inattendue ou un conflit de persistance arrête
l'invocation ; l'appel suivant recharge la progression durable.

## Persistance et preuves

`persistence.recheck(scope)` est une lecture additive du scope exact, y compris
des sessions terminales/non échues. Elle fournit révision, tentatives et preuves
immuables avant une redécouverte. Aucun schéma ni ancienne migration n'est modifié.

Une page prépare les recontrôles et intentions, puis appelle uniquement
`commitPage` : résultats, reçu et avancement sont atomiques selon R4. La clé du
reçu dépend de fenêtre/révision/curseur. Toute collision est propagée, sans retry
aveugle. Une perte d'accusé reprend au checkpoint durable. Les recontrôles utilisent
`commitRecheck`, sa révision attendue et ses intentions atomiques, indépendamment
du scan. La concurrence reste protégée par les verrous/contraintes R4.

Une lecture partielle, une attribution douteuse ou une contradiction reste
recontrôlable. Seule une Order effectivement lue et corrélée, avec encaissement
vérifié, termine ce recontrôle. L'absence d'Order reste une preuve de scope R3,
sans qualification d'incident, même si les 30 minutes sont écoulées.

La première observation d'encaissement vérifié est conservée avec sa source
`stripe_api`. Une date d'événement de succès et son `evt_*` déjà persistés sont
préservés séparément. Les lecteurs R2 actuels ne fournissent pas de preuve de
date d'événement : aucune n'est fabriquée. La règle métier de grâce de 30 minutes
depuis l'événement de succès vérifié ou, à défaut, la première observation vérifiée
reste inchangée ; R5 ne l'applique pas et ne prend aucune décision d'incident.

Seule une nouvelle première observation `succeeded`, financièrement vérifiée et
attribuée par R3, peut préparer `observe_payment` si un ID de dossier stable est
disponible. La transition est normalisée, la clé inclut le scope compte/mode/session
et `observed_at` est cette première observation. Une intention déjà durable n'est
pas réécrite à la relecture. R4 rejette un contenu contradictoire sous la même clé.
Aucune intention n'est appliquée à payment-tracking.

## Limites

R3 ne fournit ni bornes temporelles Medusa ni curseur durable d'inventaire ; un
inventaire reverse exhaustif reste à définir avant son implémentation. Les dates
de création Medusa ne sont jamais assimilées aux dates de création Stripe.

R4 conserve les preuves temporelles, mais pas le statut financier historique
associé à chaque première observation. Si une première preuve existe déjà et
qu'aucune intention n'avait été préparée (ID de dossier indisponible, attribution
alors insuffisante, remboursement déjà observé), R5 ne crée pas rétrospectivement
une intention `succeeded` datée de cette preuve. Le recontrôle reste possible ;
une future préparation différée exigera un contrat de preuve supplémentaire.
Les observations détaillées R3 sont retournées, pas ajoutées au schéma R4.

La date réelle de première utilisation Stripe par compte/mode, la réservation
opérationnelle des dossiers et l'inventaire reverse restent ouverts. Aucune
activation, création d'Order, compensation ou ouverture du paiement invité.
Cette tranche ne clôture ni R5, ni le rapprochement automatique, ni A2.

## Validation ciblée

Depuis la racine du dépôt, PowerShell :

```powershell
Push-Location .\medusa\apps\backend
$previousTestType = $env:TEST_TYPE
try {
  $env:TEST_TYPE = 'unit'
  node ..\..\node_modules\jest\bin\jest.js --runInBand --runTestsByPath src/modules/stripe-reconciliation/__tests__/orchestrate.unit.spec.ts
} finally {
  $env:TEST_TYPE = $previousTestType
  Pop-Location
}
```

Les doubles simulent Stripe, Query Graph et les commits ; le getter R4 est testé
avec une connexion SQL injectée sans base. R2/R3 sont exercés directement par les
nouveaux scénarios. Aucune suite R2/R3/R4 complète n'est requise : leurs règles
existantes ne changent pas. La seule modification R4 est un SELECT lié au scope,
couvert ici sans PostgreSQL. Aucun test PostgreSQL supplémentaire n'est nécessaire
pour cette lecture ; l'atomicité réelle reste couverte par les tests R4 acquis,
sans nouvelle exécution ni nouvelle validation PostgreSQL dans cette tranche.
Les tests payment-tracking, Checkout et webhook ne sont pas impactés.
