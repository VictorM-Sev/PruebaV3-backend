-- SET-01 · Datos de la institución: leer y editar nacen solo en el Administrador.
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT "id", p."permission"
FROM "roles", (VALUES ('institution.read'), ('institution.write')) AS p("permission")
WHERE "code" = 'ADMINISTRATOR'
ON CONFLICT DO NOTHING;
