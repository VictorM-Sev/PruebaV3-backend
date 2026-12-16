# -*- coding: utf-8 -*-
"""Cierra la ampliacion en los tres tableros: kanban, hitos y Project."""
import csv
import json
import os
import subprocess
import sys

sys.path.insert(0, "scripts")
import cuerpos  # noqa: E402

REPO = "Proyecto-Universitario/sigce-backend"
BOARD = "sigce"
HITO = {
    "S1": "S1 · 24-27 nov", "S2": "S2 · 30 nov-4 dic", "S3": "S3 · 7-11 dic",
    "S4": "S4 · 14-18 dic", "S5": "S5 · 21-24 dic", "S6": "S6 · 28-31 dic",
    "S7": "S7 · 4-7 ene", "S8": "S8 · 8-16 ene",
}

backlog = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")


# ---------- 1. kanban: crear las tarjetas que faltan ----------
tareas = json.loads(run(["hermes", "kanban", "--board", BOARD, "list", "--json"]).stdout)
existentes = {t["title"][1:t["title"].index("]")] for t in tareas if t["title"].startswith("[")}
creadas = 0
for f in backlog:
    if f["ID"] in existentes:
        continue
    texto = cuerpos.cuerpo(f)
    enlace = mapa.get(f["ID"], {}).get("url")
    if enlace:
        texto += f"\nGitHub: {enlace}\n"
    tmp = f"k-{f['ID']}.md"
    open(tmp, "w", encoding="utf-8").write(texto)
    p = run(["hermes", "kanban", "--board", BOARD, "create", f"[{f['ID']}] {f['Ticket']}", "--body-file", tmp])
    os.remove(tmp)
    if p.returncode == 0:
        creadas += 1
    else:
        print("FALLO kanban", f["ID"], p.stderr.strip()[:80])
print(f"kanban: {creadas} tarjetas creadas · total {len(existentes) + creadas}")

# ---------- 2. hitos ----------
ok = fail = 0
for f in backlog:
    ent = mapa.get(f["ID"])
    if not ent:
        continue
    p = run(["gh", "issue", "edit", ent["numero"], "--repo", REPO, "--milestone", HITO[f["Semana"]]])
    ok += p.returncode == 0
    fail += p.returncode != 0
    if p.returncode != 0:
        print("FALLO hito", f["ID"], p.stderr.strip()[:80])
print(f"hitos: {ok} asignados, {fail} fallos")

# ---------- 3. project ----------
nuevos = ["DB-06", "AUTH-05", "TPL-01", "TPL-02", "SGN-01", "MED-01", "RPT-01",
          "USR-01", "FE-05", "FE-06", "FE-07", "FE-08"]
add = dup = 0
for tid in nuevos:
    url = mapa.get(tid, {}).get("url")
    if not url:
        continue
    p = run(["gh", "project", "item-add", "2", "--owner", "Proyecto-Universitario", "--url", url])
    if p.returncode == 0:
        add += 1
    elif "already" in (p.stderr + p.stdout).lower():
        dup += 1
    else:
        print("FALLO project", tid, p.stderr.strip()[:80])
print(f"project: {add} anadidos, {dup} ya estaban")
