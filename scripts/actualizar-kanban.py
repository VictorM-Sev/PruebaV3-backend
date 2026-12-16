# -*- coding: utf-8 -*-
"""Actualiza el cuerpo de las tarjetas del kanban con el mismo detalle que los issues."""
import csv
import json
import os
import subprocess
import sys

sys.path.insert(0, "scripts")
import cuerpos  # noqa: E402

BOARD = "sigce"
backlog = {r["ID"]: r for r in csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8"))}
mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}

tareas = json.loads(subprocess.run(["hermes", "kanban", "--board", BOARD, "list", "--json"],
                                   capture_output=True, text=True, encoding="utf-8").stdout)

ok = fallos = 0
for t in tareas:
    titulo = t["title"]
    if not titulo.startswith("[") or "]" not in titulo:
        continue
    tid = titulo[1:titulo.index("]")]
    fila = backlog.get(tid)
    if not fila:
        continue
    cuerpo = cuerpos.cuerpo(fila)
    enlace = mapa.get(tid, {}).get("url", "")
    if enlace:
        cuerpo += f"\nGitHub: {enlace}\n"
    p = subprocess.run(["hermes", "kanban", "--board", BOARD, "edit", t["id"], "--body", cuerpo],
                       capture_output=True, text=True, encoding="utf-8")
    if p.returncode == 0:
        ok += 1
    else:
        fallos += 1
        print("FALLO", tid, p.stderr.strip()[:100])

print(f"tarjetas actualizadas={ok} fallos={fallos}")
