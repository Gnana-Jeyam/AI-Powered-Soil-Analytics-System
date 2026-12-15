ALTER TABLE soil_records
  ADD COLUMN IF NOT EXISTS visible_deficiency_prediction VARCHAR(80),
  ADD COLUMN IF NOT EXISTS visible_deficiency_confidence DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS hybrid_prediction VARCHAR(120),
  ADD COLUMN IF NOT EXISTS hybrid_confidence DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS deficiency_label_provenance VARCHAR(64);
