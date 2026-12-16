# ADR 0002 · Monorepo y separación del frontend

- **Estado:** propuesto
- **Fecha:** 2026-11-24
- **Contexto:** existe un repositorio del cliente en Next.js 15 con más de 48 000 líneas, historia propia y un equipo de frontend que sigue trabajando en él. Hay que decidir dónde vive el backend nuevo y cómo se comparte el contrato.

## Decisión

1. Se crea un **repositorio nuevo** (`sigce-backend`) en formato **monorepo ligero**: `apps/api`, `packages/contracts`, `infra/` y `docs/`.
2. **El repositorio del cliente no se clona dentro.** El frontend sigue viviendo y versionándose donde está.
3. El contrato se comparte por **archivo versionado** (`packages/contracts/openapi.yaml`), copiado o publicado como paquete cuando haga falta. No se acopla el despliegue de un equipo al del otro.
4. Si más adelante se decide unificar, `apps/web` entra como carpeta sin reescribir nada.

## Por qué no meter el repo del cliente dentro

- **Historia y permisos:** el repositorio del cliente tiene su propio historial, sus ramas y sus colaboradores. Un `clone` dentro de otro repositorio obliga a reescribir historia o a perder trazabilidad.
- **Despliegue:** el frontend se despliega en Vercel y el backend en un VPS. Un monorepo único acopla dos pipelines que hoy son independientes.
- **Riesgo:** cualquier error de estructura en el repositorio del cliente bloquea a un equipo que no participa de esta migración.
- **Plazo:** quedan 30 días hábiles. Reorganizar el repositorio de otro equipo no aporta valor al entregable.

## Por qué monorepo y no varios repositorios

- Un solo `pnpm install`, un solo CI, una sola revisión.
- El contrato y el código cambian en el mismo PR: si cambia un endpoint, se actualiza `openapi.yaml` en el mismo commit.
- Con 5 personas y 6 semanas, la coordinación entre repositorios cuesta más de lo que ahorra.

## Consecuencias

- El frontend consume la API por HTTP con las **mismas rutas** (`/api/v1/*`) mediante `rewrites` de Next durante la transición: no hay que tocar 30 archivos de una vez.
- Los tipos compartidos se mantienen a mano hasta que se genere el cliente desde OpenAPI.
- Si el backend crece (trabajos en background, panel interno), se añaden `apps/*` sin tocar la estructura.

## División interna

Las carpetas se organizan **por dominio**, no por equipo ni por persona:

```
src/auth · src/catalogs · src/participants · src/certificates
src/documents · src/public · src/audit
```

Motivo: el reparto de trabajo cambia cada semana; la estructura del código no debería. El reparto vive en `docs/backlog-sigce.csv`.
