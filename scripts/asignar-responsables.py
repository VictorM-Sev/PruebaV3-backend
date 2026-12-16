# -*- coding: utf-8 -*-
"""Asigna cada issue a su responsable real en GitHub."""
import csv
import subprocess

REPO = "Proyecto-Universitario/sigce-backend"
HANDLE = {
    "Garving": "Ghellsing007",
    "Samuel": "SamuelSuriel",
    "Yaniel": "Yanmers",
    "Jordy": "202101220-arch",
    "Oliver": "OliverRD",
}

backlog = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}

ok = fallos = 0
for r in backlog:
    ent = mapa.get(r["ID"])
    handle = HANDLE.get(r["Responsable"])
    if not ent or not handle:
        continue
    p = subprocess.run(
        ["gh", "issue", "edit", ent["numero"], "--repo", REPO, "--add-assignee", handle],
        capture_output=True, text=True, encoding="utf-8")
    if p.returncode == 0:
        ok += 1
    else:
        fallos += 1
        print("FALLO", r["ID"], handle, p.stderr.strip()[:90])

print(f"asignados={ok} fallos={fallos}")
