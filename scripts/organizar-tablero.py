# -*- coding: utf-8 -*-
"""Organiza el tablero de GitHub segun el estado real del trabajo.

- issues cerrados            -> Done
- entregados sin aprobacion  -> In review
- en marcha esta semana      -> In progress
- el resto                   -> se deja como esta
"""
import csv
import json
import subprocess

OWNER = "Proyecto-Universitario"
PROJECT = "2"
REPO = "Proyecto-Universitario/sigce-backend"

EN_REVISION = {"ARQ-01", "DB-01", "API-01"}
EN_CURSO = {"DB-02", "DAT-01", "DOC-01", "LEC-01", "LEC-02", "LEC-03"}


def run(*args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[:200])
    return r.stdout.strip()


project = json.loads(run("project", "view", PROJECT, "--owner", OWNER, "--format", "json"))
project_id = project["id"]

campos = json.loads(run("project", "field-list", PROJECT, "--owner", OWNER, "--format", "json"))
status_field = next(f for f in campos["fields"] if f["name"] == "Status")
field_id = status_field["id"]
opciones = {o["name"]: o["id"] for o in status_field["options"]}

items = json.loads(run("project", "item-list", PROJECT, "--owner", OWNER,
                       "--format", "json", "--limit", "200"))["items"]
print(f"items en el tablero: {len(items)}")

mapa = {r["ID"]: r for r in csv.DictReader(open("docs/issues-map.csv", encoding="utf-8"))}
numero_a_id = {int(v["numero"]): k for k, v in mapa.items()}

cerrados = set()
for linea in run("issue", "list", "--repo", REPO, "--state", "closed",
                 "--limit", "100", "--json", "number").split("\n"):
    pass
cerrados = {i["number"] for i in json.loads(run("issue", "list", "--repo", REPO, "--state", "closed",
                                                "--limit", "100", "--json", "number"))}

plan = {}
for it in items:
    contenido = it.get("content") or {}
    num = contenido.get("number")
    if not num:
        continue
    tid = numero_a_id.get(num)
    if num in cerrados:
        plan[num] = "Done"
    elif tid in EN_REVISION:
        plan[num] = "In review"
    elif tid in EN_CURSO:
        plan[num] = "In progress"

cambios = 0
for it in items:
    contenido = it.get("content") or {}
    num = contenido.get("number")
    destino = plan.get(num)
    actual = it.get("status")
    if not destino or destino == actual:
        continue
    try:
        run("project", "item-edit", "--id", it["id"], "--project-id", project_id,
            "--field-id", field_id, "--single-select-option-id", opciones[destino])
        cambios += 1
        print(f"  #{num} {contenido.get('title','')[:42]:42s} {actual or '-'} -> {destino}")
    except RuntimeError as e:
        print("FALLO", num, e)

print(f"\nmovidos: {cambios} | cerrados: {len(cerrados)} | revisión: {len(EN_REVISION)} | en curso: {len(EN_CURSO)}")
