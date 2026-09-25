# Build context is the monorepo root: docker build -f apps/api/Dockerfile .
FROM node:22-bookworm-slim AS build
RUN npm install -g pnpm@10.34.5
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc turbo.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm install --frozen-lockfile --filter api...
# prisma.config.ts requires DATABASE_URL to load; `prisma generate` never connects, so a placeholder is fine here.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
RUN pnpm --filter @patudos/shared build \
 && pnpm --filter api prisma:generate \
 && pnpm --filter api build

FROM node:22-bookworm-slim
RUN npm install -g pnpm@10.34.5
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo ./
EXPOSE 3000
# Migrations run on every start; they are idempotent (prisma migrate deploy).
CMD ["sh", "-c", "pnpm --filter api db:deploy && node apps/api/dist/main.js"]
