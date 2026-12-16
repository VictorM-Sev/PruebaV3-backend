# Plan maestro · Backend y Base de Datos SIGCE
### Reparto, tiempos, revisión e integración

**Equipo:** Garving Vásquez Severino (líder) · Samuel Ramírez Suriel · Yaniel David Mercedes Martínez · Jordy Clemente Vásquez Castillo
**Colaborador:** Oliver Ramos (frontend enlazado a la API)
**Inicio:** martes 24 de noviembre de 2026 · **Entrega:** jueves 7 de enero de 2027 · **30 días hábiles**

Documentos del paquete: este plan · `backlog-sigce.csv` (61 tickets) · `anexo-calendario.md` (vista por persona) · `alcance-api-frontend.md` (ampliación del contrato) · `informe-equipo.md` (contexto técnico) · `pdf/` (las dos propuestas).

---

## 1. Organización del trabajo

Siete bloques semanales, de lunes a viernes. La semana 7 tiene tres días hábiles porque el 1 y el 6 de enero son feriados.

| Bloque | Fechas | Días | Qué queda cerrado |
|---|---|---:|---|
| S1 | 24–27 nov | 4 | Esquema de datos, contrato de API, decisión sobre los datos históricos |
| S2 | 30 nov–4 dic | 5 | Login y roles, catálogos migrados, almacenamiento de archivos |
| S3 | 7–11 dic | 5 | Una solicitud recorre los 8 estados con auditoría y verificación por QR |
| S4 | 14–18 dic | 5 | PDF en servidor con hash, datos históricos cargados, importación masiva |
| S5 | 21–24 dic | 4 | Cero hallazgos críticos, respaldos y restauración probada |
| S6 | 28–31 dic | 4 | Integración con el frontend en staging y humo de los 5 flujos |
| S7 | 4–7 ene | 3 | Carga definitiva, despliegue y acta de entrega |

**Congelamiento de funciones: 18 de diciembre.** Después de esa fecha solo se corrige, no se agrega.

---

## 2. Reparto por persona

Cargas calculadas sobre 6 horas efectivas por día y la dedicación real al backend de cada uno.

| Persona | Horas | Capacidad | Carga | Tickets | Foco |
|---|---:|---:|---:|---:|---|
| **Garving** | 84 h | 114 h | 73 % | 13 | Arquitectura, esquema, contrato de API, seguridad, integración, despliegue y supervisión |
| **Samuel** | 118 h | 180 h | 66 % | 10 | Certificados: casos de uso, estados, auditoría, importación y permisos |
| **Yaniel** | 117 h | 153 h | 76 % | 13 | Datos: modelo físico, migraciones, autenticación, respaldos y conciliación |
| **Jordy** | 88 h | 135 h | 65 % | 9 | Documentos: almacenamiento, PDF en servidor, QR, correo y verificación |
| **Oliver** | 46 h | 81 h | 57 % | 4 | Frontend enlazado a la API: tipos, cliente HTTP, pruebas E2E y accesibilidad |
| **Total** | **453 h** | **663 h** | **68 %** | **49** | 32 % de holgura para revisión, bloqueos e imprevistos |

### Carga por semana (horas asignadas / capacidad)

| Semana | Garving | Samuel | Yaniel | Jordy | Oliver | Total |
|---|---|---|---|---|---|---|
| S1 (24–27 nov) | 24/24 | 4/24 | 16/20 | 4/18 | 0/11 | 48 |
| S2 (30 nov–4 dic) | 15/16 | 24/30 | 20/26 | 16/22 | 12/14 | 87 |
| S3 (7–11 dic) | 6/16 | 30/30 | 24/26 | 22/22 | 12/14 | 94 |
| S4 (14–18 dic) | 0/16 | 24/30 | 25/26 | 16/22 | 12/14 | 77 |
| S5 (21–24 dic) | 13/13 | 18/24 | 14/20 | 16/18 | 10/11 | 71 |
| S6 (28–31 dic) | 12/13 | 18/24 | 8/20 | 14/18 | 0/11 | 52 |
| S7 (4–7 ene) | 14/14 | 0/18 | 10/15 | 0/14 | 0/8 | 24 |

**Tres semanas al límite, a propósito:** Garving en S1 (decisiones), Samuel en S3 (flujo completo) y Jordy en S3 (verificación). Si algo se mueve, se mueve fuera de esas tres.

El detalle ticket por ticket, con fechas de inicio y fin, está en `anexo-calendario.md`.

---

## 3. Lo que asume el líder

| Pieza | Entregable | Cuándo |
|---|---|---|
| Esquema Prisma | `schema.prisma` con **18 modelos**, enums, índices y restricciones | Listo (revisión abierta) |
| Contrato de API | `openapi.yaml` v0.1 | Listo (ampliar en S3) |
| Seguridad | Sesión única, RBAC, límite de intentos, política de datos personales | S5 |
| Integridad del certificado | Folio, hash, token opaco, inmutabilidad, revocación | S3–S4 |
| Integración y despliegue | Staging, producción y plan de reversa | S6–S7 |
| Supervisión | Revisión de cada PR en menos de 24 horas | continuo |

> El esquema tiene **18 modelos y 18 tablas** en la base. Cualquier cifra distinta en otro documento está desactualizada.

---

## 4. Ciclo de revisión, corrección e integración

### 4.1 Flujo de un ticket

```
1. Tomar el ticket   → se mueve a En curso y se anota la fecha real
2. Rama              → feat/<ID>-<slug> o fix/<ID>-<slug>
3. Código + prueba   → la prueba se escribe antes o junto, nunca después
4. PR                → plantilla obligatoria, máximo 400 líneas
5. Revisión          → revisor del backlog, respuesta en menos de 24 h
6. Corrección        → comentarios atendidos o justificados por escrito
7. Merge             → solo con CI verde y aprobación
8. Integración       → staging en el cierre del viernes
9. Aceptación        → el revisor marca el criterio de aceptación
```

Sin prueba no hay merge. Sin integración continua en verde tampoco.

### 4.2 Rúbricas por tipo de entregable

**A · Esquema o migración**
Corre en base limpia y sobre copia de la actual · es idempotente · preserva folio, fechas y campos legacy · tiene rollback documentado · reporta conteos antes y después.

**B · Endpoint**
Ruta y códigos según el contrato · DTO validado, sin `any` en la frontera · guard de rol con prueba del 403 · error con código estable · auditoría si escribe datos sensibles · prueba de integración con camino feliz y un caso de error · sin consultas N+1.

**C · Lógica de negocio (estados, folios, emisión)**
Transición inválida devuelve 409 · cambio de estado y auditoría en la misma transacción · idempotencia en emisión y envío · la regla vive en el servicio.

**D · Documento (PDF, QR)**
Dos generaciones del mismo certificado dan el mismo hash · fuentes embebidas · QR legible a 300 dpi · datos del PDF salen de la base, no del request · snapshot de plantilla guardado.

**E · Seguridad**
Sin secretos ni datos personales en el repositorio ni en los logs · límite de intentos probado con script · token no enumerable · permisos verificados por endpoint.

**F · Migración de datos históricos**
Corre primero en staging con copia real · informe de conciliación con conteos, huérfanos y duplicados · cada rechazo explicado y con dueño · ninguna reemisión sin registrar.

**G · Frontend enlazado**
Toda llamada tipada contra el contrato · estados de cargando, vacío y error en cada pantalla tocada · sin `fetch` sueltos · accesible con teclado y contraste suficiente.

### 4.3 Severidades

| Severidad | Definición | Plazo |
|---|---|---|
| **Crítico** | Pérdida de datos, certificado inválido o duplicado, acceso no autorizado, flujo principal caído | 24 h |
| **Alto** | Función principal incorrecta sin pérdida de datos | 72 h |
| **Medio** | Caso borde incorrecto | Antes del viernes |
| **Bajo** | Detalle de forma o texto | Backlog |

Un certificado con datos inconsistentes es **crítico**, aunque nadie lo haya notado.

### 4.4 Integración del viernes (10 puntos)

1. `develop` compila y el pipeline está verde.
2. Las migraciones corren en limpio desde cero.
3. La suite pasa completa.
4. No hay cambios de contrato sin aprobación.
5. Demo del flujo tocado con datos reales de staging.
6. Respaldos hechos y verificables.
7. PRs con más de 48 h: revisados o cerrados con motivo.
8. Deuda nueva anotada.
9. Tickets cerrados con su criterio marcado.
10. Acta de la semana: qué se cerró, qué se movió y por qué.

### 4.5 Si algo no está bien

| Situación | Acción |
|---|---|
| Detalle del ticket | Se corrige en el mismo PR; el revisor mira solo lo corregido |
| Enfoque incorrecto | Se detiene, se explica el porqué y se rehace; el ticket no se cierra |
| Afecta a otros módulos o al contrato | Decide el líder, ticket nuevo y registro del impacto |

### 4.6 Matriz de revisión

| Autor | Revisor |
|---|---|
| Samuel | Garving / Yaniel |
| Yaniel | Garving / Samuel |
| Jordy | Garving |
| Oliver | Garving / Samuel |
| Garving | Yaniel (datos), Samuel (API), Jordy (documentos), Oliver (integración) |

---

## 5. Criterios de aceptación por semana

Cada bloque se cierra con una demostración, no con una lista de tareas hechas.

| Semana | Qué se demuestra |
|---|---|
| S1 | El esquema migra en limpio; el contrato está publicado y frontend puede consumirlo |
| S2 | Un usuario entra con su rol y ve solo lo que le corresponde |
| S3 | Una solicitud recorre los 8 estados con su registro de auditoría y su QR |
| S4 | El certificado se genera en servidor, se verifica por QR y llega por correo |
| S5 | Restauración de un respaldo en entorno limpio y cero hallazgos críticos |
| S6 | Los 5 flujos funcionan en staging con el frontend real |
| S7 | Sistema en producción y acta firmada |

---

## 6. Glosario

- **CAP:** unidad académica que emite los certificados. Cuando se dice "plantillas del CAP" son los archivos de participantes y certificados históricos que esa unidad entrega en Excel o CSV.
- **Folio:** identificador público y único del certificado (`CAP-2026-000123`). No se reutiliza nunca.
- **Token opaco:** cadena aleatoria que va en el QR. No es el folio ni el identificador interno, para que no se puedan enumerar certificados.
- **Snapshot:** copia congelada de un dato en el momento de la emisión (nombre del programa, diseño de la plantilla). Asegura que el certificado no cambie si luego se edita el catálogo.
- **Reemisión:** emitir un certificado nuevo sobre uno anterior. Se registra con `supersedes_id`; el original no se borra.

---

## 7. Plan B de datos históricos

Si el 27 de noviembre no hay acceso a Firebase:

1. Se solicita al CAP un archivo con participantes y certificados emitidos (columnas mínimas: nombre, cédula, programa, recinto, fecha, folio si existe).
2. Se carga en staging con el importador, que rechaza filas incompletas y genera un reporte por fila.
3. Se concilia el total contra la cifra que el CAP declare; el acta la firma la unidad, no el equipo.
4. Los certificados históricos sin folio reciben uno nuevo y quedan marcados como `legacy`, sin alterar su fecha original.
5. Si el archivo no llega antes del 12 de diciembre, se entrega con base vacía y el importador probado, y se declara en el acta.

---

## 8. Protocolo de atraso

Un ticket se declara atrasado el mismo día, no el viernes.

1. Se avisa con causa concreta y nueva fecha.
2. Se revisan las dependencias del backlog.
3. Se recorta alcance, nunca la fecha de entrega ni la calidad de emisión, auditoría o respaldo.
4. Orden de recorte: reportes avanzados → editor visual de plantillas → notificaciones en tiempo real → 2FA → importación asistida por interfaz.

---

## 9. Qué se presenta al líder en dos minutos

1. El sistema no se reescribe: se le cambia la infraestructura, conservando dominio, reglas y interfaz.
2. 49 tickets repartidos en 7 bloques, con fechas por persona y 68 % de carga que deja margen real.
3. Esquema de 18 modelos, 3 migraciones aplicadas y reglas de integridad probadas en base real.
4. Cada ticket tiene revisor, criterio de aceptación y prueba obligatoria.
5. Lo crítico lo asume el líder; el resto está repartido y con fechas.

---

## 8. Ampliación de alcance (2 de diciembre)

El inventario del frontend (PR #61, `docs/fe-01-inventario.md`) encontró 30 llamadas a la API; el contrato sólo cubría 4. El contrato subió a la **v0.2.0**: 25 rutas y 34 operaciones, con los módulos de usuarios y roles, plantillas, firmantes, medios y reportes.

Detalle completo en `docs/alcance-api-frontend.md`.

### Entra antes del 7 de enero (118 h)

| Ticket | Qué es | Quién | Semana | Horas |
|---|---|---|---:|---:|
| DB-06 | Tabla de archivos y campos nuevos | Garving | S3 | 8 |
| AUTH-05 | Cambio de contraseña | Samuel | S4 | 6 |
| TPL-01 | Plantillas: alta, edición, archivo y duplicado | Jordy | S5 | 18 |
| MED-01 | Archivos en S3 con borrado protegido | Samuel | S6 | 14 |
| SGN-01 | Firmantes: alta, edición y estado | Yaniel | S6 | 14 |
| TPL-02 | Vista previa de plantilla | Jordy | S6 | 10 |
| USR-01 | Usuarios y roles | Samuel | S7 | 18 |
| RPT-01 | Reportes: resumen y por programa | Jordy | S7 | 12 |
| FE-05 | Conectar usuarios y roles | Oliver | S6 | 10 |
| FE-08 | Conectar reportes y cambio de contraseña | Oliver | S7 | 8 |

### Fase 2, del 8 al 16 de enero (58 h)

No cabe antes de la entrega. Hito propio: `S8 · 8-16 ene`.

| Ticket | Qué es | Quién | Horas |
|---|---|---|---:|
| EML-01 | Correos del certificado | Jordy | 10 |
| DOC-03 | Documentación de operación | Jordy | 8 |
| PDF-02 | Ajustes del PDF | Jordy | 6 |
| SOP-01 | Soporte a compañeros | Samuel | 8 |
| DOC-02 | Manual de datos | Yaniel | 4 |
| FE-06 | Conectar plantillas | Oliver | 12 |
| FE-07 | Conectar firmantes y archivos | Oliver | 10 |

Ninguno de estos siete rompe el flujo del certificado: crear, aprobar, firmar, emitir y verificar funciona sin ellos.

### Carga resultante

| Persona | Horas | Capacidad | % |
|---|---:|---:|---:|
| Garving | 92 | 114 | 81 % |
| Samuel | 156 | 180 | 87 % |
| Yaniel | 131 | 153 | 86 % |
| Jordy | 128 | 135 | 95 % |
| Oliver | 74 | 81 | 91 % |
| **Total** | **581** | **663** | **88 %** |

El alcance creció un 31 % sin mover la fecha de entrega. La regla se mantiene: lo que no llegue lo toma el líder la semana siguiente.
