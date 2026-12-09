# ChantierFlow

Monorepo TypeScript strict, workspaces npm (Node ≥ 22.12).

## Règle obligatoire : Context7

Toute question ou tout code touchant une bibliothèque (Next.js, NestJS, Prisma, Zod, React Hook Form, Tailwind, ESLint, Vitest…) passe d'abord par **Context7** (`resolve-library-id` puis `query-docs`), même si la réponse semble connue. Les versions installées sont plus récentes que les données d'entraînement. Vérifier aussi la version publiée (`npm view <pkg> version`) avant tout ajout de dépendance.

## Architecture

```
apps/web         Next.js 16 (App Router, src/), Tailwind 4, React Hook Form + Zod   → port 3000
apps/api         NestJS 12 (ESM), Prisma 7 + PostgreSQL, Vitest                       → port 3001
packages/shared  @chantierflow/shared : schémas Zod + types inférés, compilé dans dist/
```

- `packages/shared` est la **source unique des contrats** front/back : un schéma Zod `xxxSchema` + `export type Xxx = z.infer<typeof xxxSchema>`. Le front l'utilise avec `zodResolver`, l'API avec `@Body({ schema: xxxSchema })`.
- Shared est compilé (`dist/`) au `postinstall` ; après une modification : `npm run build -w @chantierflow/shared`.
- API : `ValidationPipe` (whitelist, forbidNonWhitelisted, transform) + `StandardSchemaValidationPipe` globaux ; `AllExceptionsFilter` global (`src/common/filters/`) renvoie `{ statusCode, message, path, timestamp }` et ne divulgue jamais le détail d'une erreur 500.
- Démo : `POST /auth/demo` crée une organisation jetable par visiteur (`demoExpiresAt`, 24 h) via `src/demo/demo-data.ts`, partagé avec le seed ; `purgeOrganizations` supprime données et fichiers.
- Prisma : schéma `apps/api/prisma/schema.prisma`, config `apps/api/prisma.config.ts`, client généré dans `apps/api/src/generated/prisma` (ignoré par git). Injecter `PrismaService` (module global), ne jamais instancier `PrismaClient` ailleurs.
- `apps/web/AGENTS.md` et `apps/api/AGENTS.md` contiennent les consignes propres à chaque framework.

## Conventions de nommage

- Fichiers : `kebab-case`, suffixés par rôle côté API : `chantiers.module.ts`, `chantiers.controller.ts`, `chantiers.service.ts`, `roles.guard.ts`, `*.filter.ts`, `*.spec.ts` (unitaire, à côté du code), `test/*.e2e-spec.ts`.
- API : un module par domaine métier dans `src/<domaine>/` (Module, Controller, Service, Guards du domaine) ; transverse dans `src/common/` (`filters/`, `guards/`, `pipes/`…). Imports relatifs en `.js` (ESM).
- Web : composants `PascalCase.tsx`, hooks `useXxx.ts`, alias `@/*` → `src/*`.
- Classes `PascalCase`, variables/fonctions `camelCase`, schémas Zod `camelCaseSchema`, types `PascalCase`.
- Prisma : modèles `PascalCase` singulier, champs `camelCase`, tables mappées en `snake_case` pluriel (`@@map("chantiers")`).

## Commandes (depuis la racine)

```
docker compose up -d                       # PostgreSQL local
npm run dev:web | npm run dev:api
npm run lint | npm run typecheck | npm test
npm run test:e2e -w @chantierflow/api      # base dédiée <base>_test (ou TEST_DATABASE_URL), stockage temporaire
npm run demo:reset -w @chantierflow/api    # purge les démos visiteurs expirées (--all : toutes)
npm run db:migrate -w @chantierflow/api    # prisma migrate dev
npm run db:generate -w @chantierflow/api
```

Copier `apps/api/.env.example` en `apps/api/.env`. La CI (`.github/workflows/ci.yml`) exécute lint, typecheck et tests.

## Versions épinglées volontairement

- TypeScript `~6.0` : TS 7 est sorti mais `typescript-eslint` et `eslint-config-next` exigent `<6.1`.
- Prisma `7.10.x` : le tag `latest` de npm pointe sur une RC 8.0.
