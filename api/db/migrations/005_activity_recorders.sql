-- P5-FR03.09: who may record attendance besides the organizer. A revoked grant stays as history; granting again adds a row.
CREATE TABLE activity_recorders (
  id           serial PRIMARY KEY,
  activity_id  integer NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  account_ref  text NOT NULL REFERENCES accounts(ref),
  granted_by   text NOT NULL REFERENCES accounts(ref),
  granted_at   timestamptz NOT NULL DEFAULT now(),
  revoked_by   text REFERENCES accounts(ref),
  revoked_at   timestamptz,
  CHECK ((revoked_by IS NULL) = (revoked_at IS NULL))
);
CREATE UNIQUE INDEX activity_recorders_active ON activity_recorders (activity_id, account_ref) WHERE revoked_at IS NULL;
