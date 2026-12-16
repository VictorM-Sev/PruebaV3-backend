# Alcance de la API frente al frontend

**Fecha:** 2 de diciembre de 2026
**Decide:** Garving Vásquez (líder de backend y base de datos)
**Origen:** PR #61 · inventario `docs/fe-01-inventario.md` de Juan Oliver

## El problema

El inventario del frontend encontró **30 llamadas a la API**. El contrato tenía 8 endpoints y sólo 4 coincidían.

Es decir: el frontend ya estaba construido para una API del doble de tamaño que la que el plan contemplaba. De no corregirlo, el 7 de enero media docena de pantallas habrían quedado sin backend.

| Módulo | Llamadas | Antes |
|---|---:|---|
| Usuarios y roles | 6 | no existía |
| Plantillas | 8 | no existía |
| Firmantes | 5 | no existía |
| Medios (archivos) | 4 | no existía |
| Reportes | 2 | no existía |
| Cambio de contraseña | 1 | no existía |

## La decisión

**Se amplía el contrato a la v0.2.0** con los 26 endpoints que faltaban. El contrato pasa de 8 endpoints a **25 rutas y 34 operaciones**, con los esquemas nuevos (`ManagedUser`, `RoleSummary`, `Template`, `TemplateElement`, `Signer`, `Media`, `ReportSummary`, `ReportProgram`).

Se mantienen las decisiones que el inventario dejó abiertas:

- **D4 · fuente única de tipos:** manda `packages/contracts/src/index.ts`. El frontend deja de copiar tipos a mano.
- **D5 · `limit`:** el valor por defecto es **25** en todos los listados, máximo 100.
- **D6 · búsqueda:** los listados usan `search`; sólo `GET /certificates` mantiene `q`, porque ya estaba publicado y el frontend lo adoptará al conectar certificados.

## Qué entra antes del 7 de enero

Doce tickets nuevos, 118 h, repartidos donde había hueco real:

| Ticket | Qué es | Quién | Semana | Horas |
|---|---|---|---:|---:|
| `DB-06` | Tabla de archivos y campos nuevos | Garving | S3 | 8 |
| `AUTH-05` | Cambio de contraseña | Samuel | S4 | 6 |
| `TPL-01` | Plantillas: alta, edición, archivo y duplicado | Jordy | S5 | 18 |
| `MED-01` | Archivos en S3 con borrado protegido | Samuel | S6 | 14 |
| `SGN-01` | Firmantes: alta, edición y estado | Yaniel | S6 | 14 |
| `TPL-02` | Vista previa de plantilla | Jordy | S6 | 10 |
| `USR-01` | Usuarios y roles | Samuel | S7 | 18 |
| `RPT-01` | Reportes: resumen y por programa | Jordy | S7 | 12 |
| `FE-05` | Conectar usuarios y roles | Oliver | S6 | 10 |
| `FE-08` | Conectar reportes y cambio de contraseña | Oliver | S7 | 8 |

## Qué pasa a la fase 2 (8 al 16 de enero)

No cabe antes. Son 58 h que se mueven a la semana siguiente, con su propio hito `S8 · 8-16 ene`:

| Ticket | Qué es | Quién | Horas |
|---|---|---|---:|
| `EML-01` | Correos del certificado | Jordy | 10 |
| `DOC-03` | Documentación de operación | Jordy | 8 |
| `PDF-02` | Ajustes del PDF | Jordy | 6 |
| `SOP-01` | Soporte a compañeros | Samuel | 8 |
| `DOC-02` | Manual de datos | Yaniel | 4 |
| `FE-06` | Conectar plantillas | Oliver | 12 |
| `FE-07` | Conectar firmantes y archivos | Oliver | 10 |

Ninguno de los siete rompe el flujo crítico: el certificado se puede crear, aprobar, firmar, emitir y verificar sin ellos.

## Cómo queda la carga

| Persona | Horas | Capacidad | % |
|---|---:|---:|---:|
| Garving | 92 | 114 | 81 % |
| Samuel | 156 | 180 | 87 % |
| Yaniel | 131 | 153 | 86 % |
| Jordy | 128 | 135 | 95 % |
| Oliver | 74 | 81 | 91 % |
| **Total** | **581** | **663** | **88 %** |

Antes del 7 de enero: **535 h**. Fase 2: **58 h**.

## Riesgos que quedan escritos

1. **Jordy al 95 %.** Es la persona más cargada y sostiene tres módulos nuevos. Si se atrasa, `TPL-02` y `RPT-01` son los primeros que se mueven a la fase 2.
2. **Oliver es el cuello de botella del frontend.** Tiene el 45 % de su tiempo para este proyecto. Con `FE-06` y `FE-07` en la fase 2 va justo; si se quieren antes, hay que sumar a Emmanuel al reparto.
3. **S3 y S6 son las semanas duras** (102 h y 80 h). Cualquier retraso de la semana anterior se nota ahí.
4. **El alcance creció un 31 %** (de 453 h a 593 h) sin mover la fecha de entrega. Si dos tickets se atrasan a la vez, la entrega del 7 de enero se mueve o se recorta.

## Regla de manejo

El líder revisa los viernes. Si un ticket se desvía más del 20 % en horas o fecha, o si alguien toca el contrato sin aprobación, se interviene; si no, se integra lo entregado y se anota la recomendación. Lo que no llegue se toma por el líder en la semana siguiente.
