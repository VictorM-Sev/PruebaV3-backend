# -*- coding: utf-8 -*-
"""Crea los hitos semanales (S1..S7) en GitHub y asigna cada issue a su semana."""
import csv
import subprocess

REPO = "Proyecto-Universitario/sigce-backend"
SEM = {
    "S1": ("S1 · 24-27 nov", "2026-11-27T23:59:59Z"),
    "S2": ("S2 · 30 nov-4 dic", "2026-12-04T23:59:59Z"),
    "S3": ("S3 · 7-11 dic", "2026-12-11T23:59:59Z"),
    "S4": ("S4 · 14-18 dic", "2026-12-18T23:59:59Z"),
    "S5": ("S5 · 21-24 dic", "2026-12-24T23:59:59Z"),
    "S6": ("S6 · 28-31 dic", "2026-12-31T23:59:59Z"),
    "S7": ("S7 · 4-7 ene", "2027-01-07T23:59:59Z"),
}


def gh(*args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[:160])
    return r.stdout.strip()


# 1 · crear hitos (si ya existen, solo se registran)
numeros = {}
for s, (titulo, due) in SEM.items():
    try:
        out = gh("api", "-X", "POST", f"repos/{REPO}/milestones",
                 "-f", f"title={titulo}", "-f", f"due_on={due}",
                 "-f", "description=Bloque semanal del plan de Backend y Base de Datos")
        numeros[s] = int(out.split('"number":')[1].split(",")[0])
        print(f"hito {s}: {titulo} (#{numeros[s]})")
    except RuntimeError as e:
        print("FALLO hito", s, e)

# 2 · asignar issues
backlog = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}

asignados = 0
for r in backlog:
    ent = mapa.get(r["ID"])
    num_milestone = numeros.get(r["Semana"])
    if not ent or not num_milestone:
        continue
    try:
        gh("issue", "edit", ent["numero"], "--repo", REPO, "--milestone", SEM[r["Semana"]][0])
        asignados += 1
    except RuntimeError as e:
        print("FALLO asignar", r["ID"], e)

print(f"\nasignados={asignados} de {len(backlog)}")
