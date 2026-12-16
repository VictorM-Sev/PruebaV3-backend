# -*- coding: utf-8 -*-
"""Asigna los 12 tickets nuevos a la primera semana con holgura real.

Lee el backlog actual (49 tickets), calcula la holgura por persona y semana y
coloca cada ticket nuevo donde cabe. Lo que no entra en S3-S7 se marca S8
(posterior a la entrega del 7 de enero).
"""
import csv

SEM = {"S3": 5, "S4": 5, "S5": 4, "S6": 4, "S7": 3}
H = 6
FACT = {"Garving": .55, "Samuel": 1.0, "Yaniel": .85, "Jordy": .75, "Oliver": .45}
ORDEN_SEM = ["S3", "S4", "S5", "S6", "S7"]

# id, horas, semana preferida, dependencia de semana, candidatos en orden
NUEVOS = [
    ("DB-06",  8,  "S3", "S3", ["Yaniel", "Garving", "Samuel"]),
    ("USR-01", 20, "S4", "S3", ["Samuel", "Jordy", "Yaniel"]),
    ("AUTH-05", 6, "S4", "S3", ["Yaniel", "Samuel", "Jordy"]),
    ("TPL-01", 22, "S4", "S4", ["Jordy", "Samuel", "Garving"]),
    ("SGN-01", 14, "S4", "S4", ["Yaniel", "Samuel", "Jordy"]),
    ("MED-01", 14, "S4", "S4", ["Samuel", "Jordy", "Yaniel"]),
    ("TPL-02", 10, "S5", "S4", ["Jordy", "Samuel", "Yaniel"]),
    ("RPT-01", 12, "S5", "S4", ["Samuel", "Yaniel", "Jordy"]),
    ("FE-05", 10, "S5", "S4", ["Oliver"]),
    ("FE-06", 12, "S6", "S5", ["Oliver"]),
    ("FE-07", 10, "S6", "S5", ["Oliver"]),
    ("FE-08",  8, "S6", "S5", ["Oliver"]),
]

filas = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
ids_nuevos = {n[0] for n in NUEVOS}
base = [f for f in filas if f["ID"] not in ids_nuevos]

holgura = {}
for p in FACT:
    for s in ORDEN_SEM:
        cap = SEM[s] * H * FACT[p]
        uso = sum(float(f["Horas"]) for f in base if f["Responsable"] == p and f["Semana"] == s)
        holgura[(p, s)] = cap - uso

asignados = []
sin_cupo = []
for tid, horas, sem_pref, sem_min, candidatos in NUEVOS:
    puesto = False
    inicio = max(ORDEN_SEM.index(sem_pref), ORDEN_SEM.index(sem_min))
    for s in ORDEN_SEM[inicio:]:
        for p in candidatos:
            if holgura[(p, s)] >= horas:
                holgura[(p, s)] -= horas
                asignados.append((tid, p, s, horas))
                puesto = True
                break
        if puesto:
            break
    if not puesto:
        sin_cupo.append((tid, horas, candidatos))

print(f"{'ID':9} {'Quien':8} {'Sem':4} {'Horas':>5}")
for tid, p, s, h in asignados:
    print(f"{tid:9} {p:8} {s:4} {h:>5}")
extra = sum(h for _, _, _, h in asignados)
print(f"\ncolocados: {len(asignados)} · horas en plazo: {extra}")
if sin_cupo:
    print("sin cupo hasta el 7 de enero:")
    for tid, h, c in sin_cupo:
        print(f"  {tid} · {h} h · candidatos {c}")
print("\nholgura sobrante:", {f"{p}-{s}": round(v) for (p, s), v in holgura.items() if v > 0.5})
