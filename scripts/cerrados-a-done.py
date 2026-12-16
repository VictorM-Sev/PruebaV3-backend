# -*- coding: utf-8 -*-
"""Añade al tablero los issues ya cerrados y los marca como Done."""
import json
import subprocess

OWNER = "Proyecto-Universitario"
PROJECT = "2"
REPO = "Proyecto-Universitario/sigce-backend"


def run(*args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[:200])
    return r.stdout.strip()


project_id = json.loads(run("project", "view", PROJECT, "--owner", OWNER, "--format", "json"))["id"]
campos = json.loads(run("project", "field-list", PROJECT, "--owner", OWNER, "--format", "json"))
status = next(f for f in campos["fields"] if f["name"] == "Status")
field_id = status["id"]
done_id = next(o["id"] for o in status["options"] if o["name"] == "Done")

cerrados = json.loads(run("issue", "list", "--repo", REPO, "--state", "closed",
                          "--limit", "100", "--json", "number,title,url"))
print(f"cerrados en el repo: {len(cerrados)}")

añadidos = movidos = 0
for i in cerrados:
    try:
        run("project", "item-add", PROJECT, "--owner", OWNER, "--url", i["url"])
        añadidos += 1
        print(f"  añadido #{i['number']} {i['title'][:45]}")
    except RuntimeError as e:
        if "already" not in str(e).lower():
            print("  aviso", i["number"], str(e)[:90])

items = json.loads(run("project", "item-list", PROJECT, "--owner", OWNER,
                       "--format", "json", "--limit", "200"))["items"]
objetivo = {i["number"] for i in cerrados}
for it in items:
    c = it.get("content") or {}
    if c.get("number") in objetivo and it.get("status") != "Done":
        try:
            run("project", "item-edit", "--id", it["id"], "--project-id", project_id,
                "--field-id", field_id, "--single-select-option-id", done_id)
            movidos += 1
        except RuntimeError as e:
            print("FALLO", c.get("number"), e)

print(f"\nañadidos={añadidos} movidos_a_done={movidos}")
