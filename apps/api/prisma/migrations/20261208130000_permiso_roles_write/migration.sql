-- USR-03 · Administrar roles: el permiso nace solo en el Administrador.
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT "id", 'roles.write' FROM "roles" WHERE "code" = 'ADMINISTRATOR'
ON CONFLICT DO NOTHING;
