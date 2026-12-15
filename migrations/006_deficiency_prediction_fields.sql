ALTER TABLE soil_records
  ADD COLUMN IF NOT EXISTS soil_type VARCHAR(64),
  ADD COLUMN IF NOT EXISTS deficiency_prediction_type VARCHAR(32),
  ADD COLUMN IF NOT EXISTS deficiency_confidence DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS deficiency_model_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS individual_nutrient_predictions JSONB;

UPDATE soil_records
SET deficiency_prediction_type = CASE
      WHEN ml_deficiency_prediction IS NOT NULL THEN 'machine_learning'
      ELSE 'rule_based'
    END,
    deficiency_model_name = COALESCE(ml_deficiency_method, deficiency_screening_method, 'preliminary-rule-screen-v1')
WHERE deficiency_prediction_type IS NULL;

ALTER TABLE soil_records
  ADD CONSTRAINT soil_records_deficiency_prediction_type_check CHECK (
    deficiency_prediction_type IS NULL
    OR deficiency_prediction_type IN ('machine_learning', 'rule_based')
  ),
  ADD CONSTRAINT soil_records_deficiency_confidence_range CHECK (
    deficiency_confidence IS NULL OR deficiency_confidence BETWEEN 0 AND 1
  );
