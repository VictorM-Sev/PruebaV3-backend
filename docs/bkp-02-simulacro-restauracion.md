# BKP-02 · Simulacro de Restauración de Base de Datos

- **Responsable:** Yaniel
- **Revisor:** Garving
- **Fecha de ejecución:** 2026-12-07
- **Entorno:** PostgreSQL 16 (Ubuntu 24.04 / WSL2)

## 1. Procedimiento ejecutado

1. Se generó un respaldo lógico completo en formato custom de PostgreSQL (`pg_dump -Fc`) a partir de la base de datos `sigce`.
2. Se ejecutó el script automatizado de validación:
   ```bash
   ./infra/scripts/verify-backup-restore.sh <ruta-del-respaldo> sigce
   ```
3. El script creó una base de datos limpia (`sigce_restore_check`), ejecutó `pg_restore` midiendo el tiempo exacto en milisegundos y comparó `SELECT COUNT(*)` en las 19 tablas del esquema contra la base original `sigce`.
4. Al finalizar la comprobación, el script eliminó automáticamente la base temporal `sigce_restore_check`.

## 2. Resultados y tiempos

- **Formato del respaldo:** PostgreSQL Custom Dump (`.dump`, `pg_dump -Fc`)
- **Base origen:** `sigce`
- **Base destino de prueba:** `sigce_restore_check` (creada limpia y eliminada al finalizar)
- **Tiempo total de restauración:** `797 ms` (`0.80 s`)
- **Estado final:** Exitosa (0 errores, 100 % de conteos coincidentes)

| Tabla | Base Original | Base Restaurada | Estado |
| :--- | :---: | :---: | :---: |
| `users` | `0` | `0` | OK |
| `roles` | `0` | `0` | OK |
| `user_roles` | `0` | `0` | OK |
| `campuses` | `0` | `0` | OK |
| `academic_areas` | `0` | `0` | OK |
| `academic_programs` | `0` | `0` | OK |
| `certificate_types` | `0` | `0` | OK |
| `participants` | `0` | `0` | OK |
| `media` | `0` | `0` | OK |
| `certificate_templates` | `0` | `0` | OK |
| `template_signers` | `0` | `0` | OK |
| `certificates` | `0` | `0` | OK |
| `signers` | `0` | `0` | OK |
| `signature_requests` | `0` | `0` | OK |
| `digital_signatures` | `0` | `0` | OK |
| `generated_pdfs` | `0` | `0` | OK |
| `email_logs` | `0` | `0` | OK |
| `audit_logs` | `0` | `0` | OK |
| `system_settings` | `0` | `0` | OK |

## 3. Problemas detectados y mitigaciones

- **Parámetro `?schema=public` en `DATABASE_URL`:** `pg_dump` rechaza parámetros de consulta propios de Prisma en la URI de conexión (`invalid URI query parameter: "schema"`). Se resolvió parseando la URL de conexión para exportar las variables estándar `PGHOST`, `PGPORT`, `PGUSER` y `PGPASSWORD`.
- **Conflictos de propietario (`OWNER`):** Al restaurar entre distintos entornos (local vs. CI/staging), `pg_restore` intenta reasignar dueños originales. Se mitigó utilizando `--no-owner --no-privileges` para que todos los objetos pertenezcan al usuario activo.
- **Colisión en base destino:** Si la base destino ya existe, la restauración falla por duplicidad de objetos. El script garantiza un entorno limpio ejecutando `DROP DATABASE IF EXISTS` + `CREATE DATABASE` antes de restaurar y limpiando al salir (`trap cleanup EXIT`).
