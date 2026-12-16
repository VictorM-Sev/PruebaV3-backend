# Reporte de avance · SIGCE Backend

**Fecha:** sábado 28 de noviembre de 2026
**Corte:** 38 tickets abiertos · 12 cerrados · entrega el 7 de enero

---

## 1 · Resumen en cinco líneas

1. La base está terminada: 18 tablas, migraciones probadas, API arrancando, contrato escrito.
2. Los 4 entregables de la semana 1 del líder están cerrados con su documento.
3. Las 3 lecturas del código (dominio, auth, PDF) están entregadas.
4. **Queda 1 ticket vencido:** `DB-02`, de Yaniel (12 h).
5. Seis tickets vencen el lunes 30: son el arranque real del equipo.

---

## 2 · Lo que se cerró hoy

| Ticket | Qué se entregó | Dónde está |
|---|---|---|
| `ARQ-01` | Los 3 ADR: stack, monorepo y datos | `docs/adr/` |
| `DB-01` | Esquema con 18 modelos y 3 migraciones probadas | `apps/api/prisma/` |
| `API-01` | Contrato de la API con 8 endpoints | `packages/contracts/openapi.yaml` |
| `DOC-01` | Organigrama unificado al equipo real | `docs/mensaje-grupo.md` |
| `LEC-01` | Dominio: 8 estados, 8 transiciones, 13 reglas de permisos | `docs/lecturas/01-dominio-estados.md` |
| `LEC-02` | Auth: las dos sesiones que conviven hoy y cómo queda una sola | `docs/lecturas/02-auth-sesion.md` |
| `LEC-03` | PDF: por qué el actual no sirve y qué se construye | `docs/lecturas/03-pdf-qr-correo.md` |

Además se cargaron los datos de prueba: 20 participantes y 15 certificados en 8 estados
(`apps/api/prisma/seed.js`).

---

## 3 · Por persona

### Garving · liderazgo y backend

- **Cerrado:** `ARQ-01`, `DB-01`, `API-01`, `DOC-01`, `DAT-01`, `DAT-04`.
- **Vence el lunes 30:** `SUP-01` (revisión de PRs del equipo).
- **Situación:** al día. La carga de la semana 1 quedó completa.

### Samuel · certificados y estados

- **Cerrado:** `LEC-01` (lectura del dominio).
- **Vence el lunes 30:** `CER-01` — crear y listar solicitudes de certificado.
- **Qué necesitas saber:** ya tienes 8 estados, 8 transiciones y sus roles documentados en
  `docs/lecturas/01-dominio-estados.md`. Empieza por ahí, no por el código del original.
- **Riesgo:** el original no tiene estado `revoked`; nosotros sí. Cualquier duda sobre eso se
  habla antes de implementar `CER-02`.

### Yaniel · datos y acceso

- **Cerrado:** `LEC-02` (lectura de auth y sesión).
- **VENCIDO (4 días):** `DB-02` — cerrar el modelo campo por campo. 12 h. **Bloquea `DAT-02`.**
- **Vence el lunes 30:** `DB-03` (migraciones de catálogos) y `DB-04` (índices y restricciones).
- **Qué necesitas saber:** ya no hay que mapear Firebase. Ahora es revisar los 18 modelos y
  decidir qué campo es obligatorio, catálogo o histórico. El documento de auth
  (`docs/lecturas/02-auth-sesion.md`) te da la mitad del trabajo hecho: roles, sesión y
  revocación ya están resueltos.
- **Riesgo:** es el único atraso abierto del proyecto y bloquea a otros. Si no lo empiezas el
  lunes, lo asumimos nosotros.

### Jordy · archivos, PDF y correo

- **Cerrado:** `LEC-03` (lectura de PDF, QR, correo y storage).
- **Vence el lunes 30:** `STO-01` — almacenamiento S3 con URLs firmadas.
- **Qué necesitas saber:** la lectura te dice exactamente qué hay que reemplazar y por qué.
  El resumen: hoy el PDF se genera en el navegador y eso no permite hash ni auditoría.
- **Ventaja:** el entorno ya tiene S3 levantado y probado (bucket `sigce`, puerto 8333).

### Oliver · frontend

- **Vence el lunes 30:** `FE-01` — inventario de llamadas del frontend a la API.
- **Qué necesitas saber:** la API responde en `http://localhost:4000/api/v1` y el contrato
  está en `packages/contracts/openapi.yaml`.
- **Riesgo:** si el inventario revela endpoints que no están en el contrato, se añaden al
  contrato antes de programarlos, no después.

### Juan Gabriel · QA y DevOps

- **Toca el lunes:** plan de pruebas del flujo completo.
- **Ventaja:** los datos de prueba ya están cargados, así que se puede probar sin esperar a
  que backend termine.

---

## 4 · Los 6 tickets que vencen el lunes

| Persona | Ticket | Qué es |
|---|---|---|
| Garving | `SUP-01` | Revisión de PRs del equipo |
| Samuel | `CER-01` | CRUD de solicitudes y certificados |
| Yaniel | `DB-03` | Migraciones de catálogos |
| Yaniel | `DB-04` | Índices y restricciones |
| Jordy | `STO-01` | Almacenamiento S3 con URLs firmadas |
| Oliver | `FE-01` | Inventario de llamadas a la API |

Ojo con Yaniel: tiene **tres** cosas para el lunes, una de ellas vencida desde el 24. Es el
punto de sobrecarga de la semana.

---

## 5 · Qué asumimos nosotros si no arranca

Regla acordada: si un ticket se retrasa más del 20 % o pasa dos días de su fecha, lo asume el
líder y queda registrado como corrección, no como trabajo del equipo.

Orden de prioridad si hay que intervenir:

1. `DB-02` (Yaniel) — es el único vencido y bloquea a otros.
2. `CER-01` (Samuel) — es la ruta crítica del producto.
3. `STO-01` (Jordy) — sin almacenamiento no hay PDF ni verificación.

---

## 6 · Estado del tablero

| Columna | Tickets |
|---|---|
| Pendiente | 38 |
| En curso | 0 |
| En revisión | 3 |
| Terminado | 12 |

**Nadie ha movido una tarjeta a «En curso» todavía.** Ese es el dato que hay que cambiar el
lunes: no hace falta terminar nada, solo empezar y avisar.
