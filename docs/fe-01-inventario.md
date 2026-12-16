# FE-01 · Inventario de llamadas del frontend contra el contrato

- Responsable: Oliver · Revisa: Garving
- Contrato: `packages/contracts/openapi.yaml` (25 rutas, 34 operaciones, v0.2.0) y `packages/contracts/src/index.ts`
- Frontend revisado: repositorio `sigce-frontend`, commit `31000f2`, carpeta `src/features/*/api/` y `src/lib/api/client.ts`
- Alcance: solo inventario. No se cambió código ni el contrato.

## 1. Cómo llama el frontend

- Todas las rutas salen de `apiFetch` (`src/lib/api/client.ts`) con la base `/api/v1`. `next.config.ts` la redirige a `API_URL` (por defecto `http://localhost:4000`). Coincide con el servidor local del contrato.
- Envía la cookie (`credentials: "include"`) y no manda cabecera `Authorization`. Coincide con `cookieAuth` (`sigce_session`).
- Si una respuesta es 401 (salvo en login, refresh y logout), llama a `POST /auth/refresh` una vez y repite la petición.
- Una respuesta 204 se trata como vacía; el resto se lee como JSON.
- Las listas esperan `{ items, nextCursor }` y usan `cursor` y `limit` en la query. Coincide con `Paginated<T>` del contrato.
- Los errores esperan `{ statusCode, code, message, path?, requestId?, timestamp? }`. Coincide con `Error`.
- Con `NEXT_PUBLIC_USE_MOCKS=true` ninguna de estas llamadas sale a la red.

## 2. Llamadas del frontend contra el contrato

Estado: **OK** = existe en el contrato. Las 26 llamadas que faltaban se añadieron en la v0.2.0 del contrato (tickets AUTH-05, USR-01, TPL-01, TPL-02, SGN-01, MED-01, RPT-01).

### Auth

| # | Llamada del frontend | Contrato | Estado | Detalle |
|---|---|---|---|---|
| 1 | `GET /auth/me` → `User` | `GET /auth/me` | OK | Los 5 campos de `User` más `permissions` (AUTH-06). |
| 2 | `POST /auth/login` `{email, password}` → `{user, mustChangePassword}` | `POST /auth/login` | OK | El contrato exige `password` de 8 o más caracteres; hay que confirmar que el formulario valida lo mismo. |
| 3 | `POST /auth/logout` | `POST /auth/logout` | OK | Responde 204. |
| 4 | `POST /auth/refresh` (en `client.ts`) | `POST /auth/refresh` | OK | Responde 204. |
| 5 | `POST /auth/change-password` `{currentPassword, newPassword}` | no existe | OK | El propio código lo marca «pendiente de confirmar la ruta con Backend». `/cambiar-contrasena` depende de esto. |

### Usuarios y roles (tipos marcados como «provisional» en `types.ts`)

| # | Llamada | Estado | Detalle |
|---|---|---|---|
| 6 | `GET /users` (query `search, role, status, cursor, limit`) → `CursorPage<ManagedUser>` | OK | `ManagedUser` = `User` + `status`, `lastLoginAt`, `createdAt`. |
| 7 | `POST /users` | OK | |
| 8 | `GET /users/{id}` | OK | |
| 9 | `PATCH /users/{id}` | OK | |
| 10 | `PATCH /users/{id}/status` | OK | |
| 11 | `GET /roles` → `Role[]` | OK | Agrega campos a `code, label, userCount` (USR-03). |
| 11b | `POST /roles`, `GET /roles/{id}`, `PATCH /roles/{id}`, `DELETE /roles/{id}`, `PATCH /roles/{id}/status` | OK | Catálogo de roles (USR-03); el frontend aún no las usa. |

### Plantillas

| # | Llamada | Estado | Detalle |
|---|---|---|---|
| 12 | `GET /templates` (query `search, status, cursor, limit`) | OK | `Template` es grande: `elements` con 4 tipos (TEXT, IMAGE, QR, SIGNATURE), `signerIds`, `backgroundMediaId`. |
| 13 | `POST /templates` | OK | |
| 14 | `GET /templates/{id}` | OK | |
| 15 | `PATCH /templates/{id}` | OK | |
| 16 | `DELETE /templates/{id}` | OK | |
| 17 | `PATCH /templates/{id}/status` | OK | Estados `DRAFT, ACTIVE, ARCHIVED`. |
| 18 | `POST /templates/{id}/duplicate` | OK | |
| 19 | `GET /templates/{id}/preview` → `{template, values}` | OK | |

### Firmantes

| # | Llamada | Estado | Detalle |
|---|---|---|---|
| 20 | `GET /signers` (query `search, status, cursor, limit`) | OK | |
| 21 | `POST /signers` | OK | |
| 22 | `GET /signers/{id}` | OK | |
| 23 | `PATCH /signers/{id}` | OK | |
| 24 | `PATCH /signers/{id}/status` | OK | |

### Medios (archivos)

| # | Llamada | Estado | Detalle |
|---|---|---|---|
| 25 | `GET /media` (query `usage, search, cursor, limit`; el límite por defecto del frontend es 24) | OK | |
| 26 | `GET /media/{id}` | OK | |
| 27 | `POST /media` (`multipart/form-data`: `file`, `usage`) | OK | Es la única llamada con formulario, no JSON. Se relaciona con el ticket de subida de archivos. |
| 28 | `DELETE /media/{id}` | OK | El frontend espera un 409 `MEDIA_IN_USE` si el archivo está en uso. |

### Reportes

| # | Llamada | Estado | Detalle |
|---|---|---|---|
| 29 | `GET /reports/summary` (query `from, to, programId`) → `ReportSummary` | OK | |
| 30 | `GET /reports/programs` → `ReportProgram[]` | OK | |

## 3. Endpoints del contrato que el frontend no llama

| Endpoint | Estado | Detalle |
|---|---|---|
| `GET /health`, `GET /ready` | Sin uso | Son para infraestructura, no para el frontend. Es normal. |
| `GET /certificates` | **Sin uso todavía** | Los tipos `Certificate` y `CursorPage` ya existen en `types.ts` y coinciden con el contrato. Falta el módulo `src/features/certificates/` (solo tiene README; es de Emmanuel). |
| `GET /public/verify/{token}` | **Sin uso todavía** | El tipo `PublicVerification` ya existe y coincide con el contrato. Falta `src/features/public-verification/` (solo README; es de Oliver). |
| `PATCH /certificates/{id}/status` | **Sin uso todavía** | Añadido en la v0.2.0 al integrar CER-02. Envía `targetState` y, al revocar, `reason`. Todavía no hay pantalla que lo use. |
| `GET/PUT /settings/institution` | **Sin uso todavía** | Añadido con SET-01. Lo usará la pantalla `/administracion/ajustes` (issue #45 del frontend). |

## 4. Diferencias de forma en lo que sí existe

| # | Dónde | Frontend | Contrato | Propuesta |
|---|---|---|---|---|
| D1 | `CertificateStatus` | 10 valores, iguales | 10 valores, iguales | Sin cambios. |
| D2 | `PublicVerification.status` | `VALID, REVOKED, EXPIRED` | `VALID, REVOKED, EXPIRED` | Sin cambios. Ojo: es otro vocabulario que `CertificateStatus`; el frontend debe traducirlo. |
| D3 | `LoginResponse` | `mustChangePassword` va dentro de `user` y también fuera | Igual | Está repetido en la respuesta. No rompe nada. Se puede dejar o limpiar. |
| D4 | Tipos en dos sitios | `src/lib/api/types.ts` copia a mano | `packages/contracts/src/index.ts` (`SessionUser`, `Paginated`, `ApiError`) | Los nombres difieren (`User` y `SessionUser`, `CursorPage` y `Paginated`). Hay que decidir cuál es la fuente y quién copia a quién. |
| D5 | `limit` | Cada módulo usa su valor por defecto (24 en medios) | `default: 25, máximo 100` | Alinear al 25 del contrato o aceptar el valor que mande el frontend. |
| D6 | `q` y `search` | El frontend filtra con `search` | `GET /certificates` usa `q` | Cuando se conecte certificados, usar `q`. |

## 5. Resumen

- El frontend hace 30 llamadas distintas.
- **Las 30 existen ya en el contrato v0.2.0.** Ninguna queda sin backend asignado.
- Del contrato, 2 endpoints de negocio aún no se usan desde el frontend: `/certificates` y `/public/verify/{token}`. Es normal: sus módulos están en construcción.
- Los tipos del frontend de usuarios, reportes, plantillas, firmantes y medios dicen «provisional»: ahora deben alinearse con `packages/contracts/src/index.ts` (D4).

## 6. Diferencias con dueño

Los dueños salen de `docs/backlog-sigce.csv`. Todo lo que cambie el contrato pasa por Garving, responsable de API-01.

| Diferencia | Dueño | Ticket | Qué hay que decidir |
|---|---|---|---|
| `POST /auth/change-password` falta | Yaniel | AUTH-01 | Añadirlo al contrato junto a login, refresh y logout. |
| `POST /media` y `GET/DELETE /media/{id}` faltan | Jordy | STO-01 | Forma de la subida (`multipart`: `file`, `usage`) y el 409 `MEDIA_IN_USE`. |
| `/users` y `/roles` faltan | Garving | API-01 (no hay ticket de backend) | Si entra en el alcance del 7 de enero. Si entra, hace falta un ticket nuevo. |
| `/templates` y `/signers` faltan | Garving | API-01 (no hay ticket de backend; PDF-02 de Jordy usa plantillas) | Lo mismo. |
| `/reports/*` faltan | Garving | API-01 (no hay ticket de backend) | Lo mismo. |
| `/certificates` sin uso en el frontend | Emmanuel (frontend) | módulo `certificates` | Conectarlo a `GET /certificates` y usar `q`, no `search` (D6). |
| `/public/verify/{token}` sin uso en el frontend | Oliver | módulo `public-verification` | Conectarlo cuando QR-01 (Jordy) esté listo. |
| D4 y D5: tipos en dos sitios; `limit` 24 o 25 | Garving | API-01 | Fuente única de tipos y valor por defecto de `limit`. |

Cualquier cambio al contrato necesita aprobación del líder (API-01).

## 7. Prueba automática

`packages/contracts/test/inventario.test.mjs` compara este documento con `openapi.yaml` en cada CI (`pnpm test`):

- Cada llamada marcada **OK** existe en el contrato.
- Cada llamada marcada **FALTA** no existe en el contrato. Si alguien la añade, la prueba avisa de que el inventario quedó viejo.
- Cada endpoint del contrato aparece en el inventario.
