# -*- coding: utf-8 -*-
"""Sincroniza los issues de GitHub con el reparto nuevo.

- reasigna etiquetas persona:* y reescribe el cuerpo segun el backlog actual
- cierra los tickets ya entregados o absorbidos
- crea los tickets que no existian (SUP-01 y los de frontend)
"""
import csv
import subprocess
import time

REPO = "Proyecto-Universitario/sigce-backend"
BACKLOG = list(csv.DictReader(open("docs/backlog-sigce.csv", encoding="utf-8")))
MAPA = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}


def gh(*args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise RuntimeError(f"{' '.join(args[:3])}: {r.stderr.strip()[:160]}")
    return r.stdout.strip()


def slug(t):
    return (t.lower().replace("á", "a").replace("é", "e").replace("í", "i")
            .replace("ó", "o").replace("ú", "u").replace("ñ", "n")
            .replace(" ", "-"))


# etiquetas nuevas
for name, color, desc in [
    ("persona:yaniel", "1d4ed8", "Asignado a Yaniel"),
    ("persona:oliver", "1d4ed8", "Asignado a Oliver (frontend)"),
    ("area:frontend", "6b7280", "Area Frontend"),
]:
    subprocess.run(["gh", "label", "create", name, "--repo", REPO, "--color", color,
                    "--description", desc, "--force"], capture_output=True, text=True)

cuerpo_de = lambda r: (
    f"**Responsable:** {r['Responsable']}\n"
    f"**Semana:** {r['Semana']}  ·  **Ventana:** {r['Inicio']} → {r['Fin']}  ·  **Horas:** {r['Horas']} h\n"
    f"**Revisor:** {r['Revisor']}\n"
    f"**Depende de:** {r['Depende de']}\n\n"
    f"### Criterio de aceptación\n{r['Criterio de aceptacion']}\n\n"
    f"---\nBacklog: `docs/backlog-sigce.csv`  ·  Plan: `docs/plan-maestro.md`\n"
)

actualizados = creados = cerrados = 0
nuevo_mapa = []

for r in BACKLOG:
    labels = [f"persona:{slug(r['Responsable'])}", f"area:{slug(r['Area'])}", f"semana:{r['Semana'].lower()}"]
    ent = MAPA.get(r["ID"])

    if ent:
        n = int(ent["numero"])
        try:
            actuales = gh("api", f"repos/{REPO}/issues/{n}", "--jq", "[.labels[].name] | join(\",\")").split(",")
        except RuntimeError:
            actuales = []
        persona_viejas = [x for x in actuales if x.startswith("persona:")]
        args = ["issue", "edit", str(n), "--repo", REPO]
        for lb in persona_viejas:
            if lb not in labels:
                args += ["--remove-label", lb]
        for lb in labels:
            if lb not in actuales:
                args += ["--add-label", lb]
        cuerpo_tmp = f"body-{r['ID']}.md"
        open(cuerpo_tmp, "w", encoding="utf-8").write(cuerpo_de(r))
        args += ["--body-file", cuerpo_tmp]
        try:
            gh(*args)
            actualizados += 1
            print(f"editado  #{n}  {r['ID']} -> {r['Responsable']}")
        except RuntimeError as e:
            print("FALLO editar", r["ID"], e)
        finally:
            import os
            os.remove(cuerpo_tmp)
        nuevo_mapa.append({"ID": r["ID"], "numero": n, "url": ent["url"], "titulo": ent["titulo"]})
    else:
        titulo = f"[{r['ID']}] {r['Ticket']}"
        cuerpo_tmp = f"body-{r['ID']}.md"
        open(cuerpo_tmp, "w", encoding="utf-8").write(cuerpo_de(r))
        args = ["issue", "create", "--repo", REPO, "--title", titulo, "--body-file", cuerpo_tmp]
        for lb in labels:
            args += ["--label", lb]
        try:
            url = gh(*args)
            n = int(url.rstrip("/").split("/")[-1])
            creados += 1
            print(f"creado   #{n}  {r['ID']}")
            nuevo_mapa.append({"ID": r["ID"], "numero": n, "url": url, "titulo": titulo})
        except RuntimeError as e:
            print("FALLO crear", r["ID"], e)
        finally:
            import os
            os.remove(cuerpo_tmp)

    time.sleep(0.35)

# cerrar lo que ya no esta en el backlog
ids_actuales = {r["ID"] for r in BACKLOG}
for tid, ent in MAPA.items():
    if tid in ids_actuales:
        continue
    n = int(ent["numero"])
    motivo = ("Entregado: el esqueleto de la API ya esta en el repositorio y responde /health y /ready."
              if tid.startswith("NEST") else
              "Entregado: el entorno Docker ya esta operativo (Postgres, S3 y Mailpit)."
              if tid.startswith("INF") else
              "Absorbido por SUP-01 (supervision y revision de PRs).")
    try:
        gh("issue", "close", str(n), "--repo", REPO, "--reason", "completed", "--comment", motivo)
        cerrados += 1
        print(f"cerrado  #{n}  {tid}")
    except RuntimeError as e:
        print("FALLO cerrar", tid, e)

with open("docs/issues-map.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["ID", "numero", "url", "titulo"])
    w.writeheader()
    w.writerows(nuevo_mapa)

print(f"\nactualizados={actualizados} creados={creados} cerrados={cerrados} mapa={len(nuevo_mapa)}")
