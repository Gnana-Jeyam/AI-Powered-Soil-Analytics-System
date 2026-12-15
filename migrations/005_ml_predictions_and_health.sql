ALTER TABLE soil_records
  ADD COLUMN sample_id VARCHAR(64),
  ADD COLUMN image_storage_path TEXT,
  ADD COLUMN ec DOUBLE PRECISION,
  ADD COLUMN soil_type_prediction VARCHAR(64),
  ADD COLUMN soil_type_confidence DOUBLE PRECISION,
  ADD COLUMN soil_type_uncertain BOOLEAN,
  ADD COLUMN texture_prediction VARCHAR(64),
  ADD COLUMN ml_deficiency_prediction VARCHAR(64),
  ADD COLUMN ml_deficiency_method VARCHAR(64),
  ADD COLUMN model_version VARCHAR(120),
  ADD COLUMN soil_health_score DOUBLE PRECISION,
  ADD COLUMN soil_quality_category VARCHAR(40),
  ADD COLUMN degradation_risk_index DOUBLE PRECISION,
  ADD COLUMN degradation_risk_category VARCHAR(40),
  ADD COLUMN explainability_metadata_path TEXT;

UPDATE soil_records
SET sample_id = 'SMP-' || upper(substr(replace(id::text, '-', ''), 1, 10)),
    image_storage_path = '/api/images/' || id::text || '?variant=processed',
    soil_health_score = LEAST(100, GREATEST(0, ROUND((
      LEAST(20, (nitrogen / 140.0) * 20.0) +
      LEAST(20, (phosphorus / 10.0) * 20.0) +
      LEAST(20, (potassium / 110.0) * 20.0) +
      (CASE WHEN ph BETWEEN 5.5 AND 7.5 THEN 20.0 ELSE 0.0 END) +
      (CASE WHEN organic_matter >= 1.0 THEN 20.0 ELSE organic_matter * 20.0 END)
    )::numeric, 1)::double precision))
WHERE sample_id IS NULL;

UPDATE soil_records
SET soil_quality_category = CASE
      WHEN soil_health_score >= 75 THEN 'Good'
      WHEN soil_health_score >= 50 THEN 'Needs attention'
      ELSE 'At risk'
    END
WHERE soil_quality_category IS NULL;

ALTER TABLE soil_records
  ALTER COLUMN sample_id SET NOT NULL,
  ADD CONSTRAINT soil_records_sample_id_key UNIQUE (sample_id),
  ADD CONSTRAINT soil_records_ec_range CHECK (ec IS NULL OR ec BETWEEN 0 AND 50),
  ADD CONSTRAINT soil_records_soil_health_range CHECK (
    soil_health_score IS NULL OR soil_health_score BETWEEN 0 AND 100
  ),
  ADD CONSTRAINT soil_records_degradation_risk_range CHECK (
    degradation_risk_index IS NULL OR degradation_risk_index BETWEEN 0 AND 100
  );

CREATE TABLE soil_record_ml_scores (
  soil_record_id UUID NOT NULL REFERENCES soil_records(id) ON DELETE CASCADE,
  task_name VARCHAR(40) NOT NULL,
  class_label VARCHAR(80) NOT NULL,
  score DOUBLE PRECISION NOT NULL CHECK (score BETWEEN 0 AND 1),
  rank_order SMALLINT NOT NULL,
  PRIMARY KEY (soil_record_id, task_name, class_label)
);
