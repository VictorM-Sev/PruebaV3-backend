# -*- coding: utf-8 -*-
"""Crea los 53 tickets del backlog como issues en GitHub, con etiquetas."""
import csv
import json
import re
import subprocess
import time

REPO = "Ghellsing007/sigce-backend"
ROWS = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))


def slug(texto: str) -> str:
    t = texto.lower().strip()
    t = t.replace("á", "a").replace("é", "e").replace("í", "i").replace("ó", "o").replace("ú", "u")
    t = t.replace("ñ", "n")
    t = re.sub(r"[^a-z0-9]+", "-", t)
    return t.strip("-")


def gh(*args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise RuntimeError(f"gh {' '.join(args[:2])} → {r.stderr.strip()[:200]}")
    return r.stdout.strip()


# 1 · etiquetas
COLORES = {
    "persona": "1d4ed8",
    "area": "6b7280",
    "semana": "f97316",
}
etiquetas = []
for p in sorted({r["Responsable"] for r in ROWS}):
    etiquetas.append((f"persona:{slug(p)}", COLORES["persona"], f"Asignado a {p}"))
for a in sorted({r["Area"] for r in ROWS}):
    etiquetas.append((f"area:{slug(a)}", COLORES["area"], f"Área {a}"))
for s in sorted({r["Semana"] for r in ROWS}):
    etiquetas.append((f"semana:{s.lower()}", COLORES["semana"], f"Semana {s}"))

creadas = 0
for name, color, desc in etiquetas:
    try:
        gh("label", "create", name, "--repo", REPO, "--color", color, "--description", desc, "--force")
        creadas += 1
    except RuntimeError as e:
        print("label fallida:", name, e)

print(f"etiquetas listas: {creadas}")

# 2 · issues
mapa = []
for i, r in enumerate(ROWS, 1):
    titulo = f"[{r['ID']}] {r['Ticket']}"
    cuerpo = (
        f"**Responsable:** {r['Responsable']}\n"
        f"**Semana:** {r['Semana']}  ·  **Ventana:** {r['Inicio']} → {r['Fin']}  ·  **Horas:** {r['Horas']} h\n"
        f"**Revisor:** {r['Revisor']}\n"
        f"**Depende de:** {r['Depende de']}\n\n"
        f"### Criterio de aceptación\n{r['Criterio de aceptacion']}\n\n"
        f"---\n"
        f"Ticket del plan maestro: `docs/plan-maestro.md`  ·  backlog: `docs/backlog-sigce.csv`\n"
    )
    labels = [
        f"persona:{slug(r['Responsable'])}",
        f"area:{slug(r['Area'])}",
        f"semana:{r['Semana'].lower()}",
    ]
    args = ["issue", "create", "--repo", REPO, "--title", titulo, "--body", cuerpo]
    for lb in labels:
        args += ["--label", lb]

    try:
        url = gh(*args)
        numero = int(url.rstrip("/").split("/")[-1])
        mapa.append({"ID": r["ID"], "numero": numero, "url": url, "titulo": titulo})
        print(f"{i:02d}/53  #{numero}  {r['ID']}")
    except RuntimeError as e:
        print("FALLO issue", r["ID"], e)

    time.sleep(0.4)

with open("docs/issues-map.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["ID", "numero", "url", "titulo"])
    w.writeheader()
    w.writerows(mapa)

print(f"\ncreados {len(mapa)} de {len(ROWS)} issues")
