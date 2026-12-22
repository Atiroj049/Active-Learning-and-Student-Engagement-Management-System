-- P5-FR06.01, P5-CFR02: one row per uploaded file; the bytes are in FILES_DIR/private/<storage_key>.
-- No ON DELETE CASCADE: deleting an activity must go through code that also deletes the files (DR-04).
CREATE TABLE evidence_files (
  id           serial PRIMARY KEY,
  activity_id  integer NOT NULL REFERENCES activities(id),
  name         text NOT NULL CHECK (name <> ''),
  version      integer NOT NULL CHECK (version >= 1),
  note         text,
  storage_key  text NOT NULL UNIQUE,
  mime_type    text NOT NULL,
  size         bigint NOT NULL CHECK (size > 0),
  sha256       text NOT NULL,
  uploaded_by  text NOT NULL REFERENCES accounts(ref),
  uploaded_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (activity_id, name, version)
);
