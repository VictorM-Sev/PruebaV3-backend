# [AUTH-07] Entrar con cédula y contraseña, manteniendo el correo

**Quién lo hace:** Samuel · **Revisa:** Garving · **Estimación:** 10 h
**Depende de:** `AUTH-01` (login actual) · **Bloquea a:** nada por ahora

## Por qué

Hoy sólo se puede entrar con **correo y contraseña**. En la base hay 20 participantes cargados y **ninguno tiene cuenta**: no tienen correo en el sistema, o no lo usan. Para que un participante entre a ver su certificado habría que inventarle un correo, y eso no lo vamos a hacer.

Se decidió aceptar **cédula y contraseña** como forma de entrar. El correo se queda funcionando en paralelo hasta que se confirme el cambio, para no romper lo que ya está probado.

## Cómo funciona hoy

- `POST /auth/login` recibe `{ email, password }`. El `email` es obligatorio y se valida con `@IsEmail`.
- `AuthService.validate()` busca por `email` y compara con Argon2id.
- El límite de intentos cuenta por `email:<normalizado>` y por IP (`login-rate-limiter.service.ts`).
- `User.email` es único y obligatorio. `User.documentId` existe pero es **opcional, sin índice y sin restricción de unicidad**.
- El JWT guarda `email`, nombre y roles.

## Qué hay que hacer

### 1. Identificador único de entrada
Aceptar un solo campo `identifier` que sirva para correo o cédula. Detectarlo por la forma: si contiene `@`, es correo; si no, es cédula.

- Aceptar la cédula con o sin guiones (`402-1234567-8` y `40212345678` deben entrar igual).
- Normalizar antes de comparar: quitar guiones y espacios.
- Si el `identifier` está vacío o tiene una forma imposible, **401** con el mismo mensaje genérico.

### 2. Unicidad de la cédula
`User.documentId` tiene que ser **único** cuando no es nulo. Migración:

```sql
CREATE UNIQUE INDEX users_document_id_key ON users (document_id) WHERE document_id IS NOT NULL;
```

Antes de crearlo, comprobar que no haya cédulas repetidas:

```sql
SELECT document_id, COUNT(*) FROM users
 WHERE document_id IS NOT NULL
 GROUP BY 1 HAVING COUNT(*) > 1;
```

### 3. Búsqueda en el servicio
- Si es correo: como hoy.
- Si es cédula: `findUnique` por `documentId` normalizado.
- **Un usuario sin contraseña no entra.** Si `passwordHash` es nulo, 401 con el mismo mensaje (no revelar que la cuenta existe).

### 4. Límite de intentos
Esto es lo más delicado. **Las cédulas son adivinables**: cualquiera puede probar `402-0000001-1`, `402-0000002-2`… y el correo no.

- Contar por **identificador normalizado** (correo o cédula), no sólo por correo.
- Mantener el conteo por IP.
- Bajar el umbral para cédula: 5 fallos y bloqueo, igual que el correo, pero **el bloqueo por IP debe pesar más** cuando el identificador parece una cédula.
- Registrar en auditoría el intento fallido con el identificador **enmascarado** (nunca la cédula completa).

### 5. Contrato y sesión
- `POST /auth/login` pasa a recibir `{ identifier, password }`.
- Mantener `email` aceptado durante la transición (si llega `email`, se usa como identificador).
- El JWT debe llevar con qué se entró (`loginMethod: 'email' | 'cedula'`) para que auditoría lo sepa.

### 6. Participantes
Los 20 participantes necesitan cuenta para poder entrar. Dos caminos, a decidir con el líder:

- **a)** Crear el usuario al importar el participante, con contraseña temporal y cédula como identificador.
- **b)** Crearlo en el primer acceso, pidiendo la cédula y una contraseña nueva.

La opción (a) es más simple y ya hay 20 casos para probar.

## Criterios de aceptación

- [ ] Se entra con `402-1234567-8` / `40212345678` y con el correo, ambos con la misma contraseña.
- [ ] Un correo y una cédula que no existen dan **el mismo** 401, con el mismo mensaje y el mismo tiempo de respuesta.
- [ ] La cédula es única en la base; intentar duplicarla falla.
- [ ] Tras 5 intentos fallidos con una cédula, se bloquea; el bloqueo se registra en auditoría con la cédula enmascarada.
- [ ] Al entrar correctamente, el contador se reinicia.
- [ ] La cédula **no** aparece completa en ningún log ni en la respuesta.
- [ ] Las 121 pruebas actuales siguen en verde y hay pruebas nuevas para cédula, normalización y bloqueo.
- [ ] `pnpm verificar` termina en verde.

## Fuera de alcance

- Quitar el correo. Se queda hasta que el líder confirme.
- Recuperación de contraseña por SMS o correo.
- Autenticación de dos pasos.

## Notas para la revisión

- El riesgo principal no es el login: es que la cédula es predecible. El límite de intentos tiene que estar bien antes de exponer esto.
- No tocar `packages/contracts/openapi.yaml` sin avisar: el cambio del DTO afecta al frontend.
- Si algo de esto choca con el trabajo de Oliver sobre permisos, se para y se habla.
