-- P5-CFR01: packs received from P1/P2. A preview changes nothing; commit writes reference_items in one transaction.
CREATE TABLE import_batches (
  id             serial PRIMARY KEY,
  source_system  text NOT NULL,
  batch_id       text NOT NULL,
  interface_id   text NOT NULL CHECK (interface_id IN ('IF01', 'IF09')),
  status         text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'committed', 'rejected')),
  payload        jsonb NOT NULL,
  checksum       text NOT NULL,
  result         jsonb NOT NULL,
  committed_by   text REFERENCES accounts(ref),
  received_at    timestamptz NOT NULL DEFAULT now(),
  committed_at   timestamptz,
  UNIQUE (source_system, batch_id),
  CHECK ((status = 'committed') = (committed_at IS NOT NULL AND committed_by IS NOT NULL))
);

-- IF01 (programme, term, course, PLO, CLO) and IF09 (improvement). A new version is a new row, so old activities keep the version they chose.
CREATE TABLE reference_items (
  id                     serial PRIMARY KEY,
  kind                   text NOT NULL CHECK (kind IN ('programme', 'term', 'course', 'PLO', 'CLO', 'improvement')),
  code                   text NOT NULL CHECK (code <> ''),
  version                text NOT NULL CHECK (version <> ''),
  label                  text NOT NULL,
  parent_code            text,
  valid_from             date,
  valid_to               date CHECK (valid_to >= valid_from),
  source_system          text NOT NULL,
  source_record_id       text NOT NULL,
  source_record_version  integer NOT NULL CHECK (source_record_version >= 1),
  batch_pk               integer NOT NULL REFERENCES import_batches(id),
  UNIQUE NULLS NOT DISTINCT (kind, code, version, parent_code),
  UNIQUE (source_system, source_record_id, source_record_version)
);

-- P5-CFR01.05: only the SHA-256 of a partner's key is stored
CREATE TABLE api_keys (
  id          serial PRIMARY KEY,
  partner     text NOT NULL,
  digest      text NOT NULL UNIQUE,
  scopes      text[] NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);

-- TBD-01: who may import. Set with `npm run grant-import`, not by the account CSV.
ALTER TABLE accounts ADD COLUMN can_import boolean NOT NULL DEFAULT false;

CREATE TABLE audit_log (
  id         serial PRIMARY KEY,
  actor_ref  text NOT NULL REFERENCES accounts(ref),
  action     text NOT NULL,
  target     text NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_target_idx ON audit_log (target, action);
