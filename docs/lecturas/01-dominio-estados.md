# Lectura 01 · Dominio, estados y roles actuales

**Ticket:** `LEC-01` · **Responsable:** Samuel · **Revisa:** Garving
**Fuente:** repositorio original, `lib/types/certificateState.ts` y `lib/auth/permissions.ts`
**Fecha:** 28 de noviembre de 2026

## Qué hay hoy

El sistema maneja **8 estados** de certificado y **4 roles internos**. La lógica de estados no
está inventada: está declarada en un solo archivo como una tabla de transiciones permitidas,
y cada transición dice qué roles pueden ejecutarla.

## Los 8 estados

| Estado | Qué significa |
|---|---|
| `draft` | Borrador inicial, aún no enviado |
| `pending_review` | Esperando verificación del coordinador |
| `verified` | Verificado por coordinación |
| `pending_signature` | Esperando firma |
| `signed` | Firmado |
| `issued` | Emitido internamente |
| `available` | Publicado para el portal y la validación pública |
| `cancelled` | Cancelado o anulado |

Nota importante: en el código **no existe `revoked`**. Nosotros añadimos `REVOKED` en el
esquema nuevo porque un certificado emitido puede necesitar anularse sin borrarse. Es una
decisión nuestra y hay que sostenerla: el original solo tiene `cancelled`.

## Las 8 transiciones permitidas

| Desde | Hacia | Quién puede |
|---|---|---|
| `draft` | `pending_review` | coordinator, administrator |
| `pending_review` | `verified` | verifier, administrator |
| `pending_review` | `draft` | verifier, administrator |
| `verified` | `pending_signature` | coordinator, administrator |
| `pending_signature` | `signed` | signer, administrator |
| `pending_signature` | `verified` | signer, administrator |
| `signed` | `issued` | coordinator, administrator |
| `issued` | `available` | coordinator, administrator |

Cualquier otra combinación **no existe** y debe devolver error, no un cambio silencioso.

## Los roles

Roles internos: `administrator`, `coordinator`, `verifier`, `signer`.
Rol externo: `participant` (solo consulta su propio certificado).

El original normaliza `admin` → `administrator`, así que hay datos antiguos con el nombre
corto. Hay que contemplarlo en la migración de usuarios.

## Permisos por pantalla (13 reglas)

El original protege 13 rutas del panel con listas de roles. Las más restrictivas:

| Ruta | Solo |
|---|---|
| `/dashboard/campuses`, `/academic-areas`, `/certificate-types`, `/roles`, `/users`, `/data-integrity`, `/settings` | administrator |
| `/dashboard/programs`, `/certificate-states`, `/certificate-templates`, `/reports` | administrator, coordinator |
| `/dashboard/graduates` | administrator, coordinator, verifier |
| `/dashboard/digital-signatures` | administrator, signer |

Esto importa: el frontend ya oculta pantallas por rol, pero **eso no es seguridad**. La
seguridad real va en la API, endpoint por endpoint. El original confía en el cliente.

## Qué significa para nuestro trabajo

1. `CER-02` debe implementar exactamente estas 8 transiciones, con los mismos roles, y
   devolver `409` en cualquier otra.
2. El estado `REVOKED` que añadimos es nuestro: hay que documentar por qué y cómo convive con
   `cancelled`.
3. `AUTH-03` debe replicar las 13 reglas **en el servidor**, no solo ocultar pantallas.
4. La tabla de transiciones tiene que vivir en un solo sitio del código, como en el original,
   no repartida por los controladores.

## Lo que no se pudo verificar

- Si existen certificados en estados intermedios que nunca llegaron a `available`: sin acceso
  a Firestore, no se puede saber. Como los datos eran de prueba, se asume que no.
- Si algún rol antiguo se llamaba distinto: solo aparece `admin` como alias.
