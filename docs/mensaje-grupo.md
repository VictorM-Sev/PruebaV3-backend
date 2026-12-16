# Mensaje para el grupo · SIGCE Backend

Copia y pega cada bloque. El primero va al grupo general; los otros, uno por persona.

---

## 1 · Mensaje general (grupo)

Buenas. Actualización del proyecto SIGCE, área de Backend y Base de Datos.

*Dónde estamos*

La base está puesta: 18 tablas con sus migraciones aplicadas y probadas, la API arrancando,
el contrato escrito con 8 endpoints, los datos de prueba cargados y el entorno local
funcionando con Docker. Lo que falta es el producto: login, certificados, PDF y verificación
pública.

*Decisión importante sobre los datos*

Todo lo emitido hasta ahora era de prueba y el sistema estaba en desarrollo, así que **no se
migra nada desde Firebase**. Se arranca limpio, con datos de prueba que reproducen la forma
real del modelo. Está escrito en `docs/adr/0003-datos-sin-firebase.md`.

*Con qué trabajamos*

- API propia con NestJS 11 + Prisma + PostgreSQL 16
- Archivos en almacenamiento S3, fuera de Firebase
- PDF generado en el servidor con hash de verificación (hoy se genera en el navegador)
- Correo con cola de reintentos
- Revisión obligatoria antes de unir cualquier cambio

*Dónde está todo*

- Repositorio: https://github.com/Proyecto-Universitario/sigce-backend
- Guía del equipo, en llano: `docs/GUIA-EQUIPO.md`
- Plan maestro con reparto y fechas: `docs/plan-maestro.md`
- Backlog de 49 tickets: `docs/backlog-sigce.csv`
- Calendario por persona: `docs/anexo-calendario.md`
- Contrato de la API: `packages/contracts/openapi.yaml`

Cada ticket repite al final la ruta de los documentos que menciona, así que no hay que
memorizar nada.

*Qué necesito de cada uno esta semana*

1. Aceptar la invitación a la organización, si aún no está hecho.
2. Leer la guía y el ticket propio antes del lunes.
3. El lunes, mover la primera tarjeta a **En curso** y avisar de cualquier bloqueo.

*Fechas que no se mueven*

- 18 de diciembre: congelamos funciones
- 7 de enero: entrega

*Cómo trabajamos*

- Una rama por tarea, un PR por tarea.
- Nada se une sin revisión de otra persona del equipo.
- Nadie revisa su propio código: el revisor está en el ticket.
- Demo de los viernes con la API real, no con capturas.

---

## 2 · Samuel · certificados y estados

Hola Samuel. Tu foco es el *certificado*: el flujo completo, de borrador a emitido, con
auditoría. Es la ruta crítica del proyecto.

*Esta semana*

- `CER-01`: crear y listar solicitudes de certificado.
- Ya tienes 15 certificados de prueba cargados para romper: `apps/api/prisma/seed.js`.

*Después*

- `CER-02` máquina de estados validada por rol, `CER-03` auditoría transaccional,
  `CER-04` contrato único manual/masivo, `AUTH-04` límite de intentos, `IMP-01` importación
  masiva, `SMK-01` prueba final.

*Revisa:* Garving.
*Con quién te coordinas:* con Jordy (el PDF se dispara desde la emisión) y con Yaniel (modelo).

Regla que no se negocia: el cambio de estado y su registro de auditoría van en la misma
transacción. Si falla la auditoría, no se cambia el estado.

---

## 3 · Yaniel · datos y acceso

Hola Yaniel. Tu foco son los *datos y el acceso*: cerrar el modelo y construir el login.

*Esta semana*

- `DB-02`: recorrer los 18 modelos y decir, campo por campo, si es obligatorio, catálogo o
  histórico. Se entrega en `docs/modelo-campos.md`. Es lo que desbloquea al resto.
- `DB-03` y `DB-04`: migraciones de catálogos, índices y restricciones.

*Después*

- `AUTH-01` login, refresh y logout con Argon2id y cookie httpOnly.
- `AUTH-02` usuarios internos y sus roles.

*Revisa:* Garving.
*Con quién te coordinas:* con Samuel (el guard protege sus endpoints) y con Jordy (el correo
comparte la cola).

Si el mapeo revela que falta un campo obligatorio, me lo dices antes de agregarlo. No se
cambia el esquema por cuenta propia.

---

## 4 · Jordy · archivos, PDF y correo

Hola Jordy. Tu foco son las *salidas*: almacenamiento, PDF en servidor, QR y correo.

*Esta semana*

- `STO-01`: almacenamiento S3 con URLs firmadas. Nada en el disco de la aplicación.

*Después*

- `PDF-01` generación en servidor con hash SHA-256, `PDF-02` snapshot de plantilla,
  `QR-01` verificación pública con token opaco, `AUTH-03` guards por endpoint,
  `EML-01` correo con cola y reintentos.

*Revisa:* Garving.
*Con quién te coordinas:* con Samuel (el PDF se dispara desde la emisión).

La prueba de aceptación de tu PDF es simple y dura: generar dos veces el mismo certificado
debe dar exactamente el mismo hash.

---

## 5 · Oliver · frontend

Hola Oliver. Tu foco es conectar la aplicación con la API nueva sin romper lo que ya funciona.

*Esta semana*

- `FE-01`: inventario de todas las llamadas que hace hoy el frontend y su equivalente en el
  contrato nuevo.

*Después*

- Cliente HTTP único, tipos generados desde el contrato y pruebas de extremo a extremo.

*Revisa:* Garving.
*Con quién te coordinas:* con Samuel y Yaniel (los endpoints que vas a consumir).

La API responde en `http://localhost:4000/api/v1`. Lo que no esté en
`packages/contracts/openapi.yaml` no existe todavía: si te falta algo, se pide, no se inventa.

---

## 6 · Juan Gabriel · QA y DevOps

Hola Juan Gabriel. Tu foco es que lo que se entrega funcione de verdad.

*Esta semana*

- Plan de pruebas del flujo completo: solicitud, revisión, emisión, verificación.
- Casos escritos en `sigce-qa/casos/`, uno por archivo.

*Después*

- Pruebas de extremo a extremo, respaldo con restauración probada y guía de despliegue.

*Revisa:* Garving.
*Con quién te coordinas:* con todos, porque pruebas lo de todos.

Escala de severidad acordada: crítico 24 h, alto 72 h, medio antes del viernes. Un
certificado con datos inconsistentes es crítico aunque nadie lo haya notado.

---

## 7 · Nayely · UX/UI y Máximo · Documentación

- **Diseño:** el sistema de diseño y las pantallas viven en Figma. En `sigce-design` solo se
  documenta lo aprobado, para que no existan dos versiones.
- **Documentación:** manual de usuario y manual técnico en `sigce-docs`, escritos sobre lo
  que ya funciona, no sobre lo que se espera que funcione.

---

## 8 · Respuestas a lo que van a preguntar

*¿Por qué no seguimos con Firebase?*

Porque no tenemos acceso a la cuenta y no nos da API propia con permisos ni auditoría. Es un
punto único de falla que no controlamos.

*¿Perdemos lo que ya está hecho?*

No. Se conservan la interfaz, el dominio, las reglas de estados, los permisos y la
documentación. Lo que se sustituye es la infraestructura.

*¿Y los datos que ya existen?*

No hay datos reales: todo era de prueba. Se arranca limpio (ADR 0003).

*¿Vamos a tener tiempo?*

Quedan 39 días hasta la entrega, el trabajo está repartido en 49 tickets con fechas y la
carga planificada es del 68 %: el resto cubre revisiones, bloqueos y correcciones.

*¿Quién manda si hay desacuerdo técnico?*

El líder de Backend y Base de Datos, con la decisión escrita en `docs/adr/` para que no se
discuta dos veces.
