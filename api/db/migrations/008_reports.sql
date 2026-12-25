-- P5-FR06.02–P5-FR06.06, ADR-03: the snapshot holds aggregate data only and never changes; only the status moves on
CREATE TABLE report_versions (
  id            serial PRIMARY KEY,
  activity_id   integer NOT NULL REFERENCES activities(id),
  version       integer NOT NULL CHECK (version >= 1),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'certified', 'exported')),
  data_as_of    timestamptz NOT NULL,
  snapshot      jsonb NOT NULL,
  checksum      text NOT NULL,
  created_by    text NOT NULL REFERENCES accounts(ref),
  certified_by  text REFERENCES accounts(ref),
  created_at    timestamptz NOT NULL DEFAULT now(),
  certified_at  timestamptz,
  exported_at   timestamptz,
  UNIQUE (activity_id, version), -- also the index for "reports of this activity"
  CHECK ((status = 'draft') = (certified_at IS NULL)),
  CHECK ((certified_at IS NULL) = (certified_by IS NULL)),
  CHECK ((status = 'exported') = (exported_at IS NOT NULL))
);

-- P5-FR06.01: files the organizer chose for a report; the snapshot keeps their names after the files are deleted (DR-04)
CREATE TABLE report_evidence (
  report_id    integer NOT NULL REFERENCES report_versions(id),
  evidence_id  integer NOT NULL REFERENCES evidence_files(id),
  PRIMARY KEY (report_id, evidence_id)
);
CREATE INDEX report_evidence_file_idx ON report_evidence (evidence_id);

-- P5-FR06.03, P5-FR06.05: one pack per report, so a retry sends the same batch_id and the same content
CREATE TABLE evidence_packs (
  batch_id         text PRIMARY KEY,
  report_id        integer NOT NULL UNIQUE REFERENCES report_versions(id),
  channel          text NOT NULL CHECK (channel IN ('push', 'file')),
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  envelope         jsonb NOT NULL,
  checksum         text NOT NULL,
  partner_receipt  jsonb,
  last_error       text,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX evidence_files_activity_idx ON evidence_files (activity_id);
