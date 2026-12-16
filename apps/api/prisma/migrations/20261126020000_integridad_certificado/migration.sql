-- Reglas de integridad que Prisma no puede expresar en el schema.
-- Se aplican aquí para que la base las haga cumplir, no solo el código.

-- 1. Un solo certificado vigente por participante y programa.
--    Si se repite el curso, el anterior debe estar revocado antes de emitir el nuevo.
CREATE UNIQUE INDEX certificates_one_active_per_program
  ON certificates (participant_id, program_id)
  WHERE status IN ('ISSUED', 'AVAILABLE');

-- 2. Un certificado revocado obliga a explicar el motivo.
ALTER TABLE certificates
  ADD CONSTRAINT certificates_revoked_requires_reason
  CHECK (status <> 'REVOKED' OR revoke_reason IS NOT NULL);

-- 3. La fecha de caducidad no puede ser anterior a la emisión.
ALTER TABLE certificates
  ADD CONSTRAINT certificates_expiration_after_issue
  CHECK (expiration_date IS NULL OR expiration_date > issue_date);

-- 4. Un certificado emitido o publicado debe tener fecha de emisión.
ALTER TABLE certificates
  ADD CONSTRAINT certificates_issued_requires_date
  CHECK (status NOT IN ('ISSUED', 'AVAILABLE') OR issued_at IS NOT NULL);

-- 5. El folio se busca sin distinguir mayúsculas en el portal y en la verificación.
CREATE INDEX certificates_folio_lower ON certificates (lower(folio));

-- 6. La verificación pública se hace por token: índice ya único, se refuerza el tamaño.
ALTER TABLE certificates
  ADD CONSTRAINT certificates_verification_token_length
  CHECK (char_length(verification_token) >= 32);
