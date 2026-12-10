# Contexte de build : racine du monorepo (docker build -f apps/api/Dockerfile .)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts -w @chantierflow/shared -w @chantierflow/api
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @chantierflow/shared \
 && npm run db:generate -w @chantierflow/api \
 && npm run build -w @chantierflow/api

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# --ignore-scripts saute le build de shared, mais aussi le téléchargement du moteur de migration Prisma.
RUN npm ci --omit=dev --ignore-scripts -w @chantierflow/api \
 && npm rebuild @prisma/engines && npm cache clean --force
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
# Stockage local des photos quand S3_BUCKET est vide (monter un volume ici).
RUN mkdir -p apps/api/uploads && chown node:node apps/api/uploads
USER node
WORKDIR /app/apps/api
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:${PORT:-3001}/health || exit 1
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main.js"]
