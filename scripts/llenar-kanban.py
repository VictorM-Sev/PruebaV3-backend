# -*- coding: utf-8 -*-
"""Llena el tablero kanban de Hermes con los tickets del backlog y enlaza cada uno con su issue de GitHub."""
import csv
import subprocess

BOARD = "sigce"
WORKSPACE = "dir:C:/devs/sigce-backend"
PRIO = {"S1": 7, "S2": 6, "S3": 5, "S4": 4, "S5": 3, "S6": 2, "S7": 1}

backlog = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}

creadas = fallidas = 0
for r in backlog:
    issue = mapa.get(r["ID"], {})
    enlace = issue.get("url", "")
    cuerpo = (
        f"**Responsable:** {r['Responsable']}\n"
        f"**Semana:** {r['Semana']} ({r['Fechas']})  ·  {r['Inicio']} → {r['Fin']}  ·  {r['Horas']} h\n"
        f"**Revisor:** {r['Revisor']}\n"
        f"**Depende de:** {r['Depende de']}\n\n"
        f"Criterio de aceptación: {r['Criterio de aceptacion']}\n\n"
        f"GitHub: {enlace}\n"
    )
    args = [
        "hermes", "kanban", "--board", BOARD, "create",
        f"[{r['ID']}] {r['Ticket']}",
        "--assignee", r["Responsable"].lower(),
        "--body", cuerpo,
        "--priority", str(PRIO.get(r["Semana"], 1)),
        "--workspace", WORKSPACE,
        "--idempotency-key", f"sigce-{r['ID']}",
    ]
    out = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
    if out.returncode == 0:
        creadas += 1
        print(f"{creadas:02d}  {r['ID']}  {r['Responsable']}")
    else:
        fallidas += 1
        print("FALLO", r["ID"], out.stderr.strip()[:120])

print(f"\ncreadas={creadas} fallidas={fallidas} total_backlog={len(backlog)}")
