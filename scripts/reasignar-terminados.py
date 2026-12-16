# -*- coding: utf-8 -*-
"""Reasigna a quien realmente las hizo los tickets cerrados que tenia Yaniel."""

import csv
import json
import subprocess

REPO = "Proyecto-Universitario/sigce-backend"
BOARD = "sigce"
IDS = ["LEC-02", "DB-03", "DB-04", "AUTH-01", "DAT-02", "DAT-02b", "DAT-03", "SGN-01"]
NUEVO = "Garving"
CUENTA = "Ghellsing007"

# 1. plan
p = "docs/backlog-sigce.csv"
filas = list(csv.DictReader(open(p, encoding="utf-8")))
campos = list(filas[0].keys())
for f in filas:
    if f["ID"] in IDS and f["Estado"] == "Terminado":
        f["Responsable"] = NUEVO
with open(p, "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=campos)
    w.writeheader()
    w.writerows(filas)

# 2. GitHub
mapa = {r["ID"]: r["numero"] for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}
for tid in IDS:
    n = mapa.get(tid)
    if not n:
        print("sin issue:", tid)
        continue
    r = subprocess.run(
        ["gh", "issue", "edit", n, "--repo", REPO,
         "--add-assignee", CUENTA, "--remove-assignee", "Yanmers"],
        capture_output=True, text=True, encoding="utf-8",
    )
    print(f"{tid:9} #{n:>3} -> {NUEVO}  {'ok' if r.returncode == 0 else r.stderr[:60]}")

# 3. kanban: el responsable va escrito en el cuerpo
sys_path = "scripts"
import sys
sys.path.insert(0, sys_path)
import cuerpos  # noqa: E402

plan = {x["ID"]: x for x in filas}
k = json.loads(subprocess.run(["hermes", "kanban", "--board", BOARD, "list", "--json"],
                              capture_output=True, text=True, encoding="utf-8").stdout)
cambiadas = 0
for x in k:
    if not x["title"].startswith("["):
        continue
    tid = x["title"][1:x["title"].index("]")]
    if tid not in IDS:
        continue
    r = subprocess.run(["hermes", "kanban", "--board", BOARD, "edit", x["id"],
                        "--body", cuerpos.cuerpo(plan[tid])],
                       capture_output=True, text=True, encoding="utf-8")
    cambiadas += r.returncode == 0
print(f"kanban: {cambiadas} tarjetas actualizadas")

# 4. resumen
total_yaniel = [x for x in filas if x["Responsable"] == "Yaniel"]
print(f"\nle quedan a Yaniel: {len(total_yaniel)} tickets · "
      f"{sum(float(x['Horas']) for x in total_yaniel)} h")
