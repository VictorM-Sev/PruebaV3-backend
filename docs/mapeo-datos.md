# Mapeo de datos · sistema anterior → base nueva

**Ticket:** DB-02 · **Responsable:** Garving · **Fecha:** 7 de diciembre de 2026

Este documento dice, colección por colección del sistema anterior, a qué tabla va cada cosa,
qué se conserva tal cual, qué se transforma y qué se descarta. Sirve para la carga definitiva
(`DAT-03`) y para saber qué se pierde antes de perderlo.

---

## 1. El mapeo

| Colección anterior | Tabla nueva | Destino | Observación |
|---|---|---|---|
| `internal_users` | `users` | directo | el hash de contraseña se reemplaza: nadie conserva la clave vieja |
| `roles` | `roles` | directo | `code` pasa a mayúsculas |
| `userRoles` | `user_roles` | directo | `revokedAt` sólo si existía la baja |
| `students` | `participants` | transformado | una persona puede estar en varios programas: se separa persona de inscripción |
| `participants` | `participants` | directo | — |
| `campus` | `campuses` | directo | — |
| `academicAreas` | `academic_areas` | directo | ahora cuelga de un recinto |
| `academicPrograms` | `academic_programs` | directo | se añaden `kind` y `hours` |
| `certificateTypes` | `certificate_types` | directo | — |
| `certificates` | `certificates` | transformado | ver sección 3: estados, folio y datos congelados |
| `certificateEvents` | `certificate_events` | directo | es la historia de cada cambio de estado |
| `templates` | `certificate_templates` | transformado | el HTML libre pasa a elementos posicionados |
| `signers` | `signers` | transformado | la firma escaneada pasa a `media` |
| `signatureRequests` | `signature_requests` | directo | — |
| `digitalSignatures` | `digital_signatures` | directo | se añade IP y navegador como evidencia |
| `generatedPdfs` | `generated_pdfs` | transformado | ahora incluye `sha256` (huella del archivo) |
| `media` | `media` | transformado | el archivo sale de Firestore y va a S3 |
| `emails` | `email_logs` | directo | se añade el proveedor y el identificador del envío |
| `auditLogs` | `audit_logs` | directo | se añade `before` y `after` para ver qué cambió |
| `systemSettings` | `system_settings` | directo | — |
| `notifications` | **sin tabla** | se descarta | las notificaciones no se guardan: se generan al vuelo |
| `fonts` | **sin tabla** | se descarta | las fuentes viven dentro del PDF generado, no en la base |

---

## 2. Reglas de transformación

### Identificadores
Los documentos de Firestore usan cadenas de 20 caracteres, no UUID. La tabla nueva exige UUID.

**Decisión:** cada registro recibe un UUID nuevo y el identificador anterior se guarda en
`metadata.legacyId` (columna JSONB que ya existe en `certificates`). Para el resto de tablas hay
que añadir la misma columna antes de la carga, **o** mantener una tabla de equivalencias
`legacy_ids(tabla, id_anterior, id_nuevo)`. Recomiendo esto último: es más limpio y sirve para
reconciliar después.

### Fechas
`Timestamp` de Firestore → `timestamptz`. Todas en UTC; la presentación en hora dominicana
se hace en el frontend.

### Estados
El sistema anterior usa minúsculas (`pending_review`); la base nueva usa mayúsculas
(`PENDING_REVIEW`). La conversión es directa salvo dos casos:

| Anterior | Nuevo | Nota |
|---|---|---|
| `issued` | `ISSUED` | — |
| `available` | `AVAILABLE` | es el estado que hace visible el certificado al público |
| `signed` | `SIGNED` | — |
| `verified` | `VERIFIED` | — |
| `draft` | `DRAFT` | — |
| `pending_signature` | `PENDING_SIGNATURE` | — |
| `pending_review` | `PENDING_REVIEW` | — |
| `revoked` | `REVOKED` | **exige `revoke_reason`**: si el registro anterior no lo tiene, se carga como `CANCELLED` y se anota |

### Cédulas
Formato `000-0000000-0`. Se normaliza quitando guiones para comparar y se guarda con guiones
para mostrar. La base ya tiene índice por cédula.

### Folios
Se conservan exactamente como están. Antes de cargar hay que comprobar dos cosas:

1. que no haya folios repetidos (la base lo rechazaría);
2. que ningún participante tenga dos certificados vivos del mismo programa (la regla también lo rechazaría).

Las dos comprobaciones se hacen con una consulta previa y se listan las excepciones para
decidir una por una.

### Datos congelados
La tabla `certificates` guarda una copia del nombre, correo y cédula del participante en el
momento de emitir. Si hoy el sistema anterior sólo tiene el enlace al estudiante, hay que
rellenar esos campos desde el registro del estudiante durante la carga: sin ellos, un cambio
posterior en el participante alteraría certificados ya emitidos.

---

## 3. Lo que cambia de forma

### Plantillas
El sistema anterior guarda HTML y CSS libres. La base nueva guarda elementos posicionados
(`TEXT`, `IMAGE`, `QR`, `SIGNATURE`) con coordenadas sobre un lienzo.

**Consecuencia:** las plantillas no se migran, se **rehacen** una por una en el editor. Son dos
plantillas activas, así que es trabajo manual de una tarde. Los certificados ya emitidos
conservan su PDF generado, que es lo que importa.

### Firmas
El sistema anterior guarda la imagen de la firma como dato dentro del firmante. La base nueva
la guarda como archivo en `media` y el firmante apunta a ella con `signatureMediaId`.
La carga tiene que subir cada imagen primero.

### PDF
Antes se generaba en el navegador y no quedaba registro. Ahora se genera en el servidor, se
guarda en S3 y se registra su huella (`sha256`). Los PDF antiguos no se pueden reconstruir:
se conservan como archivo si existen, sin huella, y se marcan como históricos.

---

## 4. Campos del sistema anterior que no tienen destino

Estos hay que revisarlos con el cliente antes de la carga. Si alguno es necesario, se añade
la columna; si no, se documenta que se descarta.

| Campo | Dónde estaba | Qué decidir |
|---|---|---|
| `notifications.*` | notificaciones | se descarta (se generan al vuelo) |
| `fonts.*` | fuentes del editor | se descarta (van dentro del PDF) |
| `certificates.deliveryMethod` | certificado | ¿se necesita saber si se entregó impreso o digital? |
| `certificates.printedAt` | certificado | ¿se conserva la fecha de impresión? |
| `students.photoUrl` | estudiante | ¿hay foto? No hay columna para ella |
| `templates.previewImage` | plantilla | se puede regenerar; se descarta |

---

## 5. Cómo se verifica la carga

Antes y después de cargar, estas cinco consultas tienen que cuadrar:

```sql
-- 1. totales por tabla
select 'participants' t, count(*) from participants
union all select 'certificates', count(*) from certificates
union all select 'users', count(*) from users
union all select 'signers', count(*) from signers;

-- 2. folios repetidos (debe devolver 0)
select folio, count(*) from certificates group by 1 having count(*) > 1;

-- 3. certificados vivos duplicados por participante y programa (debe devolver 0)
select participant_id, program_id, count(*) from certificates
 where status in ('ISSUED','AVAILABLE','SIGNED')
 group by 1,2 having count(*) > 1;

-- 4. revocados sin motivo (debe devolver 0)
select count(*) from certificates where status = 'REVOKED' and revoke_reason is null;

-- 5. certificados sin datos congelados (debe devolver 0)
select count(*) from certificates
 where participant_name_snapshot is null or cedula_snapshot is null;
```

Si alguna devuelve algo distinto de cero, no se sigue: se arregla el origen y se repite.

---

## 6. Lo que falta para cerrar

1. **El export real.** Sin el archivo del sistema anterior, este mapeo se apoya en lo que dice
   el código, no en lo que hay. La primera pasada con datos reales va a destapar campos que
   nadie recordaba.
2. **Decidir la tabla de equivalencias** de identificadores (recomiendo `legacy_ids`).
3. **Rellenar los datos congelados** de los 15 certificados que hoy existen.
4. **Rehacer las dos plantillas** en el editor nuevo.
