# Anexo · Calendario por persona

Generado desde `backlog-sigce.csv`. Cada fila es un ticket con su ventana real de trabajo.
**Revisor** es quien firma la aceptación; **Depende de** marca el bloqueo.

## Garving · 14 tickets · 92 h

| ID | Ticket | Desde | Hasta | Horas | Revisor | Depende de |
|---|---|---|---|---|---|---|
| API-01 | openapi.yaml v0.1 (endpoints S1-S4) | 2026-11-24 | 2026-11-24 | 4 | Samuel | DB-01 |
| ARQ-01 | ADR de stack y arquitectura | 2026-11-24 | 2026-11-24 | 3 | Equipo | - |
| DAT-01 | Decision de datos: export Firebase o plantillas del CAP | 2026-11-24 | 2026-11-24 | 2 | Lider | - |
| DB-01 | Esquema Prisma v1 con 14 modelos | 2026-11-24 | 2026-11-24 | 14 | Yaniel | ARQ-01 |
| DOC-01 | Unificar organigrama deck/informe | 2026-11-24 | 2026-11-25 | 1 | Lider | - |
| SUP-01 | Supervision y revision de PRs del equipo | 2026-11-30 | 2026-11-30 | 15 | Lider | - |
| DB-06 | Tabla Media y campos nuevos del esquema | 2026-12-07 | 2026-12-11 | 8 | Garving | DB-01 |
| QA-01 | CI en GitHub Actions + primeras pruebas | 2026-12-07 | 2026-12-07 | 6 | Samuel | NEST-01 |
| SEC-01 | Revision OWASP de la API | 2026-12-21 | 2026-12-21 | 10 | Equipo | CER-03 |
| SEC-02 | Revision de datos personales (Ley 172-13) | 2026-12-21 | 2026-12-21 | 3 | Lider | SEC-01 |
| INT-01 | Integracion final frontend y API en staging | 2026-12-28 | 2026-12-28 | 12 | Oliver | IMP-01 |
| DEP-01 | Despliegue a produccion (4-5 ene) | 2027-01-04 | 2027-01-04 | 8 | Lider | INT-01 |
| DEP-02 | Plan de reversa ensayado | 2027-01-04 | 2027-01-04 | 3 | Lider | DEP-01 |
| DOC-04 | Acta de entrega y presentacion final | 2027-01-04 | 2027-01-04 | 3 | Lider | DEP-01 |

## Samuel · 13 tickets · 156 h

| ID | Ticket | Desde | Hasta | Horas | Revisor | Depende de |
|---|---|---|---|---|---|---|
| LEC-01 | Lectura de dominio, estados y auth actuales | 2026-11-24 | 2026-11-24 | 4 | - | - |
| CER-01 | CRUD de solicitudes y certificados | 2026-11-30 | 2026-11-30 | 24 | Garving | DB-03 |
| AUTH-04 | Rate limiting y bloqueo por intentos | 2026-12-07 | 2026-12-08 | 3 | Yaniel | AUTH-01 |
| CER-02 | Maquina de estados validada por rol | 2026-12-07 | 2026-12-07 | 17 | Garving | CER-01 |
| CER-03 | Auditoria transaccional de cambios de estado | 2026-12-07 | 2026-12-07 | 10 | Yaniel | CER-02 |
| AUTH-05 | Cambio de contraseña del usuario en sesión | 2026-12-14 | 2026-12-18 | 6 | Garving | AUTH-01 |
| CER-04 | Contrato unico manual/masivo (hallazgo P0) | 2026-12-14 | 2026-12-14 | 8 | Garving | CER-02 |
| IMP-01 | Importacion masiva contra la API nueva | 2026-12-14 | 2026-12-14 | 16 | Garving | CER-04 |
| FIX-01 | Correccion de hallazgos criticos y altos | 2026-12-21 | 2026-12-21 | 18 | Garving | SEC-01 |
| MED-01 | Medios: subir, listar y borrar en S3 | 2026-12-28 | 2026-12-31 | 14 | Garving | STO-01 |
| SMK-01 | Smoke test end-to-end de los 5 flujos | 2026-12-28 | 2026-12-28 | 10 | Garving | INT-01 |
| USR-01 | Usuarios y roles: CRUD y catálogo | 2027-01-04 | 2027-01-07 | 18 | Garving | AUTH-01 |
| SOP-01 | Soporte a integracion y correcciones finales | 2027-01-08 | 2027-01-15 | 8 | Garving | INT-01 |

## Yaniel · 14 tickets · 131 h

| ID | Ticket | Desde | Hasta | Horas | Revisor | Depende de |
|---|---|---|---|---|---|---|
| DB-02 | Mapeo campo por campo coleccion a tabla | 2026-11-24 | 2026-11-24 | 12 | Garving | DB-01 |
| LEC-02 | Lectura de auth, sesion y RBAC actuales | 2026-11-24 | 2026-11-24 | 4 | - | - |
| DB-03 | Migraciones de catalogos institucionales | 2026-11-30 | 2026-11-30 | 16 | Garving | DB-01 |
| DB-04 | Indices y restricciones (folio, verificacion, estados) | 2026-11-30 | 2026-11-30 | 4 | Garving | DB-03 |
| AUTH-01 | Login, refresh y logout (Argon2id, cookie httpOnly) | 2026-12-07 | 2026-12-07 | 18 | Garving | NEST-01 |
| AUTH-02 | Migracion de internal_users y userRoles | 2026-12-07 | 2026-12-07 | 6 | Samuel | DB-03 |
| AUD-01 | Auditoria de accesos y cambios de permisos | 2026-12-14 | 2026-12-14 | 10 | Garving | AUTH-03 |
| DAT-02 | Transformadores students/certificates (parte 1) | 2026-12-14 | 2026-12-14 | 15 | Garving | DB-02 |
| BKP-01 | Respaldos automaticos y runbook | 2026-12-21 | 2026-12-21 | 6 | Jordy | DB-03 |
| DAT-02b | Transformadores students/certificates (parte 2) | 2026-12-21 | 2026-12-21 | 8 | Garving | DAT-02 |
| BKP-02 | Prueba de restauracion verificada | 2026-12-28 | 2026-12-28 | 4 | Garving | BKP-01 |
| SGN-01 | Firmantes: CRUD y estado | 2026-12-28 | 2026-12-31 | 14 | Garving | API-01 |
| DAT-03 | Carga definitiva y acta de conciliacion | 2027-01-04 | 2027-01-04 | 10 | Garving | DAT-02 |
| DOC-02 | Manual tecnico: endpoints y modelo | 2027-01-08 | 2027-01-15 | 4 | Garving | API-01 |

## Jordy · 12 tickets · 128 h

| ID | Ticket | Desde | Hasta | Horas | Revisor | Depende de |
|---|---|---|---|---|---|---|
| LEC-03 | Lectura de PDF, QR, correo y storage actuales | 2026-11-24 | 2026-11-24 | 4 | - | - |
| STO-01 | Almacenamiento S3 (SeaweedFS) con URLs firmadas | 2026-11-30 | 2026-11-30 | 16 | Garving | INF-01 |
| AUTH-03 | Guards RBAC por endpoint (permissions.ts) | 2026-12-07 | 2026-12-07 | 10 | Garving | AUTH-01 |
| QR-01 | Verificacion publica con token opaco | 2026-12-07 | 2026-12-07 | 12 | Garving | STO-01 |
| PDF-01 | PDF en servidor + hash SHA-256 | 2026-12-14 | 2026-12-14 | 16 | Garving | QR-01 |
| TPL-01 | Plantillas: CRUD, estado y duplicado | 2026-12-21 | 2026-12-24 | 18 | Garving | API-01 |
| FIX-02 | Correccion de hallazgos de documentos | 2026-12-28 | 2026-12-28 | 6 | Garving | SEC-01 |
| TPL-02 | Vista previa de plantilla con datos de ejemplo | 2026-12-28 | 2026-12-31 | 10 | Garving | TPL-01 |
| RPT-01 | Reportes: resumen y por programa | 2027-01-04 | 2027-01-07 | 12 | Garving | CER-02 |
| DOC-03 | Manual de usuario y operacion actualizado | 2027-01-08 | 2027-01-15 | 8 | Garving | DOC-02 |
| EML-01 | Correo con cola y reintentos + email_log | 2027-01-08 | 2027-01-15 | 10 | Garving | NEST-01 |
| PDF-02 | Snapshot de plantilla y storage key | 2027-01-08 | 2027-01-15 | 6 | Garving | PDF-01 |

## Oliver · 8 tickets · 86 h

| ID | Ticket | Desde | Hasta | Horas | Revisor | Depende de |
|---|---|---|---|---|---|---|
| FE-01 | Inventario de llamadas a la API y contrato de tipos | 2026-11-30 | 2026-11-30 | 12 | Garving | - |
| FE-02 | Cliente HTTP tipado sobre el contrato | 2026-12-07 | 2026-12-07 | 12 | Garving | - |
| FE-03 | Pruebas E2E del flujo del certificado con Playwright | 2026-12-14 | 2026-12-14 | 12 | Samuel | - |
| FE-04 | Ajustes de integracion y accesibilidad por endpoint nuevo | 2026-12-21 | 2026-12-21 | 10 | Garving | - |
| FE-05 | Conectar usuarios y roles a la API | 2026-12-28 | 2026-12-31 | 10 | Garving | USR-01 |
| FE-08 | Conectar reportes y cambio de contraseña | 2027-01-04 | 2027-01-07 | 8 | Garving | RPT-01 |
| FE-06 | Conectar plantillas a la API | 2027-01-08 | 2027-01-15 | 12 | Garving | TPL-01 |
| FE-07 | Conectar firmantes y medios a la API | 2027-01-08 | 2027-01-15 | 10 | Garving | MED-01 |

## Totales

| Persona | Horas | Tickets |
|---|---|---|
| Garving | 92 | 14 |
| Samuel | 156 | 13 |
| Yaniel | 131 | 14 |
| Jordy | 128 | 12 |
| Oliver | 86 | 8 |
| **Total** | **593** | **61** |