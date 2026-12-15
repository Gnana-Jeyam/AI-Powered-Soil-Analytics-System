ALTER TABLE soil_record_images
  ADD COLUMN IF NOT EXISTS segmentation_mask BYTEA,
  ADD COLUMN IF NOT EXISTS segmentation_confidence DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS segmentation_method VARCHAR(64),
  ADD COLUMN IF NOT EXISTS low_confidence_fallback BOOLEAN DEFAULT false;
