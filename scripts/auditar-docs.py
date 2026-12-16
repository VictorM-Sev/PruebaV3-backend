import json
import re
import subprocess
from collections import Counter

ORG = "Proyecto-Universitario"
R = f"{ORG}/sigce-backend"

DOCS = {
    "adr-0001": (r"\bADR\b(?! de datos)(?! del monorepo)|0001-stack|stack y arquitectura|ADR de stack", "docs/adr/0001-stack.md"),
    "adr-0002": (r"0002-monorepo|ADR del monorepo", "docs/adr/0002-monorepo.md"),
    "adr-0003": (r"0003-datos|ADR de datos|ADR 0003", "docs/adr/0003-datos-sin-firebase.md"),
    "openapi": (r"openapi\.ya?ml|contrato de la API|contrato API|el contrato\b", "packages/contracts/openapi.yaml"),
    "schema": (r"schema\.prisma|esquema Prisma|esquema de la base", "apps/api/prisma/schema.prisma"),
    "seed": (r"seed\.js|datos de prueba|datos ficticios", "apps/api/prisma/seed.js"),
    "plan": (r"plan maestro|plan-maestro", "docs/plan-maestro.md"),
    "backlog": (r"backlog", "docs/backlog-sigce.csv"),
    "calendario": (r"anexo-calendario|calendario por persona", "docs/anexo-calendario.md"),
    "guia": (r"GUIA-EQUIPO|guia del equipo|guía del equipo", "docs/GUIA-EQUIPO.md"),
    "informe": (r"informe-equipo|informe para el equipo", "docs/informe-equipo.md"),
    "compose": (r"docker-compose|compose\.yml", "infra/docker-compose.yml"),
    "infra-readme": (r"infra/README", "infra/README.md"),
    "migraciones": (r"migrations/|migraciones de catalogos", "apps/api/prisma/migrations/"),
}


def gh(*a):
    p = subprocess.run(["gh", *a], capture_output=True, text=True)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


c, out, e = gh("issue", "list", "--repo", R, "--state", "open", "--limit", "60",
               "--json", "number,title,body")
issues = json.loads(out)
print(f"issues abiertos: {len(issues)}\n")

con_mencion = []
sin_mencion = []
for it in issues:
    texto = f"{it['title']}\n{it['body'] or ''}"
    hallados = []
    for clave, (patron, ruta) in DOCS.items():
        if re.search(patron, texto, re.I):
            # la ruta ya aparece escrita junto a la mencion?
            tiene_ruta = ruta in texto
            hallados.append((clave, ruta, tiene_ruta))
    if hallados:
        con_mencion.append((it["number"], it["title"][:52], hallados))
    else:
        sin_mencion.append((it["number"], it["title"][:52]))

print(f"con menciones a documentos: {len(con_mencion)}")
print(f"sin menciones: {len(sin_mencion)}\n")

faltan = 0
for num, titulo, hallados in con_mencion:
    problemas = [f"{c} -> {r}" for c, r, ok in hallados if not ok]
    if problemas:
        faltan += 1
        print(f"#{num} {titulo}")
        for p in problemas:
            print(f"    falta ruta: {p}")

print(f"\ntickets con al menos una ruta faltante: {faltan}")
print("\n--- tickets sin ninguna mencion (no necesitan nada) ---")
for n, t in sin_mencion[:8]:
    print(f"  #{n} {t}")
