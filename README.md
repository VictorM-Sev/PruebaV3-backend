# SIGCE · Backend y Base de Datos

API de SIGCE (Sistema Integral de Gestión de Certificaciones) reconstruida sobre **NestJS + Prisma + PostgreSQL**, como reemplazo de la capa de servicios que hoy vive en Firebase.

> **Contexto:** el sistema ya existe y funciona en `apps/web` del repositorio del cliente (`100023804-uapa/Sistema-Integral-de-Gestion-de-Certificaciones`). Este repositorio **no reescribe el producto**: sustituye su infraestructura. El dominio, las reglas de certificación y la interfaz se conservan.

---

## Estructura

```
sigce-backend/
├─ apps/
│  └─ api/                 API NestJS (módulos por dominio)
│     ├─ prisma/           esquema y migraciones
│     ├─ src/
│     │  ├─ common/        filtros, interceptores, guards, decoradores
│     │  ├─ health/        /health y /ready
│     │  ├─ prisma/        PrismaService
│     │  └─ <dominio>/     auth, catalogs, participants, certificates,
│     │                    documents, public, audit
│     └─ test/             pruebas e2e
├─ packages/
│  └─ contracts/           openapi.yaml + tipos compartidos
├─ infra/                  docker-compose (PostgreSQL, S3, Mailpit)
├─ docs/                   ADR, convenciones y plan de trabajo
└─ .github/workflows/      CI
```

**División por dominio, no por persona.** Cada módulo de `src/` agrupa todo lo de su ámbito (controlador, servicio, DTO, pruebas). El reparto de trabajo vive en `docs/backlog-sigce.csv`, no en las carpetas: así dos personas pueden tocar el mismo módulo sin renombrar nada.

---

## Requisitos

- Node.js 22 o superior
- pnpm 12 (`corepack enable`)
- PostgreSQL 16 (Docker o instancia gestionada)

## Arranque con Docker (todo incluido)

```bash
cd infra && cp .env.example .env && docker compose up -d --build
```

Levanta PostgreSQL, S3, Mailpit y la API ya migrada y con datos de prueba. Guía completa en [`DOCKER.md`](DOCKER.md).

## Arranque rápido (desarrollo local sin contenedor para la API)

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # ajusta DATABASE_URL
pnpm db:generate
pnpm db:migrate                             # crea las tablas
pnpm --filter @sigce/api dev                # API en http://localhost:4000/api/v1
```

> Si `pnpm` avisa de *build scripts* ignorados, ejecuta una vez `pnpm approve-builds` y acepta `prisma`, `@prisma/engines` y `@swc/core`.

Comprobar:

```bash
curl http://localhost:4000/api/v1/health
curl http://localhost:4000/api/v1/ready
```

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm dev` | API en modo watch |
| `pnpm build` | Compila todo el workspace |
| `pnpm lint` | ESLint |
| `pnpm test` | Pruebas unitarias |
| `pnpm --filter @sigce/api test:e2e` | Pruebas e2e |
| `pnpm db:migrate` | Migraciones de Prisma |
| `pnpm db:studio` | Explorador de base de datos |
| `pnpm db:reset` | Reinicia la base (borra datos) |
| **`pnpm verificar`** | **Verificación completa antes de integrar: levanta Docker, crea una base limpia, aplica las migraciones, siembra datos de prueba, compila y corre toda la suite. Sale con error si algo falla.** |

### Antes de abrir un PR

```bash
pnpm verificar
```

No integres nada con la salida en rojo. La prueba de restauración de respaldos se
salta sola si `pg_dump` y `psql` no están instalados en el equipo (en Windows no
vienen por defecto; en WSL sí), y deja el aviso en la salida.

## Propuestas en PDF

Dos documentos listos para compartir, dentro del propio repositorio:

| Documento | Qué contiene | Para quién |
|---|---|---|
| [`docs/pdf/plan-reconstruccion-backend.pdf`](docs/pdf/plan-reconstruccion-backend.pdf) | 15 láminas: el problema, la decisión, qué se conserva y qué se migra, modelo de datos, seguridad, reparto y cronograma | Líder de equipo, jurado y presentación general |
| [`docs/pdf/avances-y-asignaciones.pdf`](docs/pdf/avances-y-asignaciones.pdf) | 9 láminas: estado real del proyecto, cómo verificarlo, quién hace qué y con qué fecha de primera entrega, reglas de trabajo | Equipo de Backend y Base de Datos |

Las fuentes editables son `presentacion-migracion-backend.html` y `avances-y-asignaciones.html`; se exportan a PDF con el navegador (Imprimir → Guardar como PDF, tamaño 1280×720).

## Documentación

- `docs/adr/0001-stack.md` — por qué Nest, Prisma y PostgreSQL
- `docs/adr/0002-monorepo.md` — por qué monorepo y por qué el frontend no vive aquí
- `docs/plan-maestro.md` — reparto, tiempos, revisión e integración
- `docs/backlog-sigce.csv` — 53 tickets con fechas, horas y revisor
- `docs/anexo-calendario.md` — el mismo backlog ordenado por persona
- `packages/contracts/openapi.yaml` — contrato de la API
- `docs/pdf/` — las dos propuestas en PDF (plan y avances)

## Reglas del repositorio

1. Sin prueba no hay merge; sin CI verde tampoco (desde el 3 de diciembre).
2. No se toca `packages/contracts` sin aprobación del líder.
3. Ningún secreto ni dato personal real en el repositorio.
4. Un PR, un ticket, menos de 400 líneas.
