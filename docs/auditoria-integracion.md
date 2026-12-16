# Auditoría de la integración · 2 de diciembre de 2026

## Qué se integró

Siete PRs, en orden, cada uno verificado antes de entrar:

| Orden | PR | Commit | Pruebas al integrar |
|---:|---|---|---:|
| 1 | #74 · base de datos (media y campos nuevos) | `47bfa7c` | build OK |
| 2 | #75 · plantillas | `d6a56e9` | 20 |
| 3 | #78 · vista previa de plantilla | `a49abb9` | 28 |
| 4 | #77 · firmantes | `043565b` | 40 |
| 5 | #80 · usuarios y roles | `975d1b2` | 51 |
| 6 | #79 · reportes | `1eb0dd4` | 56 |
| 7 | #76 · medios en S3 | `10d4bdd` | **66** |

Cada paso se verificó con `pnpm build` y `pnpm test` antes de continuar. Ninguno se integró "a ver si pasa".

### Por qué hubo que integrarlos a mano

Las ramas estaban **contaminadas entre sí**: la de firmantes arrastraba los commits de plantillas y de medios; la de medios arrastraba plantillas. GitHub no podía crear el merge limpio.

Se resolvió integrando sólo los archivos propios de cada módulo:

- plantillas: merge directo (sin conflicto);
- vista previa: rebase descartando los commits ya presentes;
- firmantes: cherry-pick del commit propio;
- usuarios: cherry-pick del commit propio;
- reportes: cherry-pick del commit propio;
- medios: copia de sus archivos (`media/`, `storage/`) más las dependencias de AWS S3, sin arrastrar plantillas.

El archivo `app.module.ts` se resolvió a mano cinco veces, combinando los módulos en lugar de elegir un lado.

## Pruebas ejecutadas

### Base de datos

Base limpia `sigce_prueba`, las cuatro migraciones aplicadas: **20 tablas**, sin errores.

Reglas comprobadas con datos reales:

| Caso | Resultado |
|---|---|
| Dos certificados vivos del mismo participante y programa | bloqueado |
| Revocar sin motivo | bloqueado |
| Revocar con motivo | permitido |
| Tabla `media` | 9 columnas, `storage_key` único, `sha256` indexado |

### API levantada

| Endpoint | Código | Lectura |
|---|---:|---|
| `/health` | 200 | correcto |
| `/ready` | 200 | base conectada |
| `/templates` | **200** | **sin sesión: no debería** |
| `/signers` | **200** | **sin sesión: no debería** |
| `/media` | **200** | **sin sesión: no debería** |
| `/users` | 403 | bloquea, pero el código correcto sería 401 |
| `/roles` | 403 | igual |
| `/reports/summary` | 403 | igual |
| `/auth/login` | 404 | **auth no está implementado** |

## Hallazgos

### P0 · tres módulos abiertos sin autenticación

`templates`, `signers` y `media` **no tienen ningún guard**. Cualquiera con la dirección puede listar, crear, editar y borrar plantillas, firmantes y archivos sin iniciar sesión.

Comprobado: `grep -n "UseGuards|Roles|Public|AuthGuard"` en los tres controladores no devuelve nada.

**Arreglo propuesto:** guard de sesión global en `app.module.ts` y marcar como públicos sólo `/health`, `/ready`, `/auth/login`, `/auth/refresh` y `/public/verify/{token}`.

### P1 · semántica de los códigos de error

`users`, `roles` y `reports` responden **403** cuando no hay sesión. Lo correcto es **401** (no autenticado) y reservar 403 para "autenticado sin permiso". El frontend trata distinto un 401 (renueva sesión) y un 403 (muestra "sin permiso"), así que hoy no puede distinguir.

### P1 · auth no existe

`AUTH-01` está vencido desde el 7 de diciembre previsto y sigue sin implementar. Sin él, los tres módulos del P0 no se pueden proteger de verdad.

## Tickets vencidos, reorganizados

| Ticket | Estado anterior | Decisión |
|---|---|---|
| `DB-03` catálogos | vencido 30 nov | **cerrado**: tablas y seed verificados |
| `DB-04` índices y reglas | vencido 30 nov | **cerrado**: reglas probadas en base limpia |
| `STO-01` almacenamiento S3 | vencido 30 nov | **cerrado**: entregado dentro de `MED-01` |
| `DB-02` mapeo campo a campo | vencido 24 nov | reprogramado a S3, lo toma el líder |
| `CER-01` CRUD de certificados | vencido 30 nov | reprogramado a S3, lo toma el líder: es la base de todo |
| `SUP-01` supervisión | vencido 30 nov | en curso: la revisión de los siete PRs es este trabajo |

Ningún ticket queda con fecha pasada que bloquee el avance.


## Cierre del P0 · auth y guard global (commit `c6e3aeb`)

Implementado `AUTH-01`: login, refresco, cierre de sesión y `GET /auth/me`, con JWT de acceso de 15 minutos y refresco de 7 días en cookies `httpOnly`. Se añadió un **guard global**: toda ruta exige sesión salvo las marcadas con `@Public()` (`/health`, `/ready`, `/auth/login`, `/auth/refresh`, `/auth/logout` y la futura verificación pública).

### Comprobado con la API levantada y la base sembrada

| Caso | Antes | Ahora |
|---|---|---|
| `GET /templates` sin sesión | 200 (abierto) | **401** |
| `GET /signers` sin sesión | 200 (abierto) | **401** |
| `GET /media` sin sesión | 200 (abierto) | **401** |
| `POST /auth/login` con contraseña correcta | 404 (no existía) | **200** y cookies |
| `GET /auth/me` con sesión | — | **200** con usuario y roles |
| `POST /auth/logout` | — | **204** y la sesión deja de servir |
| Verificador en `/users` | 403 | **403** con mensaje claro |
| Administrador en `/users` | 403 | **200** |
| Contraseña incorrecta | — | **401** con mensaje que no revela si el correo existe |

### Un fallo que encontraron las pruebas

El refresco de sesión fallaba al volver a firmar un token que ya traía `exp` (`Bad "options.expiresIn" option the payload already has an "exp" property`). Se corrigió limpiando `exp` e `iat` antes de firmar. Sin la prueba, habría aparecido a los 15 minutos de uso real.

### Estado de las pruebas

**73 pruebas en verde**, 7 de ellas nuevas de auth.

## Lo que sigue

1. ~~`AUTH-01` y el guard global~~ — hecho.
2. `CER-01`: crear, ver y editar certificados con las reglas que ya están en la base.
3. `CER-02` y `QR-01`: máquina de estados y verificación pública.
4. `PDF-01`: el PDF en el servidor con hash.

---

## Desajuste de permisos entre CER-02 y la tabla de Oliver (9 de diciembre)

La máquina de estados integrada (CER-02, Samuel) comprueba seis permisos:

```
certificates.submit · certificates.verify · certificates.request_signature
certificates.sign · certificates.issue · certificates.publish
```

La tabla que propone Oliver (`default-roles.json`, PR #99) define tres:

```
certificates.read · certificates.sign · certificates.write
```

Sólo coincide `certificates.sign`. Al integrar su tabla, cinco de las seis transiciones se quedarían sin permiso y el certificado no podría avanzar.

**Acuerdo:** el catálogo de Oliver es el autoritativo y debe incluir los seis permisos con su rol. Samuel deja el respaldo por roles (`fallbackRoles`) como red temporal hasta que la tabla esté dentro; después se elimina, para que no queden dos mecanismos de autorización.

Esto es deuda técnica consciente, no un descuido: Samuel lo dejó preparado a propósito.
