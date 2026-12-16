# Lectura 02 · Autenticación, sesión y permisos actuales

**Ticket:** `LEC-02` · **Responsable:** Yaniel · **Revisa:** Garving
**Fuente:** repositorio original, `lib/auth/*`
**Fecha:** 28 de noviembre de 2026

## El hallazgo principal: hoy hay dos sesiones en paralelo

El sistema arrastra **dos mecanismos de sesión distintos**, ambos activos:

| Cookie | Origen | Duración | Qué la valida |
|---|---|---|---|
| `session` | Firebase (`createSessionCookie`) | la que fija Firebase | `firebase-admin` |
| `sigce_session` | propia (HMAC) | 12 horas | código propio, versión 1 |

El archivo `app-session.ts` llama a la primera `LEGACY_SESSION_COOKIE_NAME`, así que el propio
equipo ya la considera deuda técnica. Convivir con dos sesiones significa:

- Un usuario puede estar autenticado en una y no en la otra.
- Dos formas de revocar: ninguna centralizada.
- El código de permisos tiene que mirar las dos.

**En el sistema nuevo habrá una sola.** Es la primera decisión de `AUTH-01`.

## Cómo funciona la sesión propia hoy

```
SIGCE_SESSION = base64(payload) + "." + firma HMAC
```

El payload lleva: `sub` (id de usuario), `email`, `iat`, `exp`, `sessionVersion`.

- `sessionVersion` es el mecanismo de revocación: si sube el número, todas las sesiones
  anteriores dejan de valer.
- La cookie es `httpOnly`, `secure` en producción, `sameSite: lax`, `path: /`.
- Dura 12 horas.

Eso está bien y se conserva. Lo que cambia es quién la emite: hoy la emite Next, mañana la
emitirá la API.

## Los roles y su problema

Cuatro roles internos (`administrator`, `coordinator`, `verifier`, `signer`) más
`participant`. El detalle que importa:

- El rol llega en el token y en la base, y hay que normalizarlo: `admin` → `administrator`.
- El frontend decide qué pantallas ve, pero **no hay verificación en el servidor de la API**,
  porque la API no existe.
- Los permisos se comprueban en el cliente y en las rutas del panel. Eso es UX, no seguridad.

## Qué construimos en su lugar

| Pieza | Decisión | Ticket |
|---|---|---|
| Contraseñas | Argon2id (`@node-rs/argon2`), nunca SHA ni texto plano | `AUTH-01` |
| Sesión | Un solo mecanismo: cookie `httpOnly` firmada, emitida por la API | `AUTH-01` |
| Revocación | `sessionVersion` por usuario + tabla de sesiones | `AUTH-01` |
| Roles | 5 roles en la tabla `roles`, asignación en `user_roles` con fecha y quién la dio | `AUTH-02` |
| Permisos | Guard en la API, por endpoint, con la misma tabla del original | `AUTH-03` |
| Fuerza bruta | Límite por IP y por cuenta, bloqueo temporal | `AUTH-04` |

## Reglas que no se pueden perder en la migración

1. **Ningún token en el navegador.** La sesión va en cookie `httpOnly`. Si una propuesta
   necesita `localStorage`, se revisa antes.
2. **El rol se lee del servidor**, no de un campo que manda el cliente.
3. **Revocar un usuario invalida todas sus sesiones** de inmediato.
4. **Un participante nunca entra al panel**: solo ve su propio certificado.

## Lo que no se pudo verificar

- Cuántos usuarios reales existen: no hay acceso a Firebase. Como los datos eran de prueba,
  la tabla nueva arranca con los usuarios que se creen en el seed.
- Si hay usuarios con el rol `admin` antiguo en producción: la normalización se mantiene por
  precaución, pero no hay datos que migrar (ADR 0003).
