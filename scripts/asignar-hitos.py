# -*- coding: utf-8 -*-
"""Asigna cada issue a su hito semanal (crea el hito si no existe)."""
import csv
import json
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
        raise RuntimeError(r.stderr.strip()[:200])
    return r.stdout.strip()


# estado actual de los hitos
existentes = {m["title"]: m["number"] for m in json.loads(gh("api", f"repos/{REPO}/milestones?state=all"))}
for s, (titulo, due) in SEM.items():
    if titulo in existentes:
        print(f"hito existente: {titulo} (#{existentes[titulo]})")
        continue
    try:
        gh("api", "-X", "POST", f"repos/{REPO}/milestones", "-f", f"title={titulo}", "-f", f"due_on={due}")
        print(f"hito creado: {titulo}")
    except RuntimeError as e:
        print("FALLO hito", s, e)

backlog = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}

ok = 0
for r in backlog:
    ent = mapa.get(r["ID"])
    if not ent:
        continue
    titulo = SEM[r["Semana"]][0]
    try:
        gh("issue", "edit", ent["numero"], "--repo", REPO, "--milestone", titulo)
        ok += 1
    except RuntimeError as e:
        print("FALLO asignar", r["ID"], e)

print(f"\nasignados={ok} de {len(backlog)}")
