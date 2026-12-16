# syntax=docker/dockerfile:1
# Se construye desde la raíz del repositorio (el contexto es todo el monorepo):
#   docker build -f apps/api/Dockerfile -t sigce-api .
# o, más simple:  cd infra && docker compose up -d --build

FROM node:22-alpine AS base
# openssl lo necesita el motor de Prisma en Alpine (musl).
RUN apk add --no-cache openssl \
 && npm install -g pnpm@12.15.0
WORKDIR /app

# ---------- Dependencias (capa cacheable: solo cambia si cambian los package.json) ----------
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile

# ---------- Compilación ----------
FROM deps AS build
COPY . .
# Si el repositorio se clonó en Windows el script puede traer fin de línea CRLF y no ejecutaría.
RUN sed -i 's/\r$//' apps/api/docker-entrypoint.sh \
 && pnpm --filter @sigce/api prisma:generate \
 && pnpm --filter @sigce/api build

# ---------- Ejecución ----------
FROM base AS runtime
ENV NODE_ENV=production \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    CHECKPOINT_DISABLE=1
# pg_dump y pg_restore para los respaldos. Sin número de versión a propósito: los
# paquetes postgresqlNN-client desaparecen de Alpine al salir versiones nuevas.
# Un pg_dump más nuevo que el servidor (PostgreSQL 16) puede respaldarlo sin problema.
RUN apk add --no-cache postgresql-client
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chmod=755 /app/apps/api/docker-entrypoint.sh ./apps/api/docker-entrypoint.sh
WORKDIR /app/apps/api
# La API no necesita privilegios: se ejecuta con el usuario `node` de la imagen.
USER node
EXPOSE 4000
# CMD (y no ENTRYPOINT) para que el servicio `backup` pueda reemplazarlo con su propio comando.
CMD ["./docker-entrypoint.sh"]
