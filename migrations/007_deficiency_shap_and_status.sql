ALTER TABLE soil_records
  ADD COLUMN IF NOT EXISTS deficiency_evaluation_status VARCHAR(64),
  ADD COLUMN IF NOT EXISTS shap_explanation JSONB;

UPDATE soil_records
SET deficiency_evaluation_status = COALESCE(
  deficiency_evaluation_status,
  CASE
    WHEN deficiency_prediction_type = 'machine_learning' THEN 'evaluated_on_held_out_test'
    ELSE 'dataset_unavailable_or_invalid'
  END
)
WHERE deficiency_evaluation_status IS NULL;
