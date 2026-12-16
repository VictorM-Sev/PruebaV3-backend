# -*- coding: utf-8 -*-
"""Aplica el texto llano a los issues de GitHub y a las tarjetas del kanban."""
import csv
import json
import os
import subprocess
import sys

sys.path.insert(0, "scripts")
import cuerpos  # noqa: E402

REPO = "Proyecto-Universitario/sigce-backend"
BOARD = "sigce"

backlog = {r["ID"]: r for r in csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8"))}
mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}


def gh_body(tid, numero, texto):
    tmp = f"b-{tid}.md"
    open(tmp, "w", encoding="utf-8").write(texto)
    p = subprocess.run(["gh", "issue", "edit", str(numero), "--repo", REPO, "--body-file", tmp],
                       capture_output=True, text=True, encoding="utf-8")
    os.remove(tmp)
    return p.returncode == 0, p.stderr.strip()[:80]


ok = fail = 0
for tid, fila in backlog.items():
    numero = mapa.get(tid, {}).get("numero")
    if not numero:
        continue
    bien, err = gh_body(tid, numero, cuerpos.cuerpo(fila))
    if bien:
        ok += 1
    else:
        fail += 1
        print("FALLO github", tid, err)
print(f"github: {ok} actualizados, {fail} fallos")

tareas = json.loads(subprocess.run(["hermes", "kanban", "--board", BOARD, "list", "--json"],
                                   capture_output=True, text=True, encoding="utf-8").stdout)
ok = fail = 0
for t in tareas:
    if not t["title"].startswith("["):
        continue
    tid = t["title"][1:t["title"].index("]")]
    fila = backlog.get(tid)
    if not fila:
        continue
    texto = cuerpos.cuerpo(fila)
    enlace = mapa.get(tid, {}).get("url")
    if enlace:
        texto += f"\nGitHub: {enlace}\n"
    p = subprocess.run(["hermes", "kanban", "--board", BOARD, "edit", t["id"], "--body", texto],
                       capture_output=True, text=True, encoding="utf-8")
    if p.returncode == 0:
        ok += 1
    else:
        fail += 1
        print("FALLO kanban", tid, p.stderr.strip()[:80])
print(f"kanban: {ok} actualizadas, {fail} fallos")
