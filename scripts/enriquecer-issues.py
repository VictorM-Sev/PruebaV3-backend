# -*- coding: utf-8 -*-
"""Reescribe el cuerpo de los 49 issues con contexto, pasos, criterios verificables y notas de revisión."""
import csv
import os
import subprocess

REPO = "Proyecto-Universitario/sigce-backend"
BACKLOG = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
MAPA = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}

# ---- por área: qué leer, pasos base y criterios base ----
AREA = {
 "Arquitectura": {
   "leer": "`docs/adr/`, `apps/api/src/main.ts`, `apps/api/prisma/schema.prisma`",
   "pasos": ["Revisar la decisión escrita y contrastarla con el código real",
             "Anotar en el ADR las alternativas descartadas y el motivo",
             "Abrir PR con la descripción de problema, causa y solución"],
   "crit": ["El documento explica la decisión y lo que se descartó",
            "El código y el documento dicen lo mismo"]},
 "Datos": {
   "leer": "`apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `docs/plan-maestro.md`",
   "pasos": ["Comparar el esquema con los datos reales del sistema anterior",
             "Escribir la migración y probarla en base limpia y en copia de la actual",
             "Registrar conteos antes y después"],
   "crit": ["La migración corre dos veces sin duplicar ni romper",
            "No se pierde ningún campo ni folio histórico",
            "Existe rollback documentado"]},
 "API": {
   "leer": "`packages/contracts/openapi.yaml`, `apps/api/src/`",
   "pasos": ["Escribir primero el contrato del endpoint",
             "Implementar el DTO con validación y el guard de rol",
             "Agregar prueba de integración con camino feliz y un caso de error"],
   "crit": ["El contrato publicado coincide con lo implementado",
            "Error con código estable, sin stack trace al cliente"]},
 "Certificados": {
   "leer": "`apps/api/prisma/schema.prisma`, `docs/tramo_1_modelo_canonico_y_publicacion_2026-04-03.md` (repo original)",
   "pasos": ["Leer la máquina de estados y sus roles antes de tocar código",
             "Implementar la regla en el servicio, nunca en el controlador",
             "Escribir la auditoría en la misma transacción que el cambio de estado"],
   "crit": ["Una transición inválida devuelve 409 con código estable",
            "Si falla la auditoría, el estado no cambia",
            "El certificado emitido no se edita ni se borra"]},
 "Documentos": {
   "leer": "`apps/api/src/`, `infra/docker-compose.yml`, contrato de la API",
   "pasos": ["Trabajar contra el almacenamiento S3 (SeaweedFS en local)",
             "Guardar la referencia del archivo, no el archivo en la base",
             "Probar con un archivo real del CAP"],
   "crit": ["Nada queda en el disco de la aplicación",
            "El archivo se recupera con URL firmada de corta duración"]},
 "Documentacion": {
   "leer": "`docs/`, `packages/contracts/openapi.yaml`",
   "pasos": ["Documentar el flujo real, no el ideal",
             "Incluir captura o ejemplo por pantalla",
             "Revisar que los nombres coincidan con la interfaz"],
   "crit": ["Un recién llegado puede seguir el flujo sin ayuda"]},
 "Frontend": {
   "leer": "`packages/contracts/openapi.yaml`, `packages/contracts/src/index.ts`",
   "pasos": ["Consumir el contrato tipado, sin fetch sueltos",
             "Cubrir los estados de cargando, vacío y error",
             "Probar en móvil y con teclado"],
   "crit": ["Ninguna llamada sin tipo",
            "Cada pantalla tocada muestra cargando, vacío y error",
            "Se navega con teclado y el contraste es suficiente"]},
 "Integracion": {
   "leer": "`docs/backlog-sigce.csv`, contrato de la API, endpoints implicados",
   "pasos": ["Levantar el entorno completo en staging",
             "Recorrer el flujo de punta a punta con datos de prueba",
             "Registrar cada fallo con su dueño"],
   "crit": ["El flujo completo funciona en staging",
            "Ningún fallo queda sin dueño ni ticket"]},
 "Seguridad": {
   "leer": "`apps/api/src/common/`, contrato de la API, `.env.example`",
   "pasos": ["Revisar por endpoint: autenticación, permisos y validación",
             "Probar límites de intentos y enumeración de tokens",
             "Registrar hallazgos con severidad y dueño"],
   "crit": ["Sin secretos ni datos personales en el repositorio ni en logs",
            "Límite de intentos probado con script",
            "Cada hallazgo tiene severidad, dueño y plazo"]},
 "Operacion": {
   "leer": "`infra/docker-compose.yml`, `infra/README.md`, `.github/workflows/ci.yml`",
   "pasos": ["Preparar el entorno y las variables antes del cambio",
             "Ejecutar el despliegue por el pipeline, nunca a mano",
             "Escribir el plan de reversa y ensayarlo"],
   "crit": ["El despliegue se puede revertir en menos de 15 minutos",
            "El sistema arranca con /health y /ready en verde"]},
 "Gestion": {
   "leer": "`docs/plan-maestro.md`, `docs/backlog-sigce.csv`",
   "pasos": ["Alinear el documento con el equipo real",
             "Publicar y avisar al equipo"],
   "crit": ["Una sola versión de la verdad en el repositorio"]},
 "Formacion": {
   "leer": "`lib/types/`, `lib/domain/` y `lib/application/` del repositorio original",
   "pasos": ["Leer el código del sistema anterior",
             "Resumir en una página qué hace y qué se reutiliza",
             "Compartirlo con el equipo antes de empezar a construir"],
   "crit": ["Resumen de una página entregado al líder",
            "Nombra los archivos y las piezas que se van a reutilizar"]},
 "Soporte": {
   "leer": "`docs/backlog-sigce.csv`, issues abiertos",
   "pasos": ["Atender los tickets que bloquean a otros",
             "Registrar qué se resolvió y qué quedó pendiente"],
   "crit": ["Ningún compañero bloqueado más de un día"]},
 "Acceso": {
   "leer": "`apps/api/src/`, contrato, modelo de usuarios y roles",
   "pasos": ["Implementar la sesión en el servidor, nunca en el navegador",
             "Proteger cada endpoint con su guard y su prueba",
             "Registrar los accesos sensibles en la auditoría"],
   "crit": ["Ningún token accesible desde el navegador",
            "Endpoint sin rol devuelve 403 con código estable"]},
}

# ---- matices propios de algunos tickets ----
EXTRA = {
 "LEC-01": {"obj": "Entender cómo funciona hoy el certificado antes de reescribir nada.",
            "pasos": ["Leer `lib/types/certificateState.ts` y los casos de uso de `lib/application/`",
                      "Escribir los 8 estados, qué transición permite cada uno y qué rol la autoriza",
                      "Marcar qué piezas se reutilizan tal cual"],
            "crit": ["La página lista los 8 estados con sus transiciones y roles",
                     "Indica qué archivos del sistema anterior se van a portar"]},
 "LEC-02": {"obj": "Entender el modelo de sesión actual y proponer el nuevo sin dos mecanismos en paralelo.",
            "pasos": ["Leer `lib/auth/session.ts`, `app-session.ts` y `permissions.ts` del repo original",
                      "Comparar la cookie actual con el JWT con refresh propuesto",
                      "Proponer el modelo con nombres de campos y tiempos de expiración"],
            "crit": ["La propuesta elimina la doble sesión",
                     "Define expiración del acceso y del refresh"]},
 "LEC-03": {"obj": "Entender cómo se genera hoy el PDF y qué hay que reemplazar.",
            "pasos": ["Leer `lib/services/PDFGenerationService.ts`, `QRCodeService.ts` y `uploadthing.ts`",
                      "Explicar por qué el PDF del navegador no sirve para verificar",
                      "Proponer el reemplazo en servidor con su forma de almacenamiento"],
            "crit": ["La propuesta permite generar dos veces el mismo archivo con el mismo hash",
                     "Define dónde se guarda y cómo se recupera"]},
 "DB-02": {"obj": "Tener el mapa exacto entre lo que hay en Firebase y las 18 tablas nuevas.",
            "pasos": ["Listar cada colección y sus campos reales",
                      "Marcar campo por campo: se conserva, se transforma o se descarta",
                      "Señalar los campos que hoy existen y el esquema no tiene"],
            "crit": ["Ningún campo queda sin destino",
                     "Cada campo descartado tiene justificación escrita"]},
 "CER-04": {"obj": "Cerrar el hallazgo P0: manual e importación deben exigir los mismos datos.",
            "pasos": ["Comparar los dos caminos de creación de certificado",
                      "Unificar en un solo validador y un solo caso de uso",
                      "Verificar que el camino manual rechaza lo incompleto"],
            "crit": ["Un certificado manual incompleto se rechaza igual que en la importación",
                     "Existe una sola función de validación"]},
 "PDF-01": {"obj": "El certificado oficial debe generarse en el servidor, no en el navegador del usuario.",
            "pasos": ["Renderizar la plantilla guardada con los datos de la base",
                      "Calcular y guardar el hash SHA-256 del archivo",
                      "Subir el PDF a S3 y registrar la referencia"],
            "crit": ["Dos generaciones del mismo certificado producen el mismo hash",
                     "Los datos salen de la base, no del request",
                     "Fuentes embebidas y QR legible a 300 dpi"]},
 "QR-01": {"obj": "Que cualquiera pueda verificar un certificado sin poder enumerar los demás.",
            "pasos": ["Generar un token aleatorio de al menos 32 caracteres",
                      "Crear la página pública que solo muestra nombre, curso, fecha, estado y folio",
                      "Aplicar límite de peticiones a la ruta pública"],
            "crit": ["El QR no expone cédula, correo ni el PDF completo",
                     "Con un token inventado responde 404, no filtra información",
                     "El límite de peticiones está probado"]},
 "STO-01": {"obj": "Los archivos son de la institución: salen de Firebase y viven en almacenamiento propio.",
            "pasos": ["Configurar el cliente S3 contra SeaweedFS en local",
                      "Implementar subida y descarga con URL firmada",
                      "Guardar solo la clave del objeto en la base"],
            "crit": ["Nada se guarda en el disco de la aplicación",
                     "La URL firmada caduca y se regenera"]},
 "AUTH-01": {"obj": "Una sola sesión, en el servidor, sin tokens accesibles desde el navegador.",
            "pasos": ["Implementar login con Argon2id y cookie httpOnly",
                      "Agregar refresh y logout con revocación",
                      "Probar expiración y cierre de sesión"],
            "crit": ["Ningún token en localStorage ni en memoria del cliente",
                     "Tras el logout el refresh deja de servir"]},
 "IMP-01": {"obj": "Cargar el archivo del CAP sin duplicar ni inventar datos.",
            "pasos": ["Leer el archivo y validar columnas obligatorias",
                      "Rechazar filas incompletas con reporte por fila",
                      "Conciliar el total contra la cifra declarada por el CAP"],
            "crit": ["El informe indica cuántas filas entraron y por qué se rechazaron las demás",
                     "Correr dos veces la importación no duplica"]},
 "DAT-01": {"obj": "Decidir de dónde salen los datos históricos antes de que sea tarde.",
            "pasos": ["Confirmar si hay acceso a Firebase y hasta cuándo",
                      "Si no lo hay, acordar con el CAP el archivo y sus columnas",
                      "Dejar el acta con dueño y fecha límite"],
            "crit": ["Existe un acta con fecha límite y responsable",
                     "El plan B está escrito con sus pasos"]},
 "DEP-01": {"obj": "Poner el sistema en producción sin sorpresas y poder volver atrás.",
            "pasos": ["Ejecutar migraciones y sembrar catálogos",
                      "Desplegar por el pipeline con las variables del entorno",
                      "Pasar el humo de los 5 flujos"],
            "crit": ["El sistema responde en producción con /health y /ready en verde",
                     "El plan de reversa está ensayado"]},
 "INT-01": {"obj": "Frontend y API trabajando juntos en staging, no por separado.",
            "pasos": ["Alinear las rutas del proxy con el contrato",
                      "Recorrer los 5 flujos con datos reales de staging",
                      "Registrar cada desajuste con su dueño"],
            "crit": ["Los 5 flujos funcionan de punta a punta",
                     "No queda ningún fallo sin ticket"]},
 "FE-01": {"obj": "Saber exactamente qué pide hoy el frontend, antes de tocar nada.",
            "pasos": ["Inventariar cada llamada del frontend a la API",
                      "Compararla con el contrato publicado",
                      "Marcar las que no existen o cambian de forma"],
            "crit": ["Todas las llamadas del frontend están mapeadas contra el contrato",
                     "Las diferencias quedan listadas con dueño"]},
 "FE-02": {"obj": "Un solo cliente HTTP para todo el frontend, tipado contra el contrato.",
            "pasos": ["Crear el cliente con los tipos compartidos",
                      "Reemplazar los fetch sueltos por el cliente",
                      "Unificar el manejo de errores"],
            "crit": ["Ningún fetch sin tipo",
                     "Los errores usan el formato único de la API"]},
 "FE-03": {"obj": "Demostrar con pruebas que el flujo del certificado funciona de verdad.",
            "pasos": ["Escribir los escenarios de los 5 flujos",
                      "Automatizar con Playwright contra staging",
                      "Integrar en el pipeline"],
            "crit": ["Los 5 flujos pasan en staging",
                     "La prueba corre en cada PR"]},
 "FE-04": {"obj": "Que ninguna pantalla quede muda cuando algo carga o falla.",
            "pasos": ["Revisar cada pantalla tocada por los endpoints nuevos",
                      "Agregar estados de cargando, vacío y error",
                      "Probar con teclado y en móvil"],
            "crit": ["Cargando, vacío y error en cada pantalla tocada",
                     "Se navega con teclado y el contraste es suficiente"]},
}


def cuerpo(r):
    tid = r["ID"]
    area = AREA.get(r["Area"], AREA["Arquitectura"])
    extra = EXTRA.get(tid, {})
    objetivo = extra.get("obj") or f"{r['Ticket']}. Forma parte del bloque {r['Semana']} del plan de backend."
    pasos = extra.get("pasos") or area["pasos"]
    crit = extra.get("crit") or area["crit"]

    revisor = r["Revisor"] if r["Revisor"] not in ("-", "", None) else "El líder"
    pasos_txt = "\n".join(f"{i}. {p}" for i, p in enumerate(pasos, 1))
    crit_txt = "\n".join(f"- [ ] {c}" for c in crit)

    return (
        f"**Responsable:** {r['Responsable']} · **Semana:** {r['Semana']} ({r['Fechas']})\n"
        f"**Ventana:** {r['Inicio']} → {r['Fin']} · **Horas estimadas:** {r['Horas']} h\n"
        f"**Revisor:** {revisor} · **Depende de:** {r['Depende de']}\n\n"
        f"## Objetivo\n{objetivo}\n\n"
        f"## Qué hay que hacer\n{pasos_txt}\n\n"
        f"## Cómo empezar\n"
        f"- Lee primero: {area['leer']}\n"
        f"- Contrato: `packages/contracts/openapi.yaml` · Esquema: `apps/api/prisma/schema.prisma`\n"
        f"- Rama: `feat/{tid.lower()}-<slug>` y un PR de menos de 400 líneas\n\n"
        f"## Criterio de aceptación\n{crit_txt}\n\n"
        f"## Notas de revisión\n"
        f"{revisor} comprobará los puntos de arriba, que exista prueba automática y que no se haya "
        f"cambiado el contrato sin aprobación.\n\n"
        f"---\nSemana del plan: `docs/plan-maestro.md` · Backlog: `docs/backlog-sigce.csv`\n"
    )


ok = fallos = 0
for r in BACKLOG:
    ent = MAPA.get(r["ID"])
    if not ent:
        continue
    tmp = f"body-{r['ID']}.md"
    open(tmp, "w", encoding="utf-8").write(cuerpo(r))
    p = subprocess.run(["gh", "issue", "edit", ent["numero"], "--repo", REPO, "--body-file", tmp],
                       capture_output=True, text=True, encoding="utf-8")
    os.remove(tmp)
    if p.returncode == 0:
        ok += 1
    else:
        fallos += 1
        print("FALLO", r["ID"], p.stderr.strip()[:100])

print(f"actualizados={ok} fallos={fallos}")
