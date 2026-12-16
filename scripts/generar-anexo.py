# -*- coding: utf-8 -*-
"""Regenera el anexo de calendario por persona desde el backlog actual."""
import csv
from collections import defaultdict

rows = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
people = ["Garving", "Samuel", "Yaniel", "Jordy", "Oliver"]
orden = {p: i for i, p in enumerate(people)}
rows.sort(key=lambda r: (orden.get(r["Responsable"], 9), r["Inicio"]))

out = ["# Anexo · Calendario por persona", "",
       "Generado desde `backlog-sigce.csv`. Cada fila es un ticket con su ventana real de trabajo.",
       "**Revisor** es quien firma la aceptación; **Depende de** marca el bloqueo.", ""]

tot = defaultdict(float)
for p in people:
    mine = [r for r in rows if r["Responsable"] == p]
    if not mine:
        continue
    horas = sum(float(r["Horas"]) for r in mine)
    tot[p] = horas
    out.append(f"## {p} · {len(mine)} tickets · {horas:.0f} h")
    out.append("")
    out.append("| ID | Ticket | Desde | Hasta | Horas | Revisor | Depende de |")
    out.append("|---|---|---|---|---|---|---|")
    for r in mine:
        out.append(f"| {r['ID']} | {r['Ticket']} | {r['Inicio']} | {r['Fin']} | {r['Horas']} | {r['Revisor']} | {r['Depende de']} |")
    out.append("")

out.append("## Totales")
out.append("")
out.append("| Persona | Horas | Tickets |")
out.append("|---|---|---|")
for p in people:
    out.append(f"| {p} | {tot[p]:.0f} | {len([r for r in rows if r['Responsable'] == p])} |")
out.append(f"| **Total** | **{sum(tot.values()):.0f}** | **{len(rows)}** |")

open("docs/anexo-calendario.md", "w", encoding="utf-8").write("\n".join(out))
print("anexo regenerado:", len(rows), "tickets,", sum(tot.values()), "h")
