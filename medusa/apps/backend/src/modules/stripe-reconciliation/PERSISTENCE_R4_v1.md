# Persistance R4 — v1

## Table des matières

- [Suivi des modifications](#suivi-des-modifications)
- [Périmètre et contrats](#périmètre-et-contrats)
- [Schéma et transactions](#schéma-et-transactions)
- [Validation manuelle des tests](#validation-manuelle-des-tests)
- [Limites avant activation](#limites-avant-activation)

## Suivi des modifications

| Version | Date | Modification |
| --- | --- | --- |
| v1 | 02/11/2026 | Stockage additif, reprise et tests ciblés R4, sans activation. |

## Périmètre et contrats

Le module inscrit uniquement le stockage et sa migration. Aucun loader, job,
orchestrateur, appel Stripe/Medusa, création de dossier ou application de transition
n'est déclenché. R2/R3 et payment-tracking restent inchangés.

Le service expose `persistence: ReconciliationPersistence`. Les écritures générées
par Medusa sont interdites. Les méthodes explicites ne sont pas des routes ni une
frontière d'authentification : seuls des appelants backend fiables peuvent fournir
des observations/provenances vérifiées.

`openWindow(scope, { createdGte, createdLt }, expectedRevision)` exige des `Date`
explicites à la seconde entière pour les bornes de création `[gte, lt)`. Elles ne
sont jamais des dates d'encaissement. `null` signifie première initialisation ; une
révision numérique permet uniquement une fenêtre suivante contiguë, après
complétion. Aucune date initiale n'est choisie par ce module.

Une intention comprend le scope compte/mode/session et un `SystemTransition`
complet, normalisé par payment-tracking, avec un identifiant `paycase_*` stable.
Cet ID peut être existant ou réservé explicitement par l'appelant avant création.
Le scope est le minimum nécessaire pour retrouver/créer le dossier. R4 ne crée
pas ce dossier et ne réécrit jamais son ID. Si le dossier n'existe pas encore, le
futur chemin de création devra respecter cet ID réservé ; appeler aveuglément
`createUnconfirmedCase` (qui génère son propre ID) ne remplit pas ce contrat.
Toute collision avec un dossier ou une réservation existante est rejetée.

Les notes sont limitées à des codes techniques (`[a-z][a-z0-9_]{0,79}`). Les motifs
de retry sont une énumération fermée. Aucun message d'erreur libre, corps Stripe,
PII ou secret n'est accepté. Les indicateurs de preuve déjà autorisés par
`SystemTransition` sont conservés, sans calcul de grâce ou qualification d'incident.

## Schéma et transactions

| Table | Identité / contraintes principales |
| --- | --- |
| `reconciliation_checkpoint` | Unique compte + mode + direction ; bornes explicites, curseur, état `ready/complete`, révision et horodatages de progression. |
| `reconciliation_page` | Reçu durable unique checkpoint + clé de page, et unique checkpoint + révision commise ; empreinte et date de commit. FK locale au checkpoint. Le préfixe `window:` est réservé aux reçus d'ouverture. |
| `reconciliation_recheck` | Unique compte + mode + session, partagé entre les directions ; état `pending/verification_required/terminal`, révision, tentatives, prochain contrôle et motif technique. Index des échéances actives. |
| `reconciliation_intent` | Clé d'idempotence globale unique ; dossier stable, scope, JSONB normalisé, empreintes de transition et d'enveloppe, observation immuable ; état `pending/applied`, retry et référence du journal après accusé. Index des échéances et cibles. |

Les contraintes contrôlent modes, directions, formats de scope, bornes, compteurs,
états, cohérence des échéances, provenance temporelle et champs JSON autorisés.
Les index uniques sont permanents, sans filtre de suppression. Il n'y a pas de
purge ni de soft-delete ; la politique de conservation reste indécise. Aucune FK
inter-module n'empêche une intention de précéder le dossier.

- `commitPage` capture les données avant toute attente, prend le verrou advisory
  transactionnel du scope, puis verrouille le checkpoint `FOR UPDATE`. Un reçu
  identique retourne le résultat historique ; un reçu contradictoire échoue.
  Les bornes, la révision et le curseur attendus doivent correspondre. Les verrous
  de résultats sont pris dans un ordre global, puis les sessions et intentions
  sont inscrites. Le curseur et le reçu sont écrits en dernier dans la même
  transaction. Toute erreur annule l'ensemble. Deux pages différentes d'une
  même révision ne peuvent pas toutes deux avancer.
- `commitRecheck` verrouille la session, applique un contrôle de révision et
  inscrit son état et ses intentions dans une même transaction. Son empreinte
  comprend aussi les intentions : un retry contradictoire ne peut pas ajouter
  silencieusement des effets. Aucun checkpoint n'est touché. Le retry exact de
  la dernière observation n'incrémente pas les tentatives ; un retry plus ancien
  après une observation ultérieure échoue explicitement sur la révision.
- Les intentions sont dédupliquées sous les verrous de clé et de dossier utilisés
  par payment-tracking et sous verrou de scope de session. Une clé liée à un autre
  contenu, scope, dossier ou journal est rejetée sans modification partielle.
- `dueRechecks` et `pendingIntents` lisent des lots bornés par compte/mode. Ces
  lectures ne réservent pas de travail ; les écritures utilisent révisions/verrous,
  et l'application future devra utiliser l'idempotence payment-tracking.
  `pendingIntents` réhydrate les dates stockées et contrôle les empreintes.
- `recordIntentRetry` ne change que compteur, échéance et motif, sous contrôle du
  compteur attendu. Il ne recalcule ni contenu, ni clé, ni `observed_at`.
- `acknowledgeApplied` exige un journal payment-tracking commis avec même clé,
  empreinte, dossier et scope. Un dossier seul ne suffit pas. Après commit du
  journal sans accusé, la même intention peut être rejouée auprès de
  `applySystemTransition`, puis acquittée. L'accusé lui-même est idempotent.

La première observation vérifiée et l'heure d'un événement de succès vérifié ont
des champs et provenances distincts. Une fois stockés, ils ne sont ni effacés ni
remplacés. Aucune valeur ne provient de Checkout Session.created.

## Validation manuelle des tests

Tests écrits, **non exécutés par Codex**. Depuis la racine du dépôt, dans PowerShell
avec Node disponible, pour les seuls unitaires R4 :

```powershell
Push-Location .\medusa\apps\backend
$env:TEST_TYPE = 'unit'
node --experimental-vm-modules ../../node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/stripe-reconciliation/__tests__/persistence.unit.spec.ts src/modules/stripe-reconciliation/__tests__/postgres-guard.unit.spec.ts
Remove-Item Env:TEST_TYPE
Pop-Location
```

Intégration PostgreSQL ciblée, Docker Engine démarré, sans démarrer la boutique :

```powershell
& .\medusa\apps\backend\scripts\test-reconciliation-postgres.ps1
```

Le script exige un port `127.0.0.1:55439` libre, crée un conteneur neuf
`postgres:15-alpine` avec données en tmpfs et mot de passe aléatoire non affiché,
puis vérifie le port publié. Le test vérifie à nouveau le label aléatoire,
l'image, l'adresse, le port et l'absence de montage persistant **avant toute
connexion SQL**. Toutes ses variables dédiées sont obligatoires. Il ignore
`DATABASE_URL` et les variables `DB_*` de la boutique.

Le runner crée uniquement `mvdw_recon_it_<8 caractères hexadécimaux>`, refuse
d'adopter une base existante, applique les deux migrations SQL dans cette base,
contrôle `current_database()` avant tout reset et ne supprime que sa propre base.
Il utilise Knex comme payment-tracking, sans lancer l'application Medusa. Les
scénarios de reprise utilisent la vraie méthode `applySystemTransition`, avec des
dossiers SQL fictifs dans cette base isolée. Ce n'est pas un test d'orchestration.
Le script retire ensuite uniquement son conteneur identifié par son label ; aucun
volume ou conteneur Compose n'est touché. En cas d'arrêt brutal du terminal, un
conteneur temporaire peut rester à retirer manuellement après identification.

Les scénarios couvrent rollback et curseur inchangé, concurrence de pages et de
sessions, replays identiques/contradictoires, dates stables, panne après création
de dossier et échec du journal, commit du journal avant accusé, sessions anciennes,
isolation des scopes et contraintes SQL. Le protocole de garde est aussi testé en
unitaire avec une inspection Docker simulée, sans connexion.

Analyse d'impact : R2/R3 ne sont ni modifiés ni à revalider. Aucune fonction de
payment-tracking n'est modifiée ; ses interactions clés/date/journal/rollback sont
exercées par les nouveaux scénarios PostgreSQL, sans recopier sa suite antérieure.
L'inscription dans `medusa-config.ts` concerne aussi le démarrage des tests Medusa
existants. Un seul scénario existant non modifié est sélectionné dans
`payment-tracking.postgres.integration.spec.ts` : « commits dossier and journal
together ». Il contrôle le chargement Medusa des modules/migrations ainsi que les
transitions et dates existantes. Le lancer séparément, dans un autre conteneur
jetable créé par le même script :

```powershell
& .\medusa\apps\backend\scripts\test-reconciliation-postgres.ps1 -PaymentTrackingRegression
```

Ce mode utilise le runner Medusa antérieur (`inApp: true`) uniquement pour ce
scénario ; il charge l'application de test, sans démarrer la boutique Compose.
Ses variables `DB_*` et `DATABASE_URL` sont explicitement remplacées par celles du
conteneur jetable puis restaurées. Le runner antérieur gère uniquement sa base
`mvdw_pay_it_<suffixe>` et son template dans ce conteneur. La correction manuelle
du champ `action` reste intacte. Aucun autre test existant n'est sélectionné ; les
unitaires R2/R3 ne doivent pas être relancés pour R4.

## Limites avant activation

La migration n'a pas été appliquée à la base principale. Aucun test, serveur,
navigateur ou appel Stripe réel n'a été exécuté par Codex. R4, le rapprochement et
A2 restent **non validés** en attendant les résultats utilisateur.

Avant activation : obtenir la date réelle de première utilisation de Checkout
pour chaque compte/mode ; préparer l'orchestrateur et son traitement des
réservations de dossier ; valider le chargement Medusa et les migrations dans un
environnement jetable. Aucun historique n'est initialisé par défaut.
