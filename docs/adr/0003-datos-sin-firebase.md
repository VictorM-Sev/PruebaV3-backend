# ADR 0003 · Datos: se arranca limpio, sin migración desde Firebase

- **Fecha:** 28 de noviembre de 2026
- **Estado:** Aceptada
- **Decide:** Garving Vásquez (líder de Backend y Base de Datos)
- **Reemplaza a:** la decisión pendiente `DAT-01`

## Contexto

El sistema actual guarda sus datos en Firebase (Firestore y Storage). El equipo no tiene
acceso a esa cuenta y no hay forma de exportar su contenido.

Al revisar el estado real del proyecto se confirmó que **todo lo emitido hasta ahora era de
prueba**. El sistema estaba en desarrollo: no existen certificados reales emitidos, ni folios
con valor institucional, ni historial que deba conservarse.

## Decisión

**No se migra ningún dato desde Firebase.** La base de datos nueva arranca vacía y se llena
con datos de prueba que reproducen la forma real del modelo. No se construyen exportadores,
transformadores ni scripts de importación histórica.

## Qué implica

1. Se eliminan del plan las tareas de transformación y carga histórica
   (`DAT-02`, `DAT-02b`, `DAT-03`).
2. Se crea un conjunto de **datos de prueba** (`apps/api/prisma/seed.js`) con campus, áreas,
   programas, tipos de certificado, usuarios, plantillas, participantes y certificados en
   todos los estados del flujo.
3. El folio de los certificados nuevos empieza en `SIGCE-2026-00001`. No hay folios previos
   que respetar.
4. La importación masiva (`IMP-01`) **se mantiene**, pero cambia de propósito: ya no sirve
   para rescatar el pasado, sino para cargar lotes reales de participantes cuando el área
   académica los entregue en Excel.

## Alternativas descartadas

| Alternativa | Por qué se descarta |
|---|---|
| Exportar Firestore con las credenciales del cliente | No hay acceso; bloqueado desde el primer día |
| Reconstruir el historial a mano desde los PDF emitidos | No hay certificados reales: todo era de prueba |
| Mantener los dos sistemas en paralelo | Duplica el trabajo y no aporta nada si no hay datos que conservar |

## Consecuencias

**A favor:** el equipo deja de esperar. Se puede construir y probar el flujo completo
(solicitud, revisión, emisión, verificación) sin depender de un tercero, y desaparecen tres
tareas del plan.

**En contra:** si en el futuro apareciera un lote de datos reales, habría que escribirlo. Es
un riesgo aceptado y de bajo coste: el modelo ya está definido y cualquier carga entraría por
la importación masiva, que sigue en el plan.

## Cómo se comprueba

```bash
cd apps/api
node prisma/seed.js     # idempotente: se puede correr varias veces
```

Debe terminar con `SEED OK` y los mismos totales en cada corrida.
