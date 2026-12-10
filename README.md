# ChantierFlow

Devis, suivi de chantier et facturation pour les artisans du bâtiment.

## Le problème

Un plombier, un électricien ou un maçon passe ses soirées sur l'administratif : devis rédigés sous Word avec une TVA à 20 %, 10 % ou 5,5 % selon les travaux, acomptes relancés par SMS, photos de chantier perdues dans un téléphone, factures ressaisies à partir du devis. Les erreurs d'arrondi et les oublis d'acompte coûtent de l'argent. Les échanges avec le client (signature, paiement, procès-verbal de réception) restent dispersés.

ChantierFlow réunit tout le cycle dans un seul outil :

- **Devis** avec lignes main-d'œuvre / fournitures, remises, multi-taux de TVA, catalogue de prestations et PDF.
- **Portail client** par lien signé : consultation, signature ou refus du devis, paiement de l'acompte par carte (Stripe), téléchargement des PDF.
- **Terrain** : interventions planifiées, journal de chantier, photos avant/après, procès-verbal de réception signé.
- **Facturation** : facture générée depuis le devis (acompte déduit), avoirs, numérotation continue, suivi des encaissements, PDF Factur-X (EN 16931) et transmission à une Plateforme Agréée (B2Brouter) pour la facturation électronique.
- **Équipe** : rôles patron (`OWNER`) et compagnon (`COLLABORATOR`), invitations par email, connexion par mot de passe ou « Continuer avec Google ».

## Démo en 1 clic

Le bouton « Tester la démo (1 clic) » de la page d'accueil appelle `POST /auth/demo` : l'API crée une **organisation jetable** pour le visiteur, avec clients, devis à tous les stades, factures et chantiers, puis ouvre une session. Chaque visiteur a ses propres données, sans interférence. Elles expirent au bout de 24 h et sont purgées (données et fichiers) à l'appel suivant ou par `npm run demo:reset -w @chantierflow/api`. L'endpoint est limité par IP, avec un plafond global de démos actives.

## Architecture

```
apps/web         Next.js 16 (App Router), Tailwind 4, React Hook Form + Zod     → :3000
apps/api         NestJS 12 (ESM), Prisma 7 + PostgreSQL, Vitest                   → :3001
packages/shared  @chantierflow/shared : schémas Zod, types, règles métier pures
```

### Monorepo et contrats partagés

Workspaces npm, TypeScript strict de bout en bout. `packages/shared` est la source unique des contrats : chaque schéma Zod est utilisé tel quel par le front (`zodResolver` de React Hook Form) et par l'API (`@Body({ schema })` avec le `StandardSchemaValidationPipe` de NestJS). Un champ ajouté au contrat est validé des deux côtés, sans duplication ni classe DTO. Le front n'appelle l'API que via la réécriture `/api/*` de Next.js : même origine, cookie de session `httpOnly` / `SameSite=Lax`, pas de CORS.

### Machine à états du devis

Le cycle de vie est une machine à états explicite (`packages/shared/src/quote-status.ts`), testée unitairement et partagée par l'API (qui l'applique) et le front (qui n'affiche que les actions possibles) :

```
DRAFT → SENT → SIGNED → DEPOSIT_PAID → IN_PROGRESS → INVOICED → PAID
          ├──→ DECLINED      └────────────┴──────────────┘
          └──→ CANCELLED (possible jusqu'à la facturation)
```

Les règles métier y sont centralisées : un devis avec acompte doit passer par `DEPOSIT_PAID` avant le démarrage ou la facturation, un devis sans acompte ne le peut pas, et un devis facturé ne s'annule plus (on émet un avoir).

### Calculs en centimes

Aucun flottant pour l'argent : montants en **centimes** (`Int`), taux et remises en **points de base** (2000 = 20 %), quantités en **millièmes** (2500 = 2,5 m²). Les arrondis (`round(a × b / d)`, au demi supérieur) sont calculés en `BigInt`, donc exacts. Le calcul (`quote-pricing.ts`) applique la remise ligne, puis la remise globale, puis la TVA ventilée par taux. Il est partagé : l'aperçu du formulaire et le montant enregistré sont identiques au centime. L'API recalcule toujours elle-même les totaux au lieu de croire le client.

### Isolation multi-tenant

Chaque entreprise est une `Organization`. Toute donnée métier porte un `organizationId`, et chaque requête de service le reçoit depuis la session (jamais depuis la requête HTTP) et filtre dessus. L'isolation est aussi garantie **par la base** : les relations entre entités d'un même tenant utilisent des clés étrangères composites `(id, organizationId)`, de sorte qu'un devis ne peut pas référencer le client d'une autre entreprise, même en cas de bug applicatif. Les tests e2e vérifient qu'un utilisateur ne peut ni lire ni modifier les ressources d'une autre organisation.

### Webhooks Stripe idempotents

`POST /webhooks/stripe` vérifie la signature sur le corps brut, puis traite l'événement **dans une transaction** qui commence par insérer son identifiant dans `stripe_events` (clé primaire). Un événement rejoué par Stripe viole cette contrainte d'unicité et n'est donc appliqué qu'une fois. Le montant et la devise payés sont comparés à l'acompte attendu avant toute transition `SIGNED → DEPOSIT_PAID`.

### Autres choix

- `AllExceptionsFilter` global : format d'erreur uniforme `{ statusCode, message, path, timestamp }`, sans jamais exposer le détail d'une erreur 500.
- Factures figées : un instantané du devis et de l'entreprise est stocké à l'émission, donc un PDF reste identique même si les données changent ensuite.
- Fichiers via `@nestjs/storage` : disque local en développement, S3 / Cloudflare R2 en production, URLs signées.
- Services externes optionnels : sans clé Resend, les emails sont écrits dans la console ; sans clé Stripe, le paiement en ligne répond 503 et l'acompte peut être encaissé manuellement.

## Lancer en local

Prérequis : Node ≥ 22.12, Docker.

```bash
npm install                                  # compile aussi packages/shared et génère le client Prisma
cp apps/api/.env.example apps/api/.env       # puis renseigner JWT_SECRET
docker compose up -d                         # PostgreSQL sur le port 5433
npm run db:migrate -w @chantierflow/api      # prisma migrate dev
npm run db:seed -w @chantierflow/api         # organisation de démonstration (idempotent)
npm run dev:api                              # http://localhost:3001
npm run dev:web                              # http://localhost:3000
```

Ouvrir http://localhost:3000 puis cliquer sur « Tester la démo ». Le seed crée aussi deux comptes fixes, `marc.durand@durand-plomberie.fr` (patron) et `lucas.petit@durand-plomberie.fr` (compagnon), avec le mot de passe `chantierflow` (ou `SEED_PASSWORD`).

### Variables d'environnement

API, `apps/api/.env` (modèle commenté : `apps/api/.env.example`) :

| Variable | Requise | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | oui | Connexion PostgreSQL |
| `JWT_SECRET` | oui | Signature des sessions (`openssl rand -base64 48`) |
| `PORT` | non | Port de l'API (3001) |
| `WEB_URL` | non | URL du front pour les liens du portail client et des invitations (http://localhost:3000) |
| `TRUST_PROXY` | non | Proxys de confiance (Express `trust proxy`), indispensable derrière un load balancer |
| `SEED_PASSWORD` | non | Mot de passe des comptes du seed (`chantierflow`) |
| `RESEND_API_KEY`, `MAIL_FROM` | non | Envoi des emails ; sans clé, ils sont écrits dans la console |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | non | Paiement d'acompte par carte ; en local : `stripe listen --forward-to localhost:3001/webhooks/stripe` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | non | « Continuer avec Google » ; sans ID ni secret, le bouton est désactivé. URI de redirection par défaut : `WEB_URL` + `/api/auth/google/callback` |
| `B2BROUTER_API_KEY`, `B2BROUTER_API_URL`, `B2BROUTER_ACCOUNT_ID` | non | Transmission des factures électroniques ; sans clé, une Plateforme Agréée de démo répond sans appel réseau |
| `STORAGE_ROOT` | non | Dossier du stockage local (`apps/api/uploads`) |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | non | Stockage S3 / R2 à la place du disque local |
| `TEST_DATABASE_URL` | non | Base des tests e2e (par défaut `<base>_test`, son nom doit finir par `_test`) |

Web : `API_URL` (non requise, http://localhost:3001 par défaut), cible de la réécriture `/api/*`. Elle est lue **au moment de `next build`** et doit donc être définie avant le build de production.

## Déploiement

Deux images construites depuis la racine du monorepo : `apps/api/Dockerfile` (applique `prisma migrate deploy` au démarrage, puis lance l'API) et `apps/web/Dockerfile` (serveur Next.js `standalone`, `API_URL` passée en build arg). Le navigateur ne parle qu'au front, qui relaie `/api/*` vers l'API : pas de `NEXT_PUBLIC_*` ni de CORS à régler.

- **Serveur unique** : créer un `.env` à la racine (`POSTGRES_PASSWORD`, `JWT_SECRET`, `WEB_URL` et les clés optionnelles du tableau ci-dessus), puis `docker compose -f docker-compose.prod.yml up -d --build`. Les photos sont gardées dans un volume si S3 n'est pas configuré.
- **Render** : `render.yaml` décrit la base, l'API et le front (New > Blueprint). Renseigner `WEB_URL` côté API et `API_URL` (URL publique de l'API) côté web, plus S3/R2 : les services Render n'ont pas de disque persistant.

La CI construit les deux images à chaque push et pull request. Sur `main`, le job `deploy` appelle les deploy hooks Render des secrets `DEPLOY_HOOK_API_URL` et `DEPLOY_HOOK_WEB_URL`, et ne fait rien tant qu'ils ne sont pas définis.

## Qualité

```bash
npm run lint
npm run typecheck
npm test                                   # tests unitaires (shared, api)
npm run build
npm run test:e2e -w @chantierflow/api      # base dédiée <base>_test, créée et migrée automatiquement
```

La CI GitHub Actions (`.github/workflows/ci.yml`) lance tout cela sur PostgreSQL, et vérifie en plus qu'une base vierge accepte les migrations puis le seed.
