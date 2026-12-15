ALTER TABLE soil_records
  ADD COLUMN nitrogen DOUBLE PRECISION,
  ADD COLUMN phosphorus DOUBLE PRECISION,
  ADD COLUMN potassium DOUBLE PRECISION,
  ADD COLUMN ph DOUBLE PRECISION,
  ADD COLUMN moisture DOUBLE PRECISION,
  ADD COLUMN temperature DOUBLE PRECISION,
  ADD COLUMN organic_matter DOUBLE PRECISION,
  ADD COLUMN analyzed_at TIMESTAMPTZ,
  ADD COLUMN image_color_corrected BOOLEAN,
  ADD COLUMN image_background_removed BOOLEAN;

UPDATE soil_records
SET nitrogen = (parameters ->> 'nitrogen')::double precision,
    phosphorus = (parameters ->> 'phosphorus')::double precision,
    potassium = (parameters ->> 'potassium')::double precision,
    ph = (parameters ->> 'ph')::double precision,
    moisture = (parameters ->> 'moisture')::double precision,
    temperature = (parameters ->> 'temperature')::double precision,
    organic_matter = (parameters ->> 'organicMatter')::double precision,
    analyzed_at = (analysis ->> 'analyzedAt')::timestamptz,
    image_color_corrected =
      COALESCE((analysis -> 'imageProcessing' ->> 'colorCorrected')::boolean, false),
    image_background_removed =
      COALESCE((analysis -> 'imageProcessing' ->> 'backgroundRemoved')::boolean, false);

ALTER TABLE soil_records
  ALTER COLUMN nitrogen SET NOT NULL,
  ALTER COLUMN phosphorus SET NOT NULL,
  ALTER COLUMN potassium SET NOT NULL,
  ALTER COLUMN ph SET NOT NULL,
  ALTER COLUMN moisture SET NOT NULL,
  ALTER COLUMN temperature SET NOT NULL,
  ALTER COLUMN organic_matter SET NOT NULL,
  ALTER COLUMN analyzed_at SET NOT NULL,
  ALTER COLUMN image_color_corrected SET NOT NULL,
  ALTER COLUMN image_background_removed SET NOT NULL,
  ADD CONSTRAINT soil_records_nitrogen_range CHECK (nitrogen BETWEEN 0 AND 10000),
  ADD CONSTRAINT soil_records_phosphorus_range CHECK (phosphorus BETWEEN 0 AND 10000),
  ADD CONSTRAINT soil_records_potassium_range CHECK (potassium BETWEEN 0 AND 10000),
  ADD CONSTRAINT soil_records_ph_range CHECK (ph BETWEEN 0 AND 14),
  ADD CONSTRAINT soil_records_moisture_range CHECK (moisture BETWEEN 0 AND 100),
  ADD CONSTRAINT soil_records_temperature_range CHECK (temperature BETWEEN -20 AND 100),
  ADD CONSTRAINT soil_records_organic_matter_range CHECK (organic_matter BETWEEN 0 AND 100);

CREATE TABLE soil_record_analysis_results (
  soil_record_id UUID NOT NULL REFERENCES soil_records(id) ON DELETE CASCADE,
  result_order SMALLINT NOT NULL,
  result_name VARCHAR(50) NOT NULL,
  result_value DOUBLE PRECISION NOT NULL,
  result_unit VARCHAR(20) NOT NULL,
  status VARCHAR(40) NOT NULL,
  PRIMARY KEY (soil_record_id, result_order)
);

CREATE TABLE soil_record_recommendations (
  soil_record_id UUID NOT NULL REFERENCES soil_records(id) ON DELETE CASCADE,
  recommendation_order SMALLINT NOT NULL,
  recommendation TEXT NOT NULL,
  PRIMARY KEY (soil_record_id, recommendation_order)
);

INSERT INTO soil_record_analysis_results
  (soil_record_id, result_order, result_name, result_value, result_unit, status)
SELECT record.id,
       (item.ordinality - 1)::smallint,
       item.result ->> 'name',
       (item.result ->> 'value')::double precision,
       item.result ->> 'unit',
       item.result ->> 'status'
FROM soil_records AS record
CROSS JOIN LATERAL jsonb_array_elements(record.analysis -> 'results')
  WITH ORDINALITY AS item(result, ordinality);

INSERT INTO soil_record_recommendations
  (soil_record_id, recommendation_order, recommendation)
SELECT record.id,
       (item.ordinality - 1)::smallint,
       item.recommendation
FROM soil_records AS record
CROSS JOIN LATERAL jsonb_array_elements_text(record.analysis -> 'recommendations')
  WITH ORDINALITY AS item(recommendation, ordinality);

ALTER TABLE soil_records
  DROP COLUMN parameters,
  DROP COLUMN analysis;
