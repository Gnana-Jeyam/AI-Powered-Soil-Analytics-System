ALTER TABLE soil_record_images
  ADD COLUMN IF NOT EXISTS image_sha256 VARCHAR(64);

CREATE INDEX IF NOT EXISTS soil_record_images_sha256_idx
  ON soil_record_images (image_sha256);

CREATE INDEX IF NOT EXISTS farm_fields_owner_idx
  ON farm_fields (owner_user_id);
