# SIGCE · Arranque con Docker

Levanta **PostgreSQL + almacenamiento S3 (SeaweedFS) + Mailpit + la API** con un solo comando.
Solo necesitas Docker con Compose v2 (Docker Desktop, o Docker Engine en Linux/WSL).

## Arranque rápido

```bash
cd infra
cp .env.example .env        # opcional para probar; obligatorio ajustarlo en un servidor
docker compose up -d --build
```

Desde la raíz del repo también sirve: `pnpm docker:up` (no hace falta `cd infra`).

La primera vez tarda unos minutos (descarga imágenes y compila). Al arrancar, el contenedor de la API:

1. aplica las migraciones de Prisma (`prisma migrate deploy`),
2. carga los datos de prueba si `RUN_SEED=true` (valor por defecto),
3. inicia el servidor.

## Comprobar que funciona

```bash
docker compose ps                                  # api debe aparecer "healthy"
curl http://localhost:4000/api/v1/health
curl http://localhost:4000/api/v1/ready            # confirma la conexión a la base
docker compose logs -f api
```

| Servicio | Dirección |
|---|---|
| API | http://localhost:4000/api/v1 |
| PostgreSQL | `127.0.0.1:5432` (usuario/clave/base: `sigce`) |
| S3 (SeaweedFS) | http://localhost:8333 (el bucket se crea solo al primer archivo) |
| Mailpit (correo de pruebas) | http://localhost:8025 |

Usuarios de prueba (solo con `RUN_SEED=true`), contraseña `Sigce2026!`:

- `admin@sigce.uapa.edu.do` (administrador)
- `coordinacion@sigce.uapa.edu.do`
- `verificador@sigce.uapa.edu.do`

## Variables importantes (`infra/.env`)

| Variable | Para qué sirve |
|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Firman las sesiones. **Cámbialos** (`openssl rand -hex 32`). El arranque avisa si siguen siendo los de ejemplo y se niega a iniciar si faltan. |
| `CORS_ORIGIN` | URL(s) del frontend, separadas por coma. |
| `COOKIE_SECURE` | `false` para probar por `http://localhost`; `true` detrás de HTTPS. |
| `S3_PUBLIC_ENDPOINT` | Dirección del S3 **vista desde el navegador**; con ella se firman los enlaces de descarga. En un servidor: `https://archivos.tudominio`. |
| `RUN_SEED` | `true` crea usuarios y certificados de prueba. En producción, `false`. |

## Comandos útiles

```bash
docker compose down            # detiene (conserva los datos)
docker compose down -v         # detiene y BORRA base de datos y archivos
docker compose up -d --build api   # reconstruir solo la API tras cambiar código
docker compose exec api node prisma/seed.js   # volver a sembrar (es idempotente)
docker compose --profile backup up -d --build backup   # respaldos diarios (ver runbook-restauracion.md)
```

## Notas para producción

- Pon la API detrás de un proxy con HTTPS (Caddy, Nginx o Traefik) y usa `COOKIE_SECURE=true`.
- Cambia `POSTGRES_PASSWORD` **antes** del primer arranque (el volumen conserva la clave original).
- El S3 de SeaweedFS en este compose acepta cualquier credencial: úsalo solo en desarrollo.
  En producción apunta `S3_ENDPOINT`/credenciales a un S3 real.
- El usuario de prueba `admin@…` y su clave son públicos: con `RUN_SEED=false` crea tu propio administrador.
