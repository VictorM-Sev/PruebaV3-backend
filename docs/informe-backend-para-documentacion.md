# SIGCE · Informe del equipo de Backend y Base de Datos para Documentación

**De:** Garving Vásquez Severino — líder de Backend y Base de Datos
**Para:** equipo de Documentación
**Fecha:** 12 de diciembre de 2026
**Alcance:** lo que está construido y verificado a esta fecha. No es un documento formal: es el material para que ustedes lo redacten e integren.

Todos los números de este informe están contados en el repositorio (`sigce-backend`) el día de la fecha, no tomados de memoria.

---

## 1 · Arquitectura y estructura del backend

El backend es un **monorepo** con la API separada del contrato que consume el frontend:

```
sigce-backend/
├─ apps/api/           API NestJS, un módulo por dominio
│  ├─ prisma/          esquema, migraciones y datos de prueba
│  ├─ src/common/      filtros, interceptores, guard de sesión, decoradores
│  └─ src/<dominio>/   controller → service → Prisma
├─ packages/contracts/ contrato OpenAPI (lo que el frontend puede llamar)
├─ infra/              docker-compose: PostgreSQL, almacenamiento S3, correo de pruebas
├─ docs/               decisiones (ADR), backlog, informes y guías
└─ scripts/            automatización de entorno, reparto y auditoría de documentos
```

**Módulos de la API (14):** `auth`, `users`, `certificates`, `templates`, `signers`, `media`, `reports`, `qr`, `backup`, `audit`, `storage`, `health`, `common`, `prisma`.

**Capas:** el controlador solo traduce HTTP; la lógica y las reglas de negocio viven en el servicio; el acceso a datos pasa siempre por Prisma. La sesión se valida en un **guard global**: toda ruta exige sesión salvo las marcadas como públicas (`/health`, `/ready`, `/auth/login`, verificación pública de certificado).

**Decisiones de arquitectura documentadas** (carpeta `docs/adr/`):
- `0001-stack.md` — por qué NestJS + Prisma + PostgreSQL.
- `0002-monorepo.md` — por qué API y contrato en un solo repositorio.
- `0003-datos-sin-firebase.md` — por qué no se migran datos desde Firebase.

---

## 2 · Base de datos

**Motor:** PostgreSQL 16. **Acceso:** Prisma 6.19 (esquema tipado + migraciones versionadas).
**Tamaño actual:** **20 modelos = 20 tablas** en el esquema.

### Tablas por dominio

| Dominio | Tablas |
|---|---|
| Acceso y seguridad | `users`, `roles`, `user_roles`, `audit_logs`, `system_settings` |
| Estructura académica | `campuses`, `academic_areas`, `academic_programs` |
| Participantes y certificados | `participants`, `certificates`, `certificate_events`, `certificate_types` |
| Plantillas y firmas | `certificate_templates`, `template_signers`, `signers`, `signature_requests`, `digital_signatures` |
| Documentos y salida | `generated_pdfs`, `email_logs`, `media` |

### Relaciones principales

```mermaid
erDiagram
  CAMPUSES ||--o{ ACADEMIC_AREAS : tiene
  ACADEMIC_AREAS ||--o{ ACADEMIC_PROGRAMS : agrupa
  ACADEMIC_PROGRAMS ||--o{ PARTICIPANTS : inscribe
  PARTICIPANTS ||--o{ CERTIFICATES : recibe
  ACADEMIC_PROGRAMS ||--o{ CERTIFICATES : certifica
  CERTIFICATE_TYPES ||--o{ CERTIFICATES : clasifica
  CERTIFICATE_TEMPLATES ||--o{ CERTIFICATES : usa
  CERTIFICATES ||--o{ CERTIFICATE_EVENTS : historial
  CERTIFICATES ||--o{ SIGNATURE_REQUESTS : solicita
  SIGNERS ||--o{ SIGNATURE_REQUESTS : firma
  SIGNATURE_REQUESTS ||--o{ DIGITAL_SIGNATURES : produce
  CERTIFICATES ||--o{ GENERATED_PDFS : genera
  USERS ||--o{ USER_ROLES : tiene
  ROLES ||--o{ USER_ROLES : asigna
  CERTIFICATE_TEMPLATES ||--o{ TEMPLATE_SIGNERS : define
  SIGNERS ||--o{ TEMPLATE_SIGNERS : participa
```

### Migraciones aplicadas (4)

| Migración | Qué establece |
|---|---|
| `20261126015151_init` | Esquema inicial completo |
| `20261126020000_integridad_certificado` | Reglas de integridad del certificado |
| `20261126030000_integridad_certificado_v2` | Corrección del índice único por programa |
| `20261202020000_media_y_campos_nuevos` | Archivos, plantillas y campos nuevos |

### Reglas que viven en SQL, no solo en el código

Estas reglas las aplica la base aunque la aplicación tenga un error:
- Un solo certificado vigente (`ISSUED`/`AVAILABLE`) por participante y programa.
- Un certificado revocado exige motivo de revocación.
- La fecha de vencimiento debe ser posterior a la de emisión.
- Emitido exige fecha de emisión.
- El token de verificación tiene un mínimo de 32 caracteres.
- Índice por `lower(folio)` para búsqueda sin distinguir mayúsculas.

**Detalle técnico que vale documentar:** el índice único parcial usa `COALESCE(program_id, …)` porque en PostgreSQL dos valores `NULL` no colisionan y el índice no bloqueaba duplicados.

---

## 3 · Tecnologías y herramientas

| Pieza | Versión fijada | Para qué |
|---|---|---|
| Node.js | >=22 (`engines` del repositorio) | Entorno de ejecución |
| NestJS | 11.2 | Framework de la API (módulos, inyección de dependencias) |
| Prisma | 6.19 | ORM, migraciones y cliente tipado |
| TypeScript | 5.9.3 | Lenguaje |
| PostgreSQL | 16 | Base de datos relacional |
| pnpm + Turborepo | workspaces | Monorepo y tareas |
| Jest + Supertest | — | Pruebas unitarias y de integración HTTP |
| Docker (en WSL2) | compose | PostgreSQL, S3 y correo de pruebas |
| SeaweedFS | compatible S3 | Almacenamiento de archivos (local) |
| Mailpit | — | Correo de pruebas |
| Resend | API | Envío de correo real |
| `@node-rs/argon2` | — | Hash de contraseñas |
| OpenAPI | `packages/contracts/openapi.yaml` | Contrato de la API (documento versionado, sin interfaz generada) |

Las versiones están fijadas a propósito: Nest 12, Prisma 7 y TypeScript 7 rompen la suite de pruebas con la configuración actual.

---

## 4 · Documentación de la API y endpoints

**Controladores implementados (10):** `auth`, `users`, `roles`, `certificates`, `templates`, `signers`, `media`, `reports`, `qr`, `health`.

**Contrato publicado:** `packages/contracts/openapi.yaml` — **26 rutas**:

| Grupo | Rutas |
|---|---|
| Salud | `GET /health`, `GET /ready` |
| Sesión | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password` |
| Usuarios | `GET/POST /users`, `GET/PATCH/DELETE /users/{id}`, `PATCH /users/{id}/status` |
| Roles | `GET /roles` |
| Plantillas | `GET/POST /templates`, `GET/PATCH /templates/{id}`, `PATCH /templates/{id}/status`, `POST /templates/{id}/duplicate`, `GET /templates/{id}/preview` |
| Firmantes | `GET/POST /signers`, `GET/PATCH /signers/{id}`, `PATCH /signers/{id}/status` |
| Archivos | `POST /media`, `GET/DELETE /media/{id}` |
| Reportes | `GET /reports/summary`, `GET /reports/programs` |
| Certificados | `GET/POST /certificates`, `PATCH /certificates/{id}/status` |
| Verificación pública | `GET /public/verify/{token}` |

**Convenciones que el frontend necesita conocer:**
- Sesión por cookie; el guard exige sesión salvo en las rutas públicas.
- Los cambios de estado del certificado se piden con `targetState`, no con `status`.
- Los errores de negocio devuelven código explícito, por ejemplo `409 INVALID_STATE_TRANSITION` al saltarse un paso del flujo.

**Flujo del certificado:** `DRAFT → PENDING_REVIEW → VERIFIED → PENDING_SIGNATURE → SIGNED → ISSUED → AVAILABLE`, con registro de cada paso en `certificate_events`.

---

## 5 · Pruebas realizadas y resultados

### Pruebas unitarias — ejecutadas hoy

```
Test Suites: 2 skipped, 15 passed, 15 of 17 total
Tests:       2 skipped, 121 passed, 123 total
Time:        41.746 s
```

**Lectura:** 121 pruebas en verde, 2 omitidas a propósito (necesitan binarios del host). Cubren autenticación, máquina de estados del certificado, plantillas, firmantes, reportes y respaldo.

### Pruebas de integración HTTP (e2e) — estado real

```
Test Suites: 3 failed, 1 passed, 4 total
Tests:       2 passed, 30 failed, 32 total
```

**Causa, no excusa:** los 30 fallos son **401 Unauthorized**. Las pruebas se escribieron antes de que el guard de sesión fuera global, así que llaman a los endpoints sin iniciar sesión. El código responde correctamente; son las pruebas las que hay que adaptar. Está registrado como pendiente (ver sección 6) y es lo primero que se corrige después de la entrega de documentación.

### Verificaciones manuales con evidencia en el repositorio

| Verificación | Dónde está la evidencia |
|---|---|
| Salud y disponibilidad de la API | `GET /api/v1/health` y `/ready` (200 con base, 503 sin ella) |
| Flujo completo del certificado (6 estados + eventos) | `docs/auditoria-integracion.md` |
| Respaldo y restauración reales | `docs/bkp-02-simulacro-restauracion.md` |
| Contrato contra lo que el frontend consume | `docs/fe-01-inventario.md` |
| Reglas de integridad aplicadas por la base | `apps/api/prisma/migrations/*integridad_certificado*` |

**Pendiente de capturas:** las imágenes de un certificado emitido, del panel de reportes y de la verificación pública por QR las tomo al levantar la API y las adjunto a este informe en la siguiente entrega.

---

## 6 · Funcionalidades desarrolladas y pendientes

**Backlog vigente:** 65 tickets · 633 horas planificadas · **35 terminados**, **3 en curso**, **27 pendientes**.

### Desarrollado y funcionando

- Autenticación con sesión, roles y permisos; contraseñas con hash Argon2.
- Gestión de usuarios y roles.
- Estructura académica (campus, áreas, programas) y participantes.
- Certificados con máquina de estados, historial de eventos y reglas de integridad en la base.
- Plantillas de certificado con vista previa, duplicado y cambio de estado.
- Firmantes, solicitudes de firma y firmas digitales.
- Archivos en almacenamiento S3 con metadatos.
- Reportes de resumen y por programa.
- Verificación pública por token y generación de QR.
- Respaldo y restauración de la base.
- Auditoría de acciones y configuración del sistema.

### Pendiente (27 tickets), por área

| Área | Tickets | Qué falta |
|---|---|---|
| Certificados y flujo | CER-03, CER-04 | Cierre del flujo de revisión y publicación |
| Autenticación | AUTH-02, AUTH-03, AUTH-05, AUTH-06 | Recuperación de clave, ingreso por cédula, permisos finos |
| Documentos y PDF | PDF-01, PDF-02, DOC-02, DOC-03, DOC-04 | PDF con firmas, plantilla final y manuales |
| Correo | EML-01 | Envío real y registro de entregas |
| Importación y datos | IMP-01 | Carga masiva de participantes |
| Seguridad | SEC-01, SEC-02, FIX-01, FIX-02 | Endurecimiento y correcciones de auditoría |
| Integración y despliegue | INT-01, DEP-01, DEP-02, SMK-01 | Integración con frontend, despliegue y pruebas de humo |
| Frontend enlazado | FE-03, FE-04, FE-06, FE-07, FE-08 | Pantallas que consumen la API nueva |
| Soporte | SOP-01 | Guía de operación |

**Además, dos pendientes técnicos que no son tickets de producto:**
1. Adaptar las 4 suites e2e al guard de sesión (los 401 de la sección 5).
2. Capturas de pantalla para el informe (sección 5).

---

## 7 · Dificultades encontradas y soluciones

| Dificultad | Cómo se resolvió |
|---|---|
| El sistema original depende de Firebase y no hay acceso a los datos | Decisión documentada en `docs/adr/0003-datos-sin-firebase.md`: la base arranca vacía y se llena con datos de prueba; lo emitido era de prueba, no se migra nada |
| La base se caía sola a mitad de las migraciones | Script `scripts/entorno-vivo.ps1`: mantiene el entorno despierto y comprueba cada 60 segundos que PostgreSQL responde |
| El almacenamiento de objetos elegido dejó de estar disponible | Se cambió a un servidor compatible con S3 dentro del mismo entorno |
| Versiones nuevas de las herramientas rompían las pruebas | Versiones fijadas y documentadas (Nest 11.2, Prisma 6.19, TypeScript 5.9.3) |
| La librería de hash no compilaba en Windows | Se cambió por una implementación precompilada (`@node-rs/argon2`) |
| El índice único no bloqueaba certificados duplicados | Se corrigió con `COALESCE` dentro del índice, porque dos `NULL` no colisionan en PostgreSQL |
| El guard de sesión global dejó obsoletas las pruebas e2e | Detectado y cuantificado (30 fallos, todos 401); la adaptación está planificada |
| Las cifras del equipo no coincidían entre documentos | Se fijó una sola fuente de verdad (`docs/backlog-sigce.csv`) y la regla de contar en el código antes de escribir cualquier cantidad |

---

## 8 · Distribución de responsabilidades del equipo

| Integrante | Área | Tickets | Horas | Terminados | Aporte principal |
|---|---|---:|---:|---:|---|
| Garving Vásquez (líder) | Backend y base de datos | 24 | 217 | 18 | Esquema, migraciones, arquitectura, certificados, integración y supervisión |
| Samuel Ramírez | Certificados, estados, auditoría | 13 | 142 | 5 | Flujo del certificado, reglas de negocio, auditoría |
| Oliver Ramos | Frontend enlazado a la API | 13 | 132 | 5 | Pantallas que consumen la API nueva e integración |
| Jordy Vásquez | Documentos, PDF, QR, correo | 12 | 128 | 6 | Generación de documentos, QR y correo |
| Yaniel Mercedes | Datos, migraciones, accesos, respaldos | 3 | 14 | 1 | Respaldo y restauración, accesos |

**Trabajo registrado en el repositorio (commits):** Garving 61 · Oliver 9 · Samuel 3 · Yaniel 1 · Jordy 1.

*Nota de reparto:* el líder carga más horas porque asume arquitectura, migraciones y las correcciones de integración que aparecen al unir el trabajo de todos. La idea para el próximo tramo es repartir esos tickets de integración.

---

## 9 · Dónde está cada evidencia (para quien redacte)

| Tema | Archivo |
|---|---|
| Decisiones de tecnología | `docs/adr/0001-stack.md`, `0002-monorepo.md`, `0003-datos-sin-firebase.md` |
| Esquema de la base | `apps/api/prisma/schema.prisma` |
| Migraciones | `apps/api/prisma/migrations/` |
| Contrato de la API | `packages/contracts/openapi.yaml` |
| Backlog y reparto | `docs/backlog-sigce.csv`, `docs/organizacion.csv` |
| Auditoría de integración | `docs/auditoria-integracion.md` |
| Respaldo y restauración | `docs/bkp-02-simulacro-restauracion.md` |
| Inventario frontend ↔ API | `docs/fe-01-inventario.md` |
| Informe interno del equipo | `docs/informe-equipo.md` |
| Guía de trabajo del equipo | `docs/GUIA-EQUIPO.md` |

---

**Resumen en tres líneas para el informe final:** el backend reemplaza la capa de servicios de Firebase con una API propia en NestJS sobre PostgreSQL, con 20 tablas, 26 endpoints y reglas de integridad aplicadas por la base; hay 35 de 65 tickets terminados y la suite unitaria está en verde (121 pruebas); lo pendiente está identificado y cuantificado, sin bloqueos de arquitectura.
