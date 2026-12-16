# -*- coding: utf-8 -*-
"""Planifica la ampliacion: mueve lo no critico a S8 y coloca los 12 nuevos."""
import csv

SEM = {"S3": 5, "S4": 5, "S5": 4, "S6": 4, "S7": 3}
H = 6
FACT = {"Garving": .55, "Samuel": 1.0, "Yaniel": .85, "Jordy": .75, "Oliver": .45}
ORDEN = ["S3", "S4", "S5", "S6", "S7"]

# lo que puede esperar al 8-16 de enero sin romper la entrega
A_S8 = {"EML-01", "PDF-02", "DOC-03", "SOP-01", "DOC-02"}

# id, horas, semana minima, semana preferida, candidatos
NUEVOS = [
    ("DB-06",  8,  "S3", "S3", ["Garving", "Yaniel"]),
    ("AUTH-05", 6, "S4", "S4", ["Yaniel", "Samuel"]),
    ("TPL-01", 18, "S4", "S4", ["Jordy", "Garving"]),
    ("MED-01", 14, "S4", "S5", ["Samuel", "Jordy"]),
    ("SGN-01", 14, "S4", "S5", ["Yaniel", "Samuel"]),
    ("USR-01", 18, "S5", "S5", ["Samuel", "Jordy"]),
    ("TPL-02", 10, "S5", "S6", ["Jordy", "Yaniel"]),
    ("RPT-01", 12, "S5", "S6", ["Samuel", "Jordy"]),
    ("FE-05", 10, "S5", "S6", ["Oliver"]),
    ("FE-06", 12, "S6", "S7", ["Oliver"]),
    ("FE-07", 10, "S6", "S7", ["Oliver"]),
    ("FE-08",  8, "S6", "S7", ["Oliver"]),
]

filas = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
ids_n = {n[0] for n in NUEVOS}
base = [f for f in filas if f["ID"] not in ids_n]

holgura = {}
for p in FACT:
    for s in ORDEN:
        cap = SEM[s] * H * FACT[p]
        uso = sum(float(f["Horas"]) for f in base
                  if f["Responsable"] == p and f["Semana"] == s and f["ID"] not in A_S8)
        holgura[(p, s)] = cap - uso

colocados, tarde = [], []
for tid, horas, sem_min, sem_pref, cands in NUEVOS:
    inicio = ORDEN.index(sem_pref)
    for s in ORDEN[inicio:]:
        for p in cands:
            if holgura[(p, s)] >= horas:
                holgura[(p, s)] -= horas
                colocados.append((tid, p, s, horas))
                break
        else:
            continue
        break
    else:
        tarde.append((tid, horas, cands))

print(f"{'ID':9}{'Quien':9}{'Sem':5}{'Horas':>6}")
for t in colocados:
    print(f"{t[0]:9}{t[1]:9}{t[2]:5}{t[3]:>6}")
print(f"\nen plazo: {len(colocados)} tickets · {sum(c[3] for c in colocados)} h")
if tarde:
    print("no cabe en enero, revisar:")
    for t in tarde:
        print("  ", t)

print("\nsobrante:", {f"{p}-{s}": round(v) for (p, s), v in sorted(holgura.items()) if v >= 1})
print("a S8:", sorted(A_S8), "=", sum(float(f["Horas"]) for f in base if f["ID"] in A_S8), "h")
