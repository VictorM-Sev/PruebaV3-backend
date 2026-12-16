import csv
import re
import subprocess

ORG = "Proyecto-Universitario"

# equipo del CSV -> slug del team en GitHub
MAPEO = {
    "1. Liderazgo, arquitectura y seguridad": "liderazgo",
    "2. Frontend": "frontend",
    "3. Backend y base de datos": "backend",
    "4. QA y DevOps": "qa-devops",
    "5. Diseño UX-UI": "ux-ui",
    "7. Documentación": "documentacion",
}


def gh(*a):
    p = subprocess.run(["gh", *a], capture_output=True, text=True)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def limpiar_handle(campo):
    c = (campo or "").strip()
    if not c:
        return None
    m = re.search(r"github\.com/([A-Za-z0-9._-]+)", c)
    if m:
        return m.group(1)
    if re.fullmatch(r"[A-Za-z0-9._-]+", c):
        return c
    return None


# estado actual
_, out, _ = gh("api", f"orgs/{ORG}/members", "--jq", ".[].login")
activos = {x.lower() for x in out.split()}
_, out, _ = gh("api", f"orgs/{ORG}/invitations", "--jq", ".[].login")
pendientes = {x.lower() for x in out.split()}

filas = list(csv.DictReader(open("docs/organizacion.csv", encoding="utf-8")))
print(f"filas en la hoja: {len(filas)}\n")

sin_handle, ya_dentro, nuevos, errores = [], [], [], []
invitados_ahora = []

for f in filas:
    nombre = f["Integrante"].strip()
    handle = limpiar_handle(f["Usuario de GitHub"])
    equipo = MAPEO.get(f["Equipo"].strip())
    rol = "maintainer" if f["Rol"].strip().lower().startswith("l") else "member"

    if not handle:
        sin_handle.append((nombre, f["Equipo"].strip()))
        continue
    if handle.lower() in activos:
        ya_dentro.append((nombre, handle))
        continue

    c, o, e = gh("api", "-X", "PUT", f"orgs/{ORG}/teams/{equipo}/memberships/{handle}",
                 "-f", f"role={rol}")
    if c == 0:
        estado = "invitado" if handle.lower() not in pendientes else "ya estaba invitado, reasignado"
        nuevos.append((nombre, handle, equipo, estado))
        if handle.lower() not in pendientes:
            invitados_ahora.append(handle)
    else:
        errores.append((nombre, handle, e[:80]))

print("== SIN USUARIO DE GITHUB ==")
for n, e in sin_handle:
    print(f"  {n:42} {e}")
print("\n== YA ESTABAN DENTRO ==")
for n, h in ya_dentro:
    print(f"  {n:42} {h}")
print("\n== NUEVOS PROCESADOS ==")
for n, h, e, s in nuevos:
    print(f"  {n:42} {h:32} -> {e:14} {s}")
print("\n== ERRORES ==")
print("  ninguno" if not errores else "")
for n, h, err in errores:
    print(f"  {n:42} {h:32} {err}")
