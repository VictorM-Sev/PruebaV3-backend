# -*- coding: utf-8 -*-
"""Aplica al backlog el reparto de la ampliacion (contrato v0.2.0).

10 tickets nuevos entran antes del 7 de enero; la fase 2 (S8) recoge lo que
no cabe: 5 tickets no criticos y la conexion de firmantes/medios en frontend.
"""
import csv

RUTA = "docs/backlog-sigce.csv"
CAMPOS = ["ID", "Area", "Ticket", "Responsable", "Semana", "Fechas", "Inicio", "Fin",
          "Horas", "Revisor", "Depende de", "Criterio de aceptacion", "Estado"]

SEM = {
    "S3": ("7-11 dic", "2026-12-07", "2026-12-11"),
    "S4": ("14-18 dic", "2026-12-14", "2026-12-18"),
    "S5": ("21-24 dic", "2026-12-21", "2026-12-24"),
    "S6": ("28-31 dic", "2026-12-28", "2026-12-31"),
    "S7": ("4-7 ene", "2027-01-04", "2027-01-07"),
    "S8": ("8-16 ene", "2027-01-08", "2027-01-15"),
}

# id: (responsable, semana, horas)
PLAN = {
    "DB-06": ("Garving", "S3", 8),
    "AUTH-05": ("Samuel", "S4", 6),
    "TPL-01": ("Jordy", "S5", 18),
    "MED-01": ("Samuel", "S6", 14),
    "SGN-01": ("Yaniel", "S6", 14),
    "USR-01": ("Samuel", "S7", 18),
    "TPL-02": ("Jordy", "S6", 10),
    "RPT-01": ("Jordy", "S7", 12),
    "FE-05": ("Oliver", "S6", 10),
    "FE-08": ("Oliver", "S7", 8),
    # fase 2
    "FE-06": ("Oliver", "S8", 12),
    "FE-07": ("Oliver", "S8", 10),
    "EML-01": ("Jordy", "S8", 10),
    "PDF-02": ("Jordy", "S8", 6),
    "DOC-03": ("Jordy", "S8", 8),
    "SOP-01": ("Samuel", "S8", 8),
    "DOC-02": ("Yaniel", "S8", 4),
}

NUEVOS = {
    "AUTH-05": ("Acceso", "Cambio de contraseña del usuario en sesión", "AUTH-01"),
    "DB-06": ("Datos", "Tabla Media y campos nuevos del esquema", "DB-01"),
    "USR-01": ("API", "Usuarios y roles: CRUD y catálogo", "AUTH-01"),
    "TPL-01": ("API", "Plantillas: CRUD, estado y duplicado", "API-01"),
    "TPL-02": ("API", "Vista previa de plantilla con datos de ejemplo", "TPL-01"),
    "SGN-01": ("API", "Firmantes: CRUD y estado", "API-01"),
    "MED-01": ("Documentos", "Medios: subir, listar y borrar en S3", "STO-01"),
    "RPT-01": ("API", "Reportes: resumen y por programa", "CER-02"),
    "FE-05": ("Frontend", "Conectar usuarios y roles a la API", "USR-01"),
    "FE-06": ("Frontend", "Conectar plantillas a la API", "TPL-01"),
    "FE-07": ("Frontend", "Conectar firmantes y medios a la API", "MED-01"),
    "FE-08": ("Frontend", "Conectar reportes y cambio de contraseña", "RPT-01"),
}

filas = {f["ID"]: f for f in csv.DictReader(open(RUTA, encoding="utf-8"))}

for tid, (area, titulo, dep) in NUEVOS.items():
    if tid not in filas:
        filas[tid] = {"ID": tid, "Area": area, "Ticket": titulo, "Responsable": "",
                      "Semana": "", "Fechas": "", "Inicio": "", "Fin": "", "Horas": "",
                      "Revisor": "Garving", "Depende de": dep,
                      "Criterio de aceptacion": "Cumple lo descrito en el ticket y pasa la prueba automática",
                      "Estado": "Pendiente"}

for tid, (resp, sem, horas) in PLAN.items():
    f = filas[tid]
    f["Responsable"], f["Semana"], f["Horas"] = resp, sem, str(horas)
    f["Fechas"], f["Inicio"], f["Fin"] = SEM[sem]

# FE-01 ya se entrego
if "FE-01" in filas:
    filas["FE-01"]["Estado"] = "Terminado"

orden = {f"S{i}": i for i in range(1, 9)}
plan = sorted(filas.values(), key=lambda f: (orden.get(f["Semana"], 9), f["Inicio"], f["ID"]))

with open(RUTA, "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=CAMPOS)
    w.writeheader()
    w.writerows(plan)

por_sem = {}
for f in plan:
    por_sem[f["Semana"]] = por_sem.get(f["Semana"], 0) + float(f["Horas"])
print("tickets:", len(plan))
for s in sorted(por_sem, key=lambda x: orden.get(x, 9)):
    print(f"  {s}: {por_sem[s]:.0f} h")
print(f"  total: {sum(por_sem.values()):.0f} h")
print("antes del 7 de enero:", sum(v for k, v in por_sem.items() if k in {"S1","S2","S3","S4","S5","S6","S7"}))
print("fase 2 (S8):", por_sem.get("S8", 0))
