# -*- coding: utf-8 -*-
"""Reasigna los tickets pendientes de Yaniel a Oliver y sincroniza GitHub y kanban."""
import csv
import json
import subprocess

REPO = "Proyecto-Universitario/sigce-backend"
BOARD = "sigce"
DE, A = "Yaniel", "Oliver"

filas = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
campos = list(filas[0].keys())
movidos = [f for f in filas if f["Responsable"] == DE and f["Estado"] != "Terminado"]

for f in movidos:
    f["Responsable"] = A

with open("docs/backlog-sigce.csv", "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=campos)
    w.writeheader()
    w.writerows(filas)

print("movidos en el plan:", [f["ID"] for f in movidos])

mapa = {r["ID"]: r["numero"] for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}

for f in movidos:
    n = mapa.get(f["ID"])
    if not n:
        print("sin issue:", f["ID"])
        continue
    p = subprocess.run(
        ["gh", "issue", "edit", n, "--repo", REPO,
         "--remove-label", "persona:yaniel", "--add-label", "persona:oliver",
         "--add-assignee", "OliverRD", "--remove-assignee", "Yanmers"],
        capture_output=True, text=True, encoding="utf-8",
    )
    print(("OK  " if p.returncode == 0 else "FALLO ") + f'{f["ID"]} (#{n}) {p.stderr.strip()[:60]}')

# kanban: el tablero guarda el responsable en el cuerpo, no en un campo aparte
tareas = json.loads(subprocess.run(["hermes", "kanban", "--board", BOARD, "list", "--json"],
                                   capture_output=True, text=True, encoding="utf-8").stdout)
cambiadas = 0
for t in tareas:
    if not t["title"].startswith("["):
        continue
    tid = t["title"][1:t["title"].index("]")]
    if tid not in {f["ID"] for f in movidos}:
        continue
    cuerpo = (t.get("body") or "").replace(f"**Quién lo hace:** {DE}", f"**Quién lo hace:** {A}")
    p = subprocess.run(["hermes", "kanban", "--board", BOARD, "edit", t["id"], "--body", cuerpo],
                       capture_output=True, text=True, encoding="utf-8")
    cambiadas += p.returncode == 0

print(f"kanban: {cambiadas} tarjetas actualizadas")
print("pendientes de Oliver ahora:", sum(float(f["Horas"]) for f in filas
                                        if f["Responsable"] == A and f["Estado"] != "Terminado"), "h")
