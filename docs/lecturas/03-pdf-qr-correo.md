# Lectura 03 · PDF, QR, correo y almacenamiento actuales

**Ticket:** `LEC-03` · **Responsable:** Jordy · **Revisa:** Garving
**Fuente:** repositorio original, `lib/services/*`, `lib/application/utils/pdf-generator.ts`,
`lib/server/uploadthing.ts`
**Fecha:** 28 de noviembre de 2026

## El hallazgo que justifica todo el cambio

**El PDF se genera hoy en el navegador del usuario.**

`lib/application/utils/pdf-generator.ts`, líneas 1-2:

```ts
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
```

El proceso es: se pinta el certificado en el DOM, `html2canvas` lo convierte en imagen y
`jsPDF` la mete en un PDF.

### Por qué eso no sirve para certificados

| Problema | Consecuencia |
|---|---|
| Se genera en el equipo del usuario | El archivo que se entrega no es el que el sistema aprobó |
| Es una captura de pantalla | Depende de la resolución, la fuente y el tema del navegador |
| No es reproducible | Dos ejecuciones dan archivos distintos: **no hay hash posible** |
| No se puede auditar | No hay forma de probar que el PDF entregado es el emitido |
| El QR apunta a un PDF que se armó en otro sitio | La verificación pública no prueba nada |

Existe además un `PDFGenerationService` con un `simulatePDFGeneration` que intenta cargar
`puppeteer` con un `require` dinámico dentro de un `try`. Es un intento de generar en servidor
que **nunca se completó**: si puppeteer no está, sigue adelante como si nada.

**Conclusión:** no hay generación en servidor. Hay que construirla.

## Qué construimos

| Pieza | Cómo | Ticket |
|---|---|---|
| Render en servidor | Plantilla HTML + motor headless en el contenedor | `PDF-01` |
| Reproducibilidad | Mismos datos + misma plantilla = mismo archivo | `PDF-01` |
| Hash | SHA-256 del PDF guardado en la base (`pdf_sha256`) | `PDF-01` |
| Plantilla congelada | Copia de la plantilla en el certificado (`template_snapshot`) | `PDF-02` |
| QR | Apunta a `/public/verify/{token}`, con token opaco, no al id | `QR-01` |
| Almacenamiento | S3 con URL firmada temporal; nunca en el disco de la app | `STO-01` |
| Correo | Cola con reintentos y registro en `email_log` | `EML-01` |

La prueba de aceptación es dura y simple: **generar dos veces el mismo certificado debe dar
exactamente el mismo hash**. Si no, no es reproducible y no sirve para certificar nada.

## El QR actual

`QRCodeService` genera PNG, JPEG o SVG con nivel de corrección de errores configurable. Eso
está bien y se reutiliza tal cual. Lo que cambia es **el contenido**:

- Hoy: apunta a una URL que incluye el identificador.
- Mañana: apunta a una URL con un **token opaco de 64 caracteres**, que no revela cuántos
  certificados hay ni permite adivinar el siguiente.

## El almacenamiento actual

Todo pasa por **UploadThing** (`lib/server/uploadthing.ts`, `app/api/uploadthing`,
`lib/uploadthing.ts`). Es un servicio externo con su propia cuota y su propio modelo de
permisos.

Se sustituye por S3 (SeaweedFS en local, un proveedor S3 en producción) porque:

- Los archivos son del cliente, no de un tercero.
- Permite URLs firmadas con caducidad.
- Permite respaldar y restaurar sin depender de un panel ajeno.
- El coste es predecible.

## El correo actual

Hoy no hay cola: se envía y si falla, se pierde. En el sistema nuevo:

- Se encola el envío y se registra en `email_log` con estado.
- Reintentos con espera creciente.
- En desarrollo, todo va a Mailpit (`http://localhost:8025`), que ya está levantado.

## Lo que no se pudo verificar

- Qué motor usa UploadThing para servir los archivos ni sus cuotas reales.
- Si hay PDFs ya generados y guardados: sin acceso a Storage, no se sabe. Como los datos eran
  de prueba, se asume que no hay nada que conservar.
- El rendimiento del render en servidor con plantillas grandes: se medirá en `PDF-01`, no
  antes.
