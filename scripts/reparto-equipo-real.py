# -*- coding: utf-8 -*-
"""Reparte el backlog con el equipo real: Garving (lider), Samuel, Yaniel, Jordy y Oliver (frontend).

Regenera docs/backlog-sigce.csv con fechas por dia habil y valida la carga.
Nayely sale del reparto; su bloque de datos pasa a Yaniel.
"""
import csv
from datetime import date

SEM = {
    "S1": ("24-27 nov", [date(2026, 11, 24), date(2026, 11, 25), date(2026, 11, 26), date(2026, 11, 27)]),
    "S2": ("30 nov-4 dic", [date(2026, 11, 30), date(2026, 12, 1), date(2026, 12, 2), date(2026, 12, 3), date(2026, 12, 4)]),
    "S3": ("7-11 dic", [date(2026, 12, 7), date(2026, 12, 8), date(2026, 12, 9), date(2026, 12, 10), date(2026, 12, 11)]),
    "S4": ("14-18 dic", [date(2026, 12, 14), date(2026, 12, 15), date(2026, 12, 16), date(2026, 12, 17), date(2026, 12, 18)]),
    "S5": ("21-24 dic", [date(2026, 12, 21), date(2026, 12, 22), date(2026, 12, 23), date(2026, 12, 24)]),
    "S6": ("28-31 dic", [date(2026, 12, 28), date(2026, 12, 29), date(2026, 12, 30), date(2026, 12, 31)]),
    "S7": ("4-7 ene", [date(2027, 1, 4), date(2027, 1, 5), date(2027, 1, 7)]),
}
H_DIA = 6
FACT = {
    "Garving": {"S1": 1.00, "S2": 0.55, "S3": 0.55, "S4": 0.55, "S5": 0.55, "S6": 0.55, "S7": 0.80},
    "Samuel":  {"S1": 1.00, "S2": 1.00, "S3": 1.00, "S4": 1.00, "S5": 1.00, "S6": 1.00, "S7": 1.00},
    "Yaniel":  {"S1": 0.85, "S2": 0.85, "S3": 0.85, "S4": 0.85, "S5": 0.85, "S6": 0.85, "S7": 0.85},
    "Jordy":   {"S1": 0.75, "S2": 0.75, "S3": 0.75, "S4": 0.75, "S5": 0.75, "S6": 0.75, "S7": 0.75},
    "Oliver":  {"S1": 0.45, "S2": 0.45, "S3": 0.45, "S4": 0.45, "S5": 0.45, "S6": 0.45, "S7": 0.45},
}

# ID -> (responsable, horas, semana, revisor)
PLAN = {
    # arquitectura y gobierno (Garving)
    "ARQ-01": ("Garving", 3, "S1", "Equipo"),
    "DB-01": ("Garving", 14, "S1", "Yaniel"),
    "API-01": ("Garving", 4, "S1", "Samuel"),
    "DAT-01": ("Garving", 2, "S1", "Lider"),
    "DOC-01": ("Garving", 1, "S1", "Lider"),
    "SUP-01": ("Garving", 15, "S2", "Lider"),
    "QA-01": ("Garving", 6, "S3", "Samuel"),
    "SEC-01": ("Garving", 10, "S5", "Equipo"),
    "SEC-02": ("Garving", 3, "S5", "Lider"),
    "INT-01": ("Garving", 12, "S6", "Oliver"),
    "DEP-01": ("Garving", 8, "S7", "Lider"),
    "DEP-02": ("Garving", 3, "S7", "Lider"),
    "DOC-04": ("Garving", 3, "S7", "Lider"),

    # datos y migraciones (Yaniel)
    "LEC-02": ("Yaniel", 4, "S1", "-"),
    "DB-02": ("Yaniel", 12, "S1", "Garving"),
    "DB-03": ("Yaniel", 16, "S2", "Garving"),
    "DB-04": ("Yaniel", 4, "S2", "Garving"),
    "AUTH-01": ("Yaniel", 18, "S3", "Garving"),
    "AUTH-02": ("Yaniel", 6, "S3", "Samuel"),
    "AUD-01": ("Yaniel", 10, "S4", "Garving"),
    "DAT-02": ("Yaniel", 15, "S4", "Garving"),
    "DAT-02b": ("Yaniel", 8, "S5", "Garving"),
    "BKP-01": ("Yaniel", 6, "S5", "Jordy"),
    "BKP-02": ("Yaniel", 4, "S6", "Garving"),
    "DOC-02": ("Yaniel", 4, "S6", "Garving"),
    "DAT-03": ("Yaniel", 10, "S7", "Garving"),

    # certificados (Samuel)
    "LEC-01": ("Samuel", 4, "S1", "-"),
    "CER-01": ("Samuel", 24, "S2", "Garving"),
    "CER-02": ("Samuel", 17, "S3", "Garving"),
    "CER-03": ("Samuel", 10, "S3", "Yaniel"),
    "CER-04": ("Samuel", 8, "S4", "Garving"),
    "AUTH-03": ("Jordy", 10, "S3", "Garving"),
    "AUTH-04": ("Samuel", 3, "S3", "Yaniel"),
    "IMP-01": ("Samuel", 16, "S4", "Garving"),
    "FIX-01": ("Samuel", 18, "S5", "Garving"),
    "SMK-01": ("Samuel", 10, "S6", "Garving"),
    "SOP-01": ("Samuel", 8, "S6", "Garving"),

    # documentos y salidas (Jordy)
    "LEC-03": ("Jordy", 4, "S1", "-"),
    "STO-01": ("Jordy", 16, "S2", "Garving"),
    "QR-01": ("Jordy", 12, "S3", "Garving"),
    "PDF-01": ("Jordy", 16, "S4", "Garving"),
    "PDF-02": ("Jordy", 6, "S5", "Garving"),
    "EML-01": ("Jordy", 10, "S5", "Garving"),
    "FIX-02": ("Jordy", 6, "S6", "Garving"),
    "DOC-03": ("Jordy", 8, "S6", "Garving"),

    # frontend enlazado a la API (Oliver)
    "FE-01": ("Oliver", 12, "S2", "Garving"),
    "FE-02": ("Oliver", 12, "S3", "Garving"),
    "FE-03": ("Oliver", 12, "S4", "Samuel"),
    "FE-04": ("Oliver", 10, "S5", "Garving"),
}

# tickets que no llevan el plan anterior
ELIMINADOS = {"REV-01", "REV-02", "REV-03", "REV-04", "REV-05", "LEC-04", "NEST-01", "NEST-02", "INF-01"}

NUEVOS = {
    "SUP-01": ("Gestion", "Supervision y revision de PRs del equipo", "Revision de cada PR en menos de 24 h; sin PR abiertos al viernes"),
    "FE-01": ("Frontend", "Inventario de llamadas a la API y contrato de tipos", "Todas las llamadas del frontend mapeadas contra openapi.yaml"),
    "FE-02": ("Frontend", "Cliente HTTP tipado sobre el contrato", "Ningun fetch sin tipo; errores con el formato unico"),
    "FE-03": ("Frontend", "Pruebas E2E del flujo del certificado con Playwright", "Los 5 flujos pasan en staging"),
    "FE-04": ("Frontend", "Ajustes de integracion y accesibilidad por endpoint nuevo", "Cargando, vacio y error en cada pantalla tocada"),
}

viejo = {r["ID"]: r for r in csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8"))}
filas = []

for tid, (resp, horas, sem, rev) in PLAN.items():
    base = viejo.get(tid, {})
    if tid in NUEVOS:
        area, titulo, criterio = NUEVOS[tid]
        dep = "-"
    else:
        area = base["Area"]
        titulo = base["Ticket"]
        criterio = base["Criterio de aceptacion"]
        dep = base["Depende de"]

    filas.append({
        "ID": tid, "Area": area, "Ticket": titulo, "Responsable": resp,
        "Semana": sem, "Horas": horas, "Revisor": rev, "Depende de": dep,
        "Criterio de aceptacion": criterio,
    })

# fechas por capacidad diaria
def cap(p, s):
    return len(SEM[s][1]) * H_DIA * FACT[p][s]

for f in filas:
    f["Inicio"] = ""
    f["Fin"] = ""

for p in FACT:
    for s in SEM:
        dias = SEM[s][1]
        restante = {d: cap(p, s) for d in dias}
        idx = 0
        for f in [x for x in filas if x["Responsable"] == p and x["Semana"] == s]:
            horas = f["Horas"]
            inicio = None
            while horas > 0.01 and idx < len(dias):
                d = dias[idx]
                if restante[d] <= 0.01:
                    idx += 1
                    continue
                if inicio is None:
                    inicio = d
                uso = min(restante[d], horas)
                restante[d] -= uso
                horas -= uso
                if restante[d] <= 0.01:
                    idx += 1
            f["Inicio"] = (inicio or dias[0]).isoformat()
            f["Fin"] = dias[min(idx, len(dias) - 1)].isoformat()

orden = {p: i for i, p in enumerate(FACT)}
filas.sort(key=lambda f: (f["Semana"], orden[f["Responsable"]]))

cols = ["ID", "Area", "Ticket", "Responsable", "Semana", "Fechas", "Inicio", "Fin",
        "Horas", "Revisor", "Depende de", "Criterio de aceptacion", "Estado"]
with open("docs/backlog-sigce.csv", "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=cols)
    w.writeheader()
    for f in filas:
        f["Fechas"] = SEM[f["Semana"]][0]
        f["Estado"] = "Pendiente"
        w.writerow({c: f.get(c, "") for c in cols})

print("| Semana | " + " | ".join(FACT) + " | Total |")
print("|" + "---|" * (len(FACT) + 2))
for s in SEM:
    row, tot = [], 0
    for p in FACT:
        h = sum(f["Horas"] for f in filas if f["Responsable"] == p and f["Semana"] == s)
        c = cap(p, s); tot += h
        row.append(("%.0f/%.0f%s" % (h, c, "!" if h > c else "")) if (h or c) else "-")
    print("| %s (%s) | %s | %.0f |" % (s, SEM[s][0], " | ".join(row), tot))
print()
for p in FACT:
    h = sum(f["Horas"] for f in filas if f["Responsable"] == p)
    c = sum(cap(p, s) for s in SEM)
    print("%-9s %4.0f h / %4.0f h (%3.0f%%)  tickets=%d" % (p, h, c, h / c * 100, len([f for f in filas if f["Responsable"] == p])))
th = sum(f["Horas"] for f in filas); tc = sum(cap(p, s) for p in FACT for s in SEM)
print("%-9s %4.0f h / %4.0f h (%3.0f%%)  tickets=%d" % ("TOTAL", th, tc, th / tc * 100, len(filas)))
over = [(p, s) for p in FACT for s in SEM
        if sum(f["Horas"] for f in filas if f["Responsable"] == p and f["Semana"] == s) > cap(p, s) + 0.01]
print("\nSOBRECARGAS:", over or "ninguna")
