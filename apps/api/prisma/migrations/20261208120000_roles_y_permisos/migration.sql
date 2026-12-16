-- USR-02 · Los roles y sus permisos viven en la base.
--
-- Regla 1 · Nadie pierde su rol: los códigos actuales se conservan, solo cambia el tipo de la columna.
-- Regla 2 · Los 5 roles actuales quedan con los mismos permisos que tenían en el código
--           (copia en prisma/default-roles.json). Sin esto, todos los usuarios recibirían 403.

-- AlterTable: de enum a texto, conservando los valores
ALTER TABLE "roles" ALTER COLUMN "code" TYPE VARCHAR(40) USING "code"::text;

-- DropEnum
DROP TYPE "RoleCode";

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission" VARCHAR(64) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission")
);

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Roles de partida. Si ya existen, conservan id y estado; el nombre pasa a ser la
-- etiqueta en español que antes estaba escrita en el código.
INSERT INTO "roles" ("id", "code", "name", "description", "updated_at") VALUES
  (gen_random_uuid(), 'ADMINISTRATOR', 'Administrador', 'Administra usuarios, roles, catálogos y ajustes de la institución.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'COORDINATOR', 'Coordinador', 'Gestiona certificados, participantes, programas y plantillas.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'VERIFIER', 'Verificador', 'Revisa los certificados y consulta los participantes.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'SIGNER', 'Firmante', 'Consulta certificados y gestiona las solicitudes de firma.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'PARTICIPANT', 'Participante', 'Consulta y descarga sus propios certificados.', CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO UPDATE
  SET "name" = EXCLUDED."name", "description" = COALESCE("roles"."description", EXCLUDED."description");

INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r."id", p.permission
FROM (
SELECT 'ADMINISTRATOR' AS code, unnest(ARRAY[
    'view.dashboard', 'view.certificates', 'view.certificate-creation', 'view.qr-validation', 'view.certificate-statuses',
    'view.signatures', 'view.participants', 'view.templates', 'view.reports', 'view.programs',
    'view.data-integrity', 'view.campuses', 'view.areas', 'view.certificate-types', 'view.users',
    'view.roles', 'view.signers', 'view.institution', 'users.read', 'users.write',
    'roles.read', 'certificates.read', 'certificates.write', 'reports.read', 'templates.read',
    'templates.write', 'signers.read', 'signers.write', 'media.read', 'media.write'
  ]) AS permission
UNION ALL
SELECT 'COORDINATOR' AS code, unnest(ARRAY[
    'view.dashboard', 'view.certificates', 'view.certificate-creation', 'view.qr-validation', 'view.certificate-statuses',
    'view.participants', 'view.templates', 'view.reports', 'view.programs', 'users.read',
    'users.write', 'roles.read', 'certificates.read', 'certificates.write', 'reports.read',
    'templates.read', 'templates.write', 'signers.read', 'media.read', 'media.write'
  ]) AS permission
UNION ALL
SELECT 'VERIFIER' AS code, unnest(ARRAY[
    'view.dashboard', 'view.certificates', 'view.certificate-creation', 'view.qr-validation', 'view.participants',
    'certificates.read', 'reports.read'
  ]) AS permission
UNION ALL
SELECT 'SIGNER' AS code, unnest(ARRAY[
    'view.dashboard', 'view.certificates', 'view.certificate-creation', 'view.qr-validation', 'view.signatures',
    'certificates.read', 'certificates.sign', 'signers.read', 'signers.write', 'media.read',
    'media.write'
  ]) AS permission
UNION ALL
SELECT 'PARTICIPANT' AS code, unnest(ARRAY[
    'view.portal'
  ]) AS permission
) p
JOIN "roles" r ON r."code" = p.code;
