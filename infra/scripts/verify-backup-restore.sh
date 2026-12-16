#!/usr/bin/env bash
set -euo pipefail

# Uso: ./verify-backup-restore.sh <ruta_al_archivo_dump> [base_datos_origen]

DUMP_FILE="${1:-}"
SOURCE_DB="${2:-sigce}"
TARGET_DB="sigce_restore_verify_$(date +%s)"

if [[ -z "$DUMP_FILE" || ! -f "$DUMP_FILE" ]]; then
  echo "Error: Debe proporcionar una ruta válida a un archivo de respaldo (.dump o .sql)."
  exit 1
fi

export PGHOST="${PGHOST:-localhost}"
export PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-sigce}"
export PGPASSWORD="${PGPASSWORD:-sigce}"

cleanup() {
  echo "Limpiando base de datos temporal: $TARGET_DB..."
  psql -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$TARGET_DB\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== Iniciando simulación de restauración (BKP-02) ==="
echo "Archivo de respaldo: $DUMP_FILE"
echo "Base de datos origen: $SOURCE_DB"
echo "Base de datos temporal: $TARGET_DB"

START_MS=$(date +%s%3N)

echo "[1/3] Creando base de datos limpia..."
psql -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$TARGET_DB\";" >/dev/null
psql -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$TARGET_DB\";" >/dev/null

echo "[2/3] Restaurando respaldo..."
if [[ "$DUMP_FILE" == *.sql ]]; then
  psql -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$DUMP_FILE" >/dev/null
else
  pg_restore --no-owner --no-privileges -d "$TARGET_DB" "$DUMP_FILE" >/dev/null
fi

echo "[3/3] Verificando integridad y conteo de registros..."
TABLES=$(psql -d "$SOURCE_DB" -Atc "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename != '_prisma_migrations' ORDER BY tablename;")

MISMATCH=0
for TABLE in $TABLES; do
  SRC_COUNT=$(psql -d "$SOURCE_DB" -Atc "SELECT COUNT(*) FROM \"$TABLE\";")
  TGT_COUNT=$(psql -d "$TARGET_DB" -Atc "SELECT COUNT(*) FROM \"$TABLE\";")
  if [[ "$SRC_COUNT" != "$TGT_COUNT" ]]; then
    echo "DISCREPANCIA en tabla '$TABLE': Origen=$SRC_COUNT vs Restaurada=$TGT_COUNT"
    MISMATCH=1
  else
    echo "OK -> $TABLE: $TGT_COUNT registros"
  fi
done

END_MS=$(date +%s%3N)
ELAPSED_MS=$((END_MS - START_MS))
ELAPSED_SEC=$(awk "BEGIN {printf \"%.2f\", $ELAPSED_MS / 1000}")

echo "=================================================="
echo "Restauración completada sin errores en ${ELAPSED_SEC}s (${ELAPSED_MS} ms)"

if [[ "$MISMATCH" -ne 0 ]]; then
  echo "FALLO: Se encontraron discrepancias en el conteo de registros."
  exit 1
fi

echo "ÉXITO: Todos los conteos coinciden al 100%."
