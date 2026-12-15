ALTER TABLE soil_records
  ADD COLUMN deficiency_category VARCHAR(64),
  ADD COLUMN deficiency_screening_method VARCHAR(40);

WITH nutrient_summary AS (
  SELECT
    soil_record_id,
    COUNT(*) FILTER (
      WHERE result_name IN ('Nitrogen', 'Phosphorus', 'Potassium')
        AND status = 'Low'
    ) AS low_count,
    MIN(result_name) FILTER (
      WHERE result_name IN ('Nitrogen', 'Phosphorus', 'Potassium')
        AND status = 'Low'
    ) AS only_low_nutrient
  FROM soil_record_analysis_results
  GROUP BY soil_record_id
)
UPDATE soil_records AS record
SET deficiency_category = CASE
      WHEN nutrient_summary.low_count > 1 THEN 'Multiple Nutrient Deficiencies'
      WHEN nutrient_summary.low_count = 1
        THEN nutrient_summary.only_low_nutrient || ' Deficiency'
      ELSE 'No NPK Deficiency Detected'
    END,
    deficiency_screening_method = 'preliminary-rule-screen-v1'
FROM nutrient_summary
WHERE nutrient_summary.soil_record_id = record.id;

ALTER TABLE soil_records
  ADD CONSTRAINT soil_records_deficiency_category_check
    CHECK (
      deficiency_category IS NULL
      OR deficiency_category IN (
        'Nitrogen Deficiency',
        'Phosphorus Deficiency',
        'Potassium Deficiency',
        'Multiple Nutrient Deficiencies',
        'No NPK Deficiency Detected'
      )
    ),
  ADD CONSTRAINT soil_records_deficiency_method_check
    CHECK (
      deficiency_screening_method IS NULL
      OR deficiency_screening_method = 'preliminary-rule-screen-v1'
    );
