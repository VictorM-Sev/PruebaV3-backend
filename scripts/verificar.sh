#!/usr/bin/env bash
# Verificacion completa del backend: base limpia, migraciones, compilacion y pruebas.
#
#   bash scripts/verificar.sh
#
# Sale con codigo 0 solo si todo pasa. Pensado para correr antes de abrir un PR
# o integrar trabajo de otro, sin depender de GitHub Actions.

set -u

BASE=sigce_verificar
FALLOS=0
paso() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }
ok()   { printf '  ok   %s\n' "$1"; }
mal()  { printf '  FALLO %s\n' "$1"; FALLOS=$((FALLOS + 1)); }

# --- 1. Docker: nativo o dentro de WSL -------------------------------------
paso "Docker"
if command -v docker >/dev/null 2>&1; then
  DOCKER="docker"
elif command -v wsl >/dev/null 2>&1; then
  DOCKER="wsl -d Ubuntu-24.04 -u root -- docker"
else
  mal "no hay docker ni wsl en este equipo"
  echo "Instala Docker o WSL con Docker Engine antes de verificar."
  exit 1
fi

if ! $DOCKER info >/dev/null 2>&1; then
  echo "  arrancando Docker..."
  wsl -d Ubuntu-24.04 -u root -- systemctl start docker >/dev/null 2>&1 || true
  sleep 5
fi
if $DOCKER info >/dev/null 2>&1; then ok "Docker responde"; else mal "Docker no responde"; exit 1; fi

# --- 2. Servicios -----------------------------------------------------------
paso "Servicios (Postgres, S3, Mailpit)"
RAIZ_INFRA="$(cd "$(dirname "$0")/.." && pwd)/infra"
if $DOCKER ps --format '{{.Names}}' 2>/dev/null | grep -q sigce-postgres-1; then
  ok "ya estaban levantados"
else
  $DOCKER compose -f "$RAIZ_INFRA/docker-compose.yml" up -d postgres s3 mailpit >/dev/null 2>&1 \
    && ok "levantados" || mal "no se pudieron levantar"
fi

for i in $(seq 1 20); do
  $DOCKER exec sigce-postgres-1 pg_isready -U sigce >/dev/null 2>&1 && break
  sleep 1
done
$DOCKER exec sigce-postgres-1 pg_isready -U sigce >/dev/null 2>&1 \
  && ok "Postgres acepta conexiones" || { mal "Postgres no responde"; exit 1; }

# --- 3. Base limpia ---------------------------------------------------------
paso "Base de datos limpia ($BASE)"
$DOCKER exec sigce-postgres-1 psql -U sigce -d postgres -q \
  -c "DROP DATABASE IF EXISTS $BASE;" -c "CREATE DATABASE $BASE;" >/dev/null 2>&1 \
  && ok "base recreada" || { mal "no se pudo crear la base"; exit 1; }

export DATABASE_URL="postgresql://sigce:sigce@127.0.0.1:5432/$BASE?schema=public"

# --- 4. Migraciones ---------------------------------------------------------
paso "Migraciones"
if (cd apps/api && pnpm exec prisma migrate deploy >/tmp/verificar-migrate.log 2>&1); then
  TABLAS=$($DOCKER exec sigce-postgres-1 psql -U sigce -d "$BASE" -t \
    -c "select count(*) from information_schema.tables where table_schema='public';" | tr -d ' \r')
  ok "aplicadas · $TABLAS tablas"
else
  mal "las migraciones fallaron"
  tail -20 /tmp/verificar-migrate.log
fi

# --- 5. Datos de prueba -----------------------------------------------------
paso "Datos de prueba (seed)"
if (cd apps/api && node prisma/seed.js >/tmp/verificar-seed.log 2>&1); then
  ok "catálogos, usuarios y certificados cargados"
else
  mal "el seed falló"
  tail -10 /tmp/verificar-seed.log
fi

# --- 6. Cliente Prisma ------------------------------------------------------
paso "Cliente Prisma"
pnpm --filter @sigce/api prisma:generate >/dev/null 2>&1 \
  && ok "generado" || mal "no se pudo generar el cliente"

# --- 6. Compilacion ---------------------------------------------------------
paso "Compilacion"
if pnpm build >/tmp/verificar-build.log 2>&1; then ok "compila"; else
  mal "no compila"; grep -E "error TS" /tmp/verificar-build.log | head -10
fi

# --- 7. Pruebas -------------------------------------------------------------
paso "Pruebas"
if pnpm test >/tmp/verificar-test.log 2>&1; then
  grep -E "Tests:" /tmp/verificar-test.log | tail -1 | sed 's/^/  ok   /'
else
  mal "hay pruebas en rojo"
  grep -E "✕|●.*›|Tests:" /tmp/verificar-test.log | head -15
fi

# --- Resumen ----------------------------------------------------------------
echo
if [ "$FALLOS" -eq 0 ]; then
  printf '\033[1;32mTODO EN VERDE\033[0m · base limpia, migraciones, compilacion y pruebas\n'
  exit 0
else
  printf '\033[1;31m%d PASO(S) FALLARON\033[0m · no integres hasta resolver\n' "$FALLOS"
  exit 1
fi
