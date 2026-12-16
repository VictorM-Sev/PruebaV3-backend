-- DB-06 · Tabla de archivos (Media) y campos que faltan a plantillas y firmantes.
-- Contrato de referencia: packages/contracts/openapi.yaml v0.2.0 (Media, Signer, Template).
--
-- Regla 1 · La base guarda solo la REFERENCIA al archivo (`storage_key`), nunca los bytes.
--           El contenido vive en S3 y se sirve con un enlace temporal firmado.
-- Regla 2 · No se pierde nada: los renombrados usan RENAME COLUMN y los booleanos se
--           convierten a enum copiando su valor en un UPDATE previo.

-- CreateEnum
CREATE TYPE "MediaUsage" AS ENUM ('BACKGROUND', 'SIGNATURE', 'SEAL', 'LOGO', 'OTHER');

-- CreateEnum
CREATE TYPE "TemplateStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SignerStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- ── Archivos ────────────────────────────────────────────────────────────────
CREATE TABLE "media" (
    "id" UUID NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "content_type" VARCHAR(80) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64),
    "storage_key" VARCHAR(512) NOT NULL,
    "usage" "MediaUsage" NOT NULL,
    "uploaded_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "media_storage_key_key" ON "media"("storage_key");
CREATE INDEX "media_usage_created_at_idx" ON "media"("usage", "created_at");
CREATE INDEX "media_sha256_idx" ON "media"("sha256");

-- Solo las referencias se guardan, pero las referencias tienen que ser válidas:
-- un archivo de 0 bytes, un tipo que el contrato no acepta o una clave vacía
-- rompen la descarga firmada. Se rechazan en la base, no solo en el código.
ALTER TABLE "media"
  ADD CONSTRAINT "media_size_bytes_positivo"   CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "media_size_bytes_max_5mb"    CHECK ("size_bytes" <= 5242880),
  ADD CONSTRAINT "media_storage_key_no_vacia"  CHECK (char_length("storage_key") > 0),
  ADD CONSTRAINT "media_content_type_permitido" CHECK ("content_type" IN ('image/png', 'image/jpeg', 'image/svg+xml'));

ALTER TABLE "media" ADD CONSTRAINT "media_uploaded_by_fkey"
  FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Firmantes: alinear con SignerInput del contrato ─────────────────────────
-- name → fullName, title → position, department → institution.
ALTER TABLE "signers" RENAME COLUMN "name" TO "full_name";
ALTER TABLE "signers" RENAME COLUMN "title" TO "position";
ALTER TABLE "signers" RENAME COLUMN "department" TO "institution";

-- isActive (booleano) → status (ACTIVE | INACTIVE), conservando el valor.
ALTER TABLE "signers" ADD COLUMN "status" "SignerStatus" NOT NULL DEFAULT 'ACTIVE';
UPDATE "signers" SET "status" = CASE WHEN "is_active" THEN 'ACTIVE'::"SignerStatus" ELSE 'INACTIVE'::"SignerStatus" END;
ALTER TABLE "signers" DROP COLUMN "is_active";

ALTER TABLE "signers"
  ADD COLUMN "signature_media_id" UUID,
  ADD COLUMN "user_id" UUID;

CREATE UNIQUE INDEX "signers_user_id_key" ON "signers"("user_id");
CREATE INDEX "signers_status_idx" ON "signers"("status");

ALTER TABLE "signers" ADD CONSTRAINT "signers_signature_media_id_fkey"
  FOREIGN KEY ("signature_media_id") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "signers" ADD CONSTRAINT "signers_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Plantillas: alinear con TemplateInput del contrato ──────────────────────
DROP INDEX "certificate_templates_is_active_updated_at_idx";
DROP INDEX "certificate_templates_type_is_active_idx";

-- isActive (booleano) → status (DRAFT | ACTIVE | ARCHIVED), conservando el valor.
ALTER TABLE "certificate_templates" ADD COLUMN "status" "TemplateStatus" NOT NULL DEFAULT 'DRAFT';
UPDATE "certificate_templates"
   SET "status" = CASE WHEN "is_active" THEN 'ACTIVE'::"TemplateStatus" ELSE 'ARCHIVED'::"TemplateStatus" END;
ALTER TABLE "certificate_templates" DROP COLUMN "is_active";

-- Lienzo: tamaño en px y fondo; `elements` guarda la lista TemplateElement del contrato.
ALTER TABLE "certificate_templates"
  ADD COLUMN "background_media_id" UUID,
  ADD COLUMN "elements" JSONB,
  ADD COLUMN "width" INTEGER NOT NULL DEFAULT 1123,
  ADD COLUMN "height" INTEGER NOT NULL DEFAULT 794;

-- El contrato permite descripciones de 500 caracteres y las plantillas nuevas
-- usan `elements`, así que el HTML de la v0.1 deja de ser obligatorio.
ALTER TABLE "certificate_templates"
  ALTER COLUMN "description" SET DATA TYPE VARCHAR(500),
  ALTER COLUMN "html_content" DROP NOT NULL,
  ALTER COLUMN "css_styles" DROP NOT NULL;

ALTER TABLE "certificate_templates"
  ADD CONSTRAINT "certificate_templates_dimensiones_positivas" CHECK ("width" > 0 AND "height" > 0);

CREATE INDEX "certificate_templates_status_updated_at_idx" ON "certificate_templates"("status", "updated_at");
CREATE INDEX "certificate_templates_type_status_idx" ON "certificate_templates"("type", "status");

-- Borrado protegido: un fondo en uso no se puede borrar (409 MEDIA_IN_USE en MED-01).
ALTER TABLE "certificate_templates" ADD CONSTRAINT "certificate_templates_background_media_id_fkey"
  FOREIGN KEY ("background_media_id") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Qué firmantes lleva cada plantilla y en qué orden se firma.
CREATE TABLE "template_signers" (
    "template_id" UUID NOT NULL,
    "signer_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "template_signers_pkey" PRIMARY KEY ("template_id","signer_id")
);

CREATE INDEX "template_signers_signer_id_idx" ON "template_signers"("signer_id");

ALTER TABLE "template_signers" ADD CONSTRAINT "template_signers_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "certificate_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "template_signers" ADD CONSTRAINT "template_signers_signer_id_fkey"
  FOREIGN KEY ("signer_id") REFERENCES "signers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
