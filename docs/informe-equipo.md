# SIGCE · Informe interno del equipo de Backend y Base de Datos
### Reconstrucción sobre NestJS + Prisma + PostgreSQL

**Equipo:** Garving Vásquez Severino (líder) · Samuel Ramírez Suriel · Yaniel David Mercedes Martínez · Jordy Clemente Vásquez Castillo
**Colaborador:** Oliver Ramos (frontend enlazado a la API)
**Entrega:** 7 de enero de 2027 — 30 días hábiles

---

## 1. Contexto en diez líneas

SIGCE ya funciona: recibe solicitudes, las revisa, genera el PDF y lo entrega. Pero todo cuelga de una cuenta de Firebase a la que quizá ya no tengamos acceso, y no existe una API propia con permisos ni auditoría. La decisión es reconstruir la capa de servicios en infraestructura nuestra: NestJS, Prisma y PostgreSQL, con archivos en S3, correo con Resend y PDF generado en el servidor.

No partimos de cero y no reescribimos el sistema. El repositorio original tiene 48.435 líneas entre interfaz, dominio, casos de uso y servicios (medido sobre `app/`, `components/`, `lib/`, `hooks/` y `types/`; no incluye dependencias ni archivos generados). Nuestro trabajo es sustituir la infraestructura y cerrar las inconsistencias que el propio equipo documentó.

---

## 2. Lo que ya tenemos

| Activo | Tamaño | Decisión |
|---|---|---|
| `lib/domain` — entidades + interfaces de repositorio | 11 archivos / 301 líneas | **No se toca.** Es el contrato |
| `lib/application` + `lib/usecases` — casos de uso | 45 archivos / 2 095 líneas | Se portan a servicios de Nest |
| `lib/infrastructure/repositories` — 15 repos Firebase | 3 866 líneas | **Único bloque que se reescribe** con Prisma |
| `lib/services` — PDF, QR, generación | 3 archivos / 1 187 líneas | Se convierten en providers; QR se conserva |
| `lib/server` — notificaciones, correo, portal, auditoría | 13 archivos / 4 386 líneas | Se convierten en servicios inyectables |
| `lib/auth` — sesión, permisos, claims | 8 archivos / 677 líneas | Se reemplaza por JWT + guards |
| `app/api` — 50 rutas | 80 handlers | Se agrupan en controllers |
| `app/` + `components/` — interfaz | 46 páginas / 31 componentes | **No se rediseña nada** |
| `docs/` — análisis, planes, manuales | 78 documentos | Base de la memoria y de la defensa |
| `docs/tramo_1_modelo_canonico...` | — | **El esquema sale de ahí** |

Solo **6 archivos** fuera de `/api` importan Firebase: el desacople del frontend ya está hecho.

---

## 3. Arquitectura objetivo

```
Frontend Next.js 15 ──► API NestJS 11 ──► Prisma ──► PostgreSQL 16
   (sin cambios)          guards + RBAC     18 modelos    transacciones
                              │                            auditoría
                              ├──► S3 (PDF, adjuntos, fuentes)
                              ├──► cola (PDF, correo, importaciones)
                              └──► Resend (correo con reintentos)
```

**18 modelos y 18 tablas** en la base, más `_prisma_migrations`. Tres migraciones aplicadas, incluida la de reglas de integridad.

**Reglas de la casa:**

1. Ninguna pantalla se rediseña. El alcance es infraestructura.
2. Contratos primero: la interfaz del repositorio y el OpenAPI antes del código.
3. Un solo camino para crear un certificado: manual y masivo usan el mismo validador.
4. Pruebas de integración desde la semana 2, no al final.
5. PRs de menos de 400 líneas con problema, causa y solución.
6. Secretos solo en variables de entorno.

---

## 4. Reparto

| Persona | Foco | Semanas |
|---|---|---|
| **Garving** | Arquitectura, esquema, contrato, seguridad, integración, despliegue y supervisión | 1–7 |
| **Samuel** | Certificados: casos de uso, estados, auditoría, importación y permisos | 2–6 |
| **Yaniel** | Datos: modelo físico, migraciones, autenticación, respaldos y conciliación | 1–7 |
| **Jordy** | Documentos: almacenamiento, PDF en servidor, QR, correo y verificación | 2–6 |
| **Oliver** | Frontend enlazado: tipos, cliente HTTP, pruebas E2E y accesibilidad | 2–5 |

Carga planificada del 68 % sobre 453 horas. El detalle con fechas está en `backlog-sigce.csv` y `anexo-calendario.md`.

### 4.1 Garving — lo que no se delega

1. Esquema Prisma base: 18 modelos, enums, índices y restricciones de unicidad.
2. Contrato de API (`openapi.yaml`): endpoints, errores estables, paginación, idempotencia.
3. Seguridad: JWT con refresh en cookie httpOnly, Argon2id, RBAC, límite de intentos, política de datos personales.
4. Integridad del certificado: folio, hash SHA-256, token opaco, inmutabilidad, revocación y reemisión.
5. CI y revisión: pipeline obligatorio y revisión de cada PR en menos de 24 horas.
6. Integración y despliegue: staging, producción y plan de reversa ensayado.

### 4.2 Samuel — certificados

Portar los casos de uso, implementar la máquina de estados con validación por rol, escribir la auditoría en la misma transacción, unificar el contrato manual/masivo (hallazgo P0 del equipo) y cubrir la importación masiva. Los permisos por endpoint (AUTH-03, AUTH-04) también quedan de su lado.

### 4.3 Yaniel — datos y acceso

Validar el modelo contra los datos reales, ejecutar las migraciones de catálogos, construir los índices y restricciones, migrar usuarios y roles, implementar login y sesión, y llevar la migración de datos históricos hasta el acta de conciliación. Respaldo y restauración incluidos.

### 4.4 Jordy — documentos

Almacenamiento S3 con URLs firmadas, verificación pública con token opaco, PDF en servidor con hash, snapshot de plantilla, correo con cola y reintentos, y corrección de hallazgos de su módulo.

### 4.5 Oliver — frontend enlazado

Inventario de llamadas del frontend, cliente HTTP tipado sobre el contrato, pruebas E2E del flujo con Playwright y ajustes de accesibilidad y estados de carga en las pantallas tocadas.

---

## 5. Backlog de la semana

| ID | Tarea | Responsable | Criterio |
|---|---|---|---|
| DB-01 | Esquema Prisma (18 modelos) | Garving | Migra en limpio |
| DB-02 | Mapeo campo a campo | Yaniel | Sin campos huérfanos |
| API-01 | Contrato OpenAPI v0.1 | Garving | Publicado para frontend |
| ARQ-01 | ADR de stack | Garving | Aprobado |
| DAT-01 | Decisión de datos históricos | Garving | Acta con fecha límite |
| LEC-01/02/03 | Lectura del sistema actual | Samuel / Yaniel / Jordy | Resumen de una página |

---

## 6. Definición de terminado

1. Prueba automatizada que falla sin el cambio y pasa con él.
2. Caso de error cubierto.
3. Contrato respetado; si cambia, `openapi.yaml` en el mismo PR.
4. Sin secretos ni datos personales reales.
5. Auditoría escrita si modifica datos sensibles.
6. Documentación actualizada si cambia un endpoint o el modelo.

---

## 7. Rituales

Daily de 15 minutos · revisión de PRs en menos de 24 horas · tablero con una columna por semana · demo los viernes con la API real.

---

## 8. Riesgos

| Riesgo | Dueño | Mitigación |
|---|---|---|
| Sin acceso a Firebase al 27 nov | Garving | Plan B: plantillas del CAP e importador idempotente |
| Semana 7 con tres días hábiles | Garving | Congelar el 18 dic y desplegar el 28–29 dic |
| PDF en el navegador hasta S4 | Jordy | Se documenta como limitación conocida |
| Herramientas de frontend sin instalar | Oliver | Instalarlas antes del 30 nov |

---

## 9. Primeras 48 horas

- **Todos:** leer este informe y el modelo canónico.
- **Yaniel:** listar colecciones y campos reales comparando con el esquema.
- **Samuel:** escribir los 8 estados, sus transiciones y el rol de cada una.
- **Jordy:** revisar los servicios de PDF y QR actuales y proponer el reemplazo.
- **Oliver:** inventariar las llamadas del frontend a la API.
- **Garving:** publicar el esquema y el contrato antes del viernes.
