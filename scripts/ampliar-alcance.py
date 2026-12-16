# -*- coding: utf-8 -*-
"""Anade al backlog los 12 tickets del alcance ampliado (contrato v0.2.0)."""
import csv

RUTA = "docs/backlog-sigce.csv"
CAMPOS = ["ID", "Area", "Ticket", "Responsable", "Semana", "Fechas", "Inicio", "Fin",
          "Horas", "Revisor", "Depende de", "Criterio de aceptacion", "Estado"]

NUEVOS = [
    ("AUTH-05", "Acceso", "Cambio de contrasena del usuario en sesion", "Yaniel", "S3", "7-11 dic",
     "2026-12-07", "2026-12-08", "6", "Garving", "AUTH-01",
     "POST /auth/change-password responde 204; rechaza la contrasena actual incorrecta; cierra las otras sesiones"),
    ("DB-06", "Datos", "Tabla Media y campos nuevos del esquema", "Yaniel", "S3", "7-11 dic",
     "2026-12-09", "2026-12-10", "8", "Garving", "DB-01",
     "Migracion aplicada en base limpia; tabla Media, estado de plantilla y estado de usuario creados"),
    ("USR-01", "API", "Usuarios y roles: CRUD y catalogo", "Samuel", "S3", "7-11 dic",
     "2026-12-07", "2026-12-10", "20", "Garving", "AUTH-01",
     "GET/POST /users, GET/PATCH /users/{id}, PATCH /users/{id}/status y GET /roles contra el contrato"),
    ("TPL-01", "API", "Plantillas: CRUD, estado y duplicado", "Jordy", "S4", "14-18 dic",
     "2026-12-14", "2026-12-17", "22", "Garving", "API-01",
     "Los 7 endpoints de /templates responden segun contrato; una plantilla en uso no se borra, se archiva"),
    ("MED-01", "Documentos", "Medios: subir, listar y borrar en S3", "Samuel", "S4", "14-18 dic",
     "2026-12-14", "2026-12-17", "14", "Garving", "STO-01",
     "Subida multipart a S3, enlace temporal y 409 MEDIA_IN_USE al borrar un archivo en uso"),
    ("SGN-01", "API", "Firmantes: CRUD y estado", "Yaniel", "S4", "14-18 dic",
     "2026-12-14", "2026-12-16", "14", "Garving", "API-01",
     "Los 5 endpoints de /signers responden segun contrato y registran auditoria"),
    ("TPL-02", "API", "Vista previa de plantilla con datos de ejemplo", "Jordy", "S5", "21-24 dic",
     "2026-12-21", "2026-12-22", "10", "Garving", "TPL-01",
     "GET /templates/{id}/preview devuelve plantilla y valores de ejemplo sin generar PDF"),
    ("RPT-01", "API", "Reportes: resumen y por programa", "Samuel", "S5", "21-24 dic",
     "2026-12-21", "2026-12-23", "12", "Garving", "CER-02",
     "GET /reports/summary y /reports/programs responden con datos reales y respetan el rango de fechas"),
    ("FE-05", "Frontend", "Conectar usuarios y roles a la API", "Oliver", "S5", "21-24 dic",
     "2026-12-21", "2026-12-22", "10", "Garving", "USR-01",
     "Las pantallas de usuarios y roles usan la API, con cargando, vacio y error"),
    ("FE-06", "Frontend", "Conectar plantillas a la API", "Oliver", "S5", "21-24 dic",
     "2026-12-23", "2026-12-24", "12", "Garving", "TPL-01",
     "El editor de plantillas guarda y recupera desde la API; la vista previa usa /preview"),
    ("FE-07", "Frontend", "Conectar firmantes y medios a la API", "Oliver", "S6", "28-31 dic",
     "2026-12-28", "2026-12-29", "10", "Garving", "MED-01",
     "Subida de archivos y gestion de firmantes funcionan contra la API, sin mocks"),
    ("FE-08", "Frontend", "Conectar reportes y cambio de contrasena", "Oliver", "S6", "28-31 dic",
     "2026-12-30", "2026-12-31", "8", "Garving", "RPT-01",
     "El panel de reportes y el cambio de contrasena funcionan de punta a punta"),
]

filas = list(csv.DictReader(open(RUTA, encoding="utf-8")))
existentes = {f["ID"] for f in filas}

# FE-01 ya se entrego (PR #61 mergeado)
for f in filas:
    if f["ID"] == "FE-01":
        f["Estado"] = "Terminado"

nuevas = 0
for id_, area, ticket, resp, sem, fechas, ini, fin, horas, rev, dep, crit in NUEVOS:
    if id_ in existentes:
        continue
    filas.append({"ID": id_, "Area": area, "Ticket": ticket, "Responsable": resp, "Semana": sem,
                  "Fechas": fechas, "Inicio": ini, "Fin": fin, "Horas": horas, "Revisor": rev,
                  "Depende de": dep, "Criterio de aceptacion": crit, "Estado": "Pendiente"})
    nuevas += 1

orden = {"S1": 1, "S2": 2, "S3": 3, "S4": 4, "S5": 5, "S6": 6, "S7": 7}
filas.sort(key=lambda f: (orden.get(f["Semana"], 9), f["Inicio"], f["ID"]))

with open(RUTA, "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=CAMPOS)
    w.writeheader()
    w.writerows(filas)

total = sum(float(f["Horas"]) for f in filas)
print(f"tickets nuevos: {nuevas} · total tickets: {len(filas)} · horas: {total:.0f}")
