# Infraestructura local

Servicios para desarrollo. **Docker no está instalado en el host de trabajo actual**, así que hay dos caminos:

## Opción A · Con Docker (recomendado en el VPS o en tu máquina)

```bash
cd infra
cp .env.example .env
docker compose up -d postgres s3 mailpit     # solo servicios de apoyo
# o todo, incluida la API:  docker compose up -d --build   (guía completa: ../DOCKER.md)
```

- PostgreSQL: `localhost:5432` (usuario/clave `sigce`)
- Almacenamiento S3: `localhost:8333`
- Mailpit (correo de pruebas): `localhost:1025`, interfaz `localhost:8025`

Crear el bucket la primera vez:

```bash
curl -X PUT http://localhost:8333/sigce
```

> **Por qué SeaweedFS y no MinIO:** MinIO retiró sus imágenes públicas de Docker Hub y de quay.io (`pull access denied` y `401 UNAUTHORIZED`). SeaweedFS es compatible con S3, tiene imagen pública y pesa menos. La API no cambia: habla S3 igual.

API en contenedor (perfil completo):

```bash
docker compose up -d --build      # la API ya arranca por defecto (ver ../DOCKER.md)
```

## Docker dentro de WSL (así está montado en el host de trabajo)

Docker Engine y Compose se instalaron **dentro de Ubuntu-24.04**, no en Windows. No hay Docker Desktop.

```bash
# arrancar el motor (systemd lo deja habilitado)
wsl -d Ubuntu-24.04 -u root -- bash -c "systemctl start docker"

# comprobar
wsl -d Ubuntu-24.04 -u root -- docker ps
```

Los puertos publicados quedan accesibles desde Windows en `localhost`, porque WSL2 los redirige.

## Opción B · PostgreSQL en WSL (probada en este host)

Si no hay Docker pero sí WSL2 con Ubuntu, esta es la vía más rápida. Se instala dentro de la distro, no en Windows:

```bash
wsl -d Ubuntu-24.04 -u root -- bash -c "
  apt-get update -qq && apt-get install -y postgresql postgresql-contrib
  service postgresql start
  su postgres -c \"createuser -s sigce\"
  su postgres -c \"psql -c \\\"ALTER USER sigce WITH PASSWORD 'sigce';\\\"\"
  su postgres -c \"createdb -O sigce sigce\"
"
```

Para que Windows pueda conectarse hay que escuchar en todas las interfaces y permitir la subred de WSL:

```bash
wsl -d Ubuntu-24.04 -u root -- bash -c "
  echo \"listen_addresses = '*'\" >> /etc/postgresql/16/main/postgresql.conf
  echo 'host all all 0.0.0.0/0 scram-sha-256' >> /etc/postgresql/16/main/pg_hba.conf
  service postgresql restart
"
```

`DATABASE_URL="postgresql://sigce:sigce@127.0.0.1:5432/sigce?schema=public"`

**Importante:** WSL apaga la distro cuando no hay procesos. Mantenla viva mientras trabajas:

```bash
wsl -d Ubuntu-24.04 -u root -- bash -c "service postgresql start; sleep infinity"
```

> Probado en este host: migraciones aplicadas y reglas de integridad verificadas con PostgreSQL 16.15.

## Opción C · PostgreSQL gestionado

Neon, Supabase, Railway o el servidor de Dokploy. Apunta `DATABASE_URL` a esa instancia. Es la opción para el equipo: nadie instala nada y todos ven la misma base de staging.

## Variables

`infra/.env` es solo para los contenedores. `apps/api/.env` es para la API y se copia de `apps/api/.env.example`.

## Respaldos

Respaldo diario de PostgreSQL a un S3 externo, con 30 días de retención. Puesta en marcha y restauración: [runbook-restauracion.md](runbook-restauracion.md).

