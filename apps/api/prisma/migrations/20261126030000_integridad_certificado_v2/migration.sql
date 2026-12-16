-- Corrige el índice de unicidad: con program_id NULL, PostgreSQL considera
-- distintos dos valores nulos y el duplicado se colaba.
-- Se normaliza el nulo con el UUID vacío para que la regla aplique siempre.

DROP INDEX IF EXISTS certificates_one_active_per_program;

CREATE UNIQUE INDEX certificates_one_active_per_program
  ON certificates (participant_id, COALESCE(program_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status IN ('ISSUED', 'AVAILABLE');
