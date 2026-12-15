CREATE TABLE app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE app_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX app_sessions_expires_at_idx ON app_sessions (expires_at);

ALTER TABLE farm_fields
  DROP CONSTRAINT farm_fields_farm_name_field_name_key,
  ADD COLUMN owner_user_id UUID REFERENCES app_users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX farm_fields_owner_name_idx
  ON farm_fields (owner_user_id, farm_name, field_name);
