#!/bin/sh
# Arranque de la API dentro del contenedor:
#   1. comprueba los secretos de sesión,
#   2. aplica las migraciones pendientes,
#   3. (opcional) carga los datos de prueba,
#   4. inicia el servidor.
set -eu

if [ -z "${JWT_ACCESS_SECRET:-}" ] || [ -z "${JWT_REFRESH_SECRET:-}" ]; then
  echo "[sigce] ERROR: faltan JWT_ACCESS_SECRET y/o JWT_REFRESH_SECRET." >&2
  echo "[sigce] Genera uno con: openssl rand -hex 32" >&2
  exit 1
fi

case "${JWT_ACCESS_SECRET}${JWT_REFRESH_SECRET}" in
  *cambia-este-secreto*)
    echo "[sigce] AVISO: usas los secretos de ejemplo. Cámbialos antes de exponer la API." >&2
    ;;
esac

echo "[sigce] Aplicando migraciones..."
./node_modules/.bin/prisma migrate deploy

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[sigce] Cargando datos de prueba (RUN_SEED=true)..."
  node prisma/seed.js
fi

echo "[sigce] Iniciando la API..."
exec node dist/src/main
