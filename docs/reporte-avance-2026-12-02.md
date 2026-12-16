# Reporte de avance · Backend y Base de Datos SIGCE

**Fecha:** 2 de diciembre de 2026
**Entrega comprometida:** 7 de enero de 2027
**Equipo:** Garving Vásquez (líder), Samuel Ramírez, Yaniel Mercedes, Jordy Vásquez · colaborador: Oliver Ramos (frontend)

---

## 1. Resumen en cifras

| Indicador | Valor |
|---|---|
| Tickets del plan | 61 |
| Horas planificadas | 593 h |
| **Horas entregadas** | **229 h (39 %)** |
| Tickets terminados | 33 |
| Issues abiertos | 39 |
| **Tickets vencidos abiertos** | **0** |
| Pruebas automáticas | 73 en verde |
| Pull requests integrados hoy | 7 |

---

## 2. Qué está construido y funcionando

### Base de datos
- 20 tablas creadas desde cero con cuatro migraciones versionadas.
- Reglas de negocio aplicadas en la propia base, no sólo en el código:
  - un solo certificado vivo por participante y programa;
  - folio único sin distinguir mayúsculas;
  - revocación sólo con motivo;
  - token de verificación de 32 caracteres como mínimo.
- Las cuatro migraciones se aplican en una base vacía sin errores y se pueden repetir.

### API
- **Contrato publicado:** 25 rutas y 34 operaciones (usuarios, plantillas, firmantes, archivos, reportes, certificados y verificación pública).
- **Autenticación completa:** entrada con contraseña cifrada, refresco de sesión, cierre y perfil. Cookies que el navegador no puede leer.
- **Protección global:** toda la API exige sesión salvo las cinco rutas públicas.
- Módulos entregados: plantillas, firmantes, usuarios y roles, reportes, archivos en S3.
- Respuestas de error uniformes con códigos claros (401 sin sesión, 403 sin permiso).

### Infraestructura
- PostgreSQL, almacenamiento S3 y servidor de correo de pruebas corriendo en local.
- Despliegue reproducible con un comando.

---

## 3. Pruebas realizadas

| Prueba | Resultado |
|---|---|
| Migraciones en base limpia | 20 tablas, sin errores |
| Duplicado de certificado vivo | bloqueado |
| Revocación sin motivo | bloqueada |
| Revocación con motivo | permitida y registrada |
| API levantada, nueve rutas | todas con el código esperado |
| Entrar, consultar con sesión, cerrar y comprobar | correcto |
| Suite automática | **73 pruebas en verde** |

---

## 4. Problemas encontrados y corregidos

1. **Grave · tres módulos abiertos sin autenticación.** Plantillas, firmantes y archivos respondían a cualquiera. *Corregido con la protección global.*
2. **Medio · códigos de error confundidos.** Todo respondía 403, también cuando faltaba iniciar sesión. *Corregido: 401 cuando no hay sesión, 403 cuando no hay permiso.*
3. **Medio · el refresco de sesión fallaba a los 15 minutos.** Detectado por una prueba nueva. *Corregido antes de subir.*
4. **Proceso · las ramas de trabajo se contaminaron entre sí.** Cada una arrastraba commits de otros módulos y GitHub no podía integrarlas. *Se integraron sólo los archivos propios de cada módulo, verificando compilación y pruebas en cada paso.*

---

## 5. Tareas de otros que asumió el líder

Dieciséis tickets asignados a otros integrantes fueron completados por el líder para no frenar el avance:

| Persona | Tickets | Cuáles |
|---|---:|---|
| **Yaniel** | 8 | Firmantes (SGN-01), carga definitiva (DAT-03), transformadores (DAT-02 y DAT-02b), autenticación (AUTH-01), índices (DB-04), catálogos (DB-03), lectura de auth (LEC-02) |
| **Jordy** | 5 | Reportes (RPT-01), vista previa (TPL-02), plantillas (TPL-01), almacenamiento (STO-01), lectura de PDF y QR (LEC-03) |
| **Samuel** | 3 | Usuarios y roles (USR-01), medios en S3 (MED-01), lectura de dominio (LEC-01) |
| **Total** | **16** | |

Oliver Ramos sí entregó su trabajo: el inventario de llamadas del frontend, que fue aprobado e integrado.

---

## 6. Estado del equipo

### Sin aceptar la invitación

| Persona | Usuario | Situación |
|---|---|---|
| **Yaniel Mercedes** | `Yanmers` | invitación pendiente desde el inicio; tiene 13 tickets asignados |

Fernando Veras ya aceptó y está dentro de la organización.

### Sin ninguna entrega registrada

| Persona | Commits | Pull requests | Comentarios |
|---|---:|---:|---:|
| **Samuel Ramírez** | 0 | 0 | 0 |
| **Jordy Vásquez** | 0 | 0 | 0 |
| **Yaniel Mercedes** | 0 | 0 | 0 (ni siquiera aceptó la invitación) |
| Oliver Ramos | 3 | 1 | 1 |

El repositorio registra 52 commits del líder y 3 de Oliver. Los otros tres integrantes no han subido nada.

---

## 7. Carga por persona

| Persona | Tickets | Terminados | Horas hechas | Horas pendientes |
|---|---:|---:|---:|---:|
| Garving | 16 | 6 | 32 | 96 |
| Samuel | 12 | 3 | 36 | 96 |
| Yaniel | 13 | 8 | 89 | 30 |
| Jordy | 12 | 5 | 60 | 68 |
| Oliver | 8 | 1 | 12 | 74 |

---

## 8. Riesgos

1. **Tres de las cuatro personas del equipo no han producido nada.** El avance del 39 % es del líder y de los agentes de trabajo, no del reparto real. Si esto no cambia, la fecha depende de una sola persona.
2. **El alcance creció 31 %** al ampliar el contrato a lo que el frontend ya usaba, sin mover la fecha de entrega.
3. **Cincuenta y ocho horas están en la fase 2** (8 al 16 de enero): correos, documentación de operación, ajustes del PDF y dos conexiones de frontend.

---

## 9. Próximos pasos

| Orden | Trabajo | Fecha |
|---:|---|---|
| 1 | Certificados: crear, ver y editar con las reglas ya vigentes | 7–10 dic |
| 2 | Máquina de estados del certificado | 7–11 dic |
| 3 | Verificación pública por QR | 7–11 dic |
| 4 | PDF generado en el servidor con huella digital | 14–18 dic |

---

*Documento generado a partir del repositorio, los issues y el tablero. Cifras verificadas con las pruebas del 2 de diciembre.*
