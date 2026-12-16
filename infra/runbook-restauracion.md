# Runbook: respaldos y restauración de PostgreSQL

## Qué hay

- Un respaldo diario (`pg_dump`, formato custom) a las 06:00 UTC.
- Se guarda en un S3 **externo al servidor de la aplicación**, como `respaldos/sigce-AAAA-MM-DDTHHMMSSZ.dump`.
- Se conserva 30 días. El más reciente no se borra nunca.
- Cubre **solo la base de datos**. Los archivos subidos (el S3 de la aplicación) no entran.

Todos los comandos se ejecutan desde la carpeta `infra/` del servidor.

## Puesta en marcha (una sola vez)

1. Crear un bucket privado en un proveedor S3 fuera del servidor.
2. `cp .env.example .env` (si no existe) y completar las variables `BACKUP_S3_*`.
3. Levantar el servicio: si falta el respaldo del día, lo hace al arrancar.

```bash
docker compose --profile backup up -d --build backup
docker compose logs backup
```

## Comprobar que existe

```bash
docker compose exec backup node dist/src/backup/cli.js check   # falla si el último tiene más de 26 h
docker compose exec backup node dist/src/backup/cli.js list
docker compose ps backup                                       # "unhealthy" = no hay respaldo reciente
```

Nadie recibe un aviso automático: hay que mirar este estado (por ejemplo, en el checklist del viernes).

Respaldo manual, por ejemplo antes de una migración:

```bash
docker compose exec backup node dist/src/backup/cli.js run
```

## Restaurar

Se restaura primero en una base nueva. La base dañada no se toca hasta verificar la copia.

**1. Detener la API** para que nadie escriba:

```bash
docker compose --profile full stop api
```

**2. Entrar al contenedor de respaldos** (el resto de pasos 2 a 5 va dentro):

```bash
docker compose --profile backup run --rm backup sh
```

**3. Elegir y descargar el respaldo:**

```sh
node dist/src/backup/cli.js list
node dist/src/backup/cli.js fetch respaldos/sigce-AAAA-MM-DDTHHMMSSZ.dump /tmp/r.dump
```

**4. Restaurar en una base nueva:**

```sh
createdb sigce_restaurada
pg_restore --exit-on-error --no-owner --dbname=sigce_restaurada /tmp/r.dump
```

**5. Verificar y hacer el cambio.** Revisar que los datos están:

```sh
psql -d sigce_restaurada -c "\dt"
psql -d sigce_restaurada -c "SELECT migration_name FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 3"
psql -d sigce_restaurada -c "ANALYZE" -c "SELECT relname, n_live_tup FROM pg_stat_user_tables ORDER BY relname"
```

Si es correcto, renombrar (la base anterior se conserva como `sigce_anterior`):

```sh
psql -d postgres -c "ALTER DATABASE sigce RENAME TO sigce_anterior"
psql -d postgres -c "ALTER DATABASE sigce_restaurada RENAME TO sigce"
exit
```

Si `POSTGRES_DB` no es `sigce`, usar ese nombre. Si el `RENAME` dice que la base está en uso, queda algún cliente conectado: detenerlo y repetir.

**6. Levantar la API y probar:**

```bash
docker compose --profile full up -d api
curl -f http://localhost:4000/api/v1/health
```

Borrar `sigce_anterior` solo cuando el equipo confirme que no falta nada.

**Servidor nuevo (se perdió todo):** instalar Docker, clonar el repositorio, restaurar `infra/.env` (guardar una copia fuera del servidor), `docker compose up -d postgres` y seguir desde el paso 2. En el paso 5, la base `sigce` vacía se renombra igual.

## Registro de pruebas de restauración

| Fecha | Quién | Entorno | Resultado |
|---|---|---|---|
| 2026-12-05 | Oliver | Local (Windows), PostgreSQL 18 temporal, datos de `seed.js`, S3 **simulado** | `run`, `check`, `fetch` y `pg_restore` correctos; mismos conteos en las 21 tablas |

Pendiente: repetir en el servidor con PostgreSQL 16, la imagen Docker y el S3 externo real.
