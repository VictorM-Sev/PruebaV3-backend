# Guía del equipo · SIGCE Backend

Esta guía es para quien **nunca ha usado GitHub** o lo ha usado poco. No hace falta saber
nada de antemano: aquí está todo lo que necesitas para trabajar.

Si algo no queda claro, pregunta en el grupo antes de quedarte bloqueado.

---

## 1 · Qué es esto

Estamos reconstruyendo el sistema de certificaciones de la UAPA. El sistema actual depende de
Firebase; el nuevo tendrá su propia API (NestJS), su propia base de datos (PostgreSQL) y sus
propios archivos.

En este repositorio vive el **backend**: la API, la base de datos y las migraciones.

- Entrega: **7 de enero**
- Equipo: 4 personas en backend y 5 equipos en total
- Cada persona tiene tareas asignadas con fecha, horas y revisor

---

## 2 · Cómo entrar

1. Revisa tu correo: te llegó una invitación de GitHub.
2. Si no la ves, ábrela aquí con tu cuenta iniciada:
   **https://github.com/orgs/Proyecto-Universitario/invitation**
3. Acepta. Al aceptar entras al equipo que te corresponde, con permisos ya configurados.
4. Abre el repositorio: **https://github.com/Proyecto-Universitario/sigce-backend**

No tienes que crear cuenta nueva ni pedir permisos: todo eso ya está hecho.

---

## 3 · Dónde están mis tareas

Tienes **tres formas** de llegar a tus tareas. Usa la que te resulte más cómoda.

### Opción A · El enlace directo (la más fácil)

Cada persona tiene su enlace. Guárdalo en favoritos:

| Persona | Enlace a sus tareas |
|---|---|
| Garving | https://github.com/Proyecto-Universitario/sigce-backend/issues?q=is%3Aopen+assignee%3AGhellsing007 |
| Samuel | https://github.com/Proyecto-Universitario/sigce-backend/issues?q=is%3Aopen+assignee%3ASamuelSuriel |
| Yaniel | https://github.com/Proyecto-Universitario/sigce-backend/issues?q=is%3Aopen+assignee%3AYanmers |
| Jordy | https://github.com/Proyecto-Universitario/sigce-backend/issues?q=is%3Aopen+assignee%3A202101220-arch |
| Oliver | https://github.com/Proyecto-Universitario/sigce-frontend/issues?q=is%3Aopen+assignee%3AOliverRD |

### Opción B · El tablero con columnas

**https://github.com/orgs/Proyecto-Universitario/projects/2**

Arrastra tu tarjeta a **En curso** cuando empieces y a **En revisión** cuando termines.

### Opción C · Filtrar a mano

En la pestaña *Issues*, escribe en el buscador:

```
assignee:TU_USUARIO is:open
```

---

## 4 · Cómo leer una tarea

Cada ticket tiene siempre las mismas partes. Esto es lo que significa cada una:

| Parte | Qué te dice |
|---|---|
| **Título** | El código (`CER-01`) y de qué va, en una línea |
| **Quién lo hace** | Tu nombre |
| **Cuándo** | La semana del plan y las fechas |
| **Quién lo revisa** | A quién le pides la revisión al terminar |
| **Necesita antes** | Qué tiene que estar hecho para poder empezar |
| **En una frase** | El objetivo, sin tecnicismos |
| **Qué tienes que hacer** | Los pasos, numerados |
| **Cómo empezar** | Por dónde mirar primero |
| **Criterio de aceptación** | La lista que se marca al final. Si no está todo marcado, no está terminado |
| **Dónde está cada cosa** | Las rutas exactas de los documentos que menciona el ticket |

**Regla de oro:** si el criterio de aceptación no está completo, el ticket no se cierra.

---

## 5 · Los cinco estados

| Estado | Qué significa | Quién lo mueve |
|---|---|---|
| **Pendiente** (Backlog) | Aún no toca | — |
| **Listo** (Ready) | Ya se puede empezar | Garving |
| **En curso** | Alguien está trabajando en ello | Tú, al empezar |
| **En revisión** | Terminado, esperando aprobación | Tú, al terminar |
| **Terminado** | Aprobado y cerrado | El revisor |

---

## 6 · Tu primera tarea, paso a paso

### 6.1 · Prepara tu copia

Una sola vez:

```bash
git clone https://github.com/Proyecto-Universitario/sigce-backend.git
cd sigce-backend
pnpm install
```

### 6.2 · Crea tu rama

Cada tarea va en su rama. El nombre lleva el código del ticket:

```bash
git checkout develop
git pull
git checkout -b feat/CER-01-crud-certificados
```

### 6.3 · Trabaja y guarda

```bash
git add .
git commit -m "feat(certificados): crear solicitud y listado"
git push origin feat/CER-01-crud-certificados
```

### 6.4 · Abre el Pull Request

1. GitHub te muestra un botón verde: **Compare & pull request**.
2. Título: el mismo del ticket (`[CER-01] CRUD de solicitudes`).
3. En la descripción, escribe qué hiciste y cómo se prueba.
4. En *Reviewers*, elige a quien revisa (viene en el ticket).
5. Crea el Pull Request.

### 6.5 · Espera la revisión

- Si te piden cambios, los haces en la misma rama y vuelves a subir: el Pull Request se
  actualiza solo.
- Cuando te aprueben, el revisor hace el merge.

---

## 7 · Dónde está cada cosa

| Qué buscas | Ruta |
|---|---|
| Contrato de la API (qué direcciones existen) | `packages/contracts/openapi.yaml` |
| Esquema de la base de datos | `apps/api/prisma/schema.prisma` |
| Migraciones | `apps/api/prisma/migrations/` |
| Datos de prueba | `apps/api/prisma/seed.js` |
| Plan maestro (semanas y reparto) | `docs/plan-maestro.md` |
| Backlog de los 49 tickets | `docs/backlog-sigce.csv` |
| Calendario por persona | `docs/anexo-calendario.md` |
| Decisiones de arquitectura | `docs/adr/0001-stack.md`, `0002-monorepo.md`, `0003-datos-sin-firebase.md` |
| Entorno local (Docker) | `infra/docker-compose.yml` y `infra/README.md` |
| Informe del equipo | `docs/informe-equipo.md` |

Cada ticket repite lo que necesita al final, así que no hay que memorizar nada.

---

## 8 · Glosario

| Palabra | Qué es |
|---|---|
| **Repositorio (repo)** | La carpeta del proyecto en GitHub, con todo su historial |
| **Issue / ticket** | Una tarea con su descripción y su criterio de aceptación |
| **Etiqueta (label)** | Marca de color para filtrar: por persona, área o semana |
| **Hito (milestone)** | Agrupación de tickets por semana |
| **Rama (branch)** | Copia paralela donde trabajas sin afectar a los demás |
| **Commit** | Un guardado con su mensaje explicando qué cambió |
| **Pull Request (PR)** | Pedido para unir tu rama al proyecto, con revisión |
| **Merge** | Unir tu trabajo ya aprobado |
| **CI** | Comprobación automática en cada cambio (hoy está desactivada) |
| **ADR** | Documento corto que explica por qué se eligió una tecnología |
| **Seed** | Datos de prueba que llenan la base para poder trabajar |
| **Migración** | Cambio versionado del esquema de la base de datos |

---

## 9 · Las cinco reglas

1. **No se trabaja sobre `main` ni `develop`.** Siempre rama propia y Pull Request.
2. **Nada se une sin revisión** de otra persona del equipo.
3. **Si cambias el contrato de la API o el esquema**, avisa antes en el grupo.
4. **Un ticket no se cierra** si su criterio de aceptación no está completo.
5. **Si estás bloqueado más de medio día, avisa.** No se acumula en silencio.

---

## 10 · A quién preguntar

| Sobre qué | A quién |
|---|---|
| Base de datos, migraciones, modelo | Garving |
| Certificados, estados, auditoría | Garving (revisor de Samuel) |
| Login, sesiones, permisos | Yaniel |
| Archivos, PDF, correo | Jordy |
| Frontend y su conexión con la API | Oliver |
| Pruebas y calidad | Juan Gabriel |
| Acceso a GitHub, invitaciones | Garving |
