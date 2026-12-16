# Cómo trabajamos

## Ramas

| Rama | Uso |
|---|---|
| `main` | Lo que está desplegado. **Solo entra por PR desde `develop`** |
| `develop` | Rama por defecto del repositorio. Aquí se integra el trabajo del equipo |
| `feat/<ID>-<slug>` | Funcionalidad nueva (`feat/CER-02-maquina-estados`) |
| `fix/<ID>-<slug>` | Corrección (`fix/AUTH-03-403-guard`) |
| `chore/<slug>` | Infraestructura, dependencias, documentación |

El repositorio nace con `develop` como rama por defecto: al clonar, ya estás donde se trabaja. `main` solo se mueve con un PR desde `develop`, cuando hay algo desplegable.

## Commits

Formato convencional, en español o inglés, imperativo:

```
feat(certificates): valida transiciones por rol
fix(auth): corrige expiración del refresh token
docs(adr): registra decisión de monorepo
test(participants): cubre cédula duplicada
```

## Pull request

- Un PR = un ticket del backlog. Título: `[CER-02] Máquina de estados`.
- Menos de 400 líneas. Si es más, se parte.
- Plantilla obligatoria: qué cambia, por qué, cómo se probó, contrato, riesgo y reversa.
- Revisor asignado en `docs/backlog-sigce.csv`. Respuesta en menos de 24 h hábiles.
- Sin aprobación del revisor no hay merge, aunque el CI esté verde.

## Definición de terminado

1. Prueba automatizada que falla sin el cambio y pasa con él.
2. Caso de error cubierto.
3. No cambia contratos sin aprobación (si cambia, `openapi.yaml` en el mismo PR).
4. Sin secretos ni datos personales reales.
5. Auditoría escrita si modifica datos sensibles.
6. Manual técnico actualizado si cambia un endpoint o el modelo.

## Revisión

- Autor y revisor nunca son la misma persona.
- Los comentarios se atienden uno por uno o se justifican por escrito.
- Severidades: crítico 24 h, alto 72 h, medio antes del viernes, bajo a backlog.
- Un certificado con datos inconsistentes es **crítico**, aunque nadie lo haya notado.

## Integración

Cada viernes, checklist de 10 puntos: build, migraciones desde cero, suite verde, contrato sin cambios, demo con datos reales, respaldos, PRs viejos, deuda anotada, criterios marcados y acta de la semana.
