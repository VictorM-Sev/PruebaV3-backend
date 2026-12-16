import json
import re
import subprocess

ORG = "Proyecto-Universitario"
R = f"{ORG}/sigce-backend"
BASE = "https://github.com/Proyecto-Universitario/sigce-backend/blob/develop/"

# documento -> (patron de mencion, ruta, titulo, enlace)
DOCS = [
    ("contrato", r"contrato de la API|contrato API|el contrato\b|openapi\.ya?ml",
     "packages/contracts/openapi.yaml", "Contrato de la API (OpenAPI)", True),
    ("esquema", r"esquema Prisma|schema\.prisma|el esquema de la base",
     "apps/api/prisma/schema.prisma", "Esquema de la base de datos", True),
    ("migraciones", r"migrations/|migraciones de catalogos|migraciones",
     "apps/api/prisma/migrations/", "Migraciones", True),
    ("seed", r"seed\.js|datos de prueba|datos ficticios",
     "apps/api/prisma/seed.js", "Datos de prueba (seed)", True),
    ("plan", r"plan maestro|plan-maestro",
     "docs/plan-maestro.md", "Plan maestro", True),
    ("backlog", r"backlog", "docs/backlog-sigce.csv", "Backlog de tickets", True),
    ("calendario", r"anexo-calendario|calendario por persona",
     "docs/anexo-calendario.md", "Calendario por persona", True),
    ("guia", r"GUIA-EQUIPO|guía del equipo|guia del equipo",
     "docs/GUIA-EQUIPO.md", "Guía del equipo", True),
    ("informe", r"informe-equipo|informe para el equipo",
     "docs/informe-equipo.md", "Informe del equipo", True),
    ("adr", r"\bADR\b|000[123]-", "docs/adr/", "Decisiones de arquitectura (ADR)", True),
    ("compose", r"docker-compose|compose\.yml",
     "infra/docker-compose.yml", "Entorno local (Docker)", True),
]

# sustituciones en linea: primera mencion -> mencion con ruta
INLINE = [
    (r"(?<!`)\bel contrato\b(?!.*?`packages/)",
     "el contrato (`packages/contracts/openapi.yaml`)"),
    (r"\bcontrato de la API\b(?!.*?`packages/)",
     "contrato de la API (`packages/contracts/openapi.yaml`)"),
    (r"(?<!`)\besquema Prisma\b(?!.*?`apps/)",
     "esquema Prisma (`apps/api/prisma/schema.prisma`)"),
    (r"(?<!`)\bdatos de prueba\b(?!.*?`apps/)",
     "datos de prueba (`apps/api/prisma/seed.js`)"),
    (r"(?<!`)\bplan maestro\b(?!.*?`docs/)",
     "plan maestro (`docs/plan-maestro.md`)"),
]

MARCA = "## Dónde está cada cosa"


def gh(*a):
    p = subprocess.run(["gh", *a], capture_output=True, text=True)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


c, out, e = gh("issue", "list", "--repo", R, "--state", "open", "--limit", "60",
               "--json", "number,title,body")
issues = json.loads(out)

cambiados = 0
for it in issues:
    body = it["body"] or ""
    if MARCA in body:
        continue
    original = body

    # 1 · rutas en linea
    for patron, reemplazo in INLINE:
        body = re.sub(patron, reemplazo, body, count=1, flags=re.I)

    # 2 · tabla al final con los documentos que menciona este ticket
    detectados = []
    texto = f"{it['title']}\n{body}"
    for clave, patron, ruta, titulo, _ in DOCS:
        if re.search(patron, texto, re.I):
            detectados.append((titulo, ruta))
    # siempre incluir guia y contrato como referencia base
    base = [("Guía del equipo", "docs/GUIA-EQUIPO.md"),
            ("Contrato de la API (OpenAPI)", "packages/contracts/openapi.yaml")]
    vistos = {r for _, r in detectados}
    for t, r in base:
        if r not in vistos:
            detectados.append((t, r))
            vistos.add(r)

    tabla = [f"\n\n---\n\n{MARCA}\n",
             "| Documento | Ruta en el repositorio |", "|---|---|"]
    for titulo, ruta in detectados:
        tabla.append(f"| {titulo} | [`{ruta}`]({BASE}{ruta}) |")
    body = body.rstrip() + "\n" + "\n".join(tabla) + "\n"

    if body != original:
        c, o, e2 = gh("issue", "edit", str(it["number"]), "--repo", R, "--body", body)
        if c == 0:
            cambiados += 1
            print(f"#{it['number']} actualizado ({len(detectados)} documentos)")
        else:
            print(f"#{it['number']} ERROR {e2[:70]}")

print(f"\nactualizados: {cambiados} de {len(issues)}")
