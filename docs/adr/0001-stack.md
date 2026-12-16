# ADR 0001 · Stack del backend

- **Estado:** propuesto (pendiente de aprobación del líder)
- **Fecha:** 2026-11-24
- **Decisores:** Garving Vásquez (líder de Backend y BD)
- **Contexto:** SIGCE funciona hoy sobre Firebase (Auth, Firestore, Storage) y no hay API propia. Hay que reconstruir la capa de servicios en infraestructura propia, en 30 días hábiles, con un equipo de 5 personas y ~3.5 FTE reales.

## Decisión

| Pieza | Elección | Versión |
|---|---|---|
| Runtime | Node.js | 22 LTS o superior |
| Framework | NestJS | 11.2 (CommonJS) |
| ORM | Prisma | 6.19 |
| Base de datos | PostgreSQL | 16 |
| Contratos | OpenAPI 3.1 + tipos TS compartidos | — |
| Cola de trabajos | pg-boss (sobre el mismo Postgres) | 12 |
| Archivos | S3 compatible (SeaweedFS en local, R2/S3 en producción) | — |
| Correo | Resend (con Mailpit en desarrollo) | — |
| Hash de contraseñas | Argon2id (`@node-rs/argon2`, binarios precompilados) | 2.2 |
| Sesión | JWT corto + refresh en cookie httpOnly | — |
| Pruebas | Jest 30 + `@swc/jest` + Supertest | — |
| Lenguaje | TypeScript | 5.9 |
| Monorepo | pnpm workspaces + Turborepo | — |
| CI | GitHub Actions | — |

## Por qué

- **NestJS** impone estructura (módulos, guards, pipes, filtros), lo que permite que cinco personas toquen el mismo repositorio sin inventar convenciones. El repositorio actual ya está organizado por capas: encaja sin fricción.
- **Prisma** da migraciones versionadas y tipos generados; el esquema queda en el repositorio y se revisa en un PR, no en la consola de nadie.
- **PostgreSQL** aporta transacciones reales para la máquina de estados y la auditoría, restricciones de unicidad para folio y token, y respaldos verificables. El dominio es relacional: personas, programas, certificados y firmas.
- **pg-boss** evita levantar Redis solo para generar un PDF o enviar un correo.
- **S3 compatible** saca los archivos del disco de la aplicación y permite URLs firmadas.

## Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| Seguir con Firebase | Punto único de falla sobre una cuenta sin acceso confirmado; sin contrato propio ni auditoría |
| MongoDB | El dominio es relacional; se pierde integridad referencial y transacciones |
| Supabase self-hosted | Acelera, pero añade una plataforma entera que el equipo no domina y dificulta el control de permisos por endpoint |
| Laravel | Válido si el equipo dominara PHP; no es el caso |
| Microservicios | Sobrecarga operativa injustificable en 6 semanas y 3.5 FTE |
| TypeScript 7 | El compilador nativo es más rápido, pero `ts-jest` aún exige `<7`; se reevalúa después de la entrega |
| NestJS 12 | Se publica como ESM puro: rompe Jest y todo el ecosistema CommonJS que usa el equipo. Se fija la línea 11 (CJS, estable, documentada) |
| Prisma 7 | Elimina `url` del schema y exige `prisma.config.ts` con driver adapter. Demasiado cambio para seis semanas y un equipo en formación: se usa la línea 6 LTS |
| `argon2` (node-gyp) | Requiere compilar binarios nativos en cada máquina y en CI. Se sustituye por `@node-rs/argon2`, con binarios precompilados |

## Consecuencias

- Todo el equipo necesita Node y pnpm; el host de trabajo no tiene Docker, así que la base se toma de una instancia gestionada o del servidor.
- El PDF pasa a generarse en servidor: hay que instalar Chromium en la imagen de despliegue (o usar una librería sin navegador).
- La migración de datos depende de un export de Firestore; si no llega, se importa desde plantillas del CAP.
