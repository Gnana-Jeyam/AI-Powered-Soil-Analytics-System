CREATE TABLE farm_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_name VARCHAR(100) NOT NULL,
  field_name VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (farm_name, field_name)
);

CREATE TABLE soil_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_field_id UUID NOT NULL REFERENCES farm_fields(id) ON DELETE CASCADE,
  parameters JSONB NOT NULL,
  analysis JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE soil_record_images (
  soil_record_id UUID PRIMARY KEY REFERENCES soil_records(id) ON DELETE CASCADE,
  original_filename VARCHAR(255) NOT NULL,
  original_format VARCHAR(10) NOT NULL,
  original_image BYTEA NOT NULL,
  processed_image BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX soil_records_field_created_at_idx
  ON soil_records (farm_field_id, created_at DESC);
