-- ADR-05: local accounts imported from CSV until the advisor's account system is ready (TBD-01)
CREATE TABLE accounts (
  ref            text PRIMARY KEY,
  display_name   text NOT NULL,
  role           text NOT NULL CHECK (role IN ('student', 'organizer', 'recorder')),
  password_hash  text NOT NULL,
  imported_at    timestamptz NOT NULL DEFAULT now()
);

-- P5-FR01.01–FR01.05, FR02.01, FR02.06
CREATE TABLE activities (
  id                   serial PRIMARY KEY,
  organizer_ref        text NOT NULL REFERENCES accounts(ref),
  name                 text NOT NULL CHECK (name <> ''),
  goal                 text NOT NULL CHECK (goal <> ''),
  activity_type        text NOT NULL,
  location             text NOT NULL CHECK (location <> ''),
  needs_approval       boolean NOT NULL,
  approval_ref         text,
  unit_activity_code   text,
  counts_hours         boolean NOT NULL,
  hours_criteria_source text,
  capacity             integer CHECK (capacity >= 1),
  registration_open    boolean NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT needs_approval OR (approval_ref IS NOT NULL AND unit_activity_code IS NOT NULL)),
  CHECK (NOT counts_hours OR hours_criteria_source IS NOT NULL)
);

-- One row per activity day; max_hours only when the activity counts hours (FR01.04, ประกาศ 2567 ข้อ 8)
CREATE TABLE activity_days (
  activity_id  integer NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  day          date NOT NULL,
  starts_at    time NOT NULL,
  ends_at      time NOT NULL CHECK (ends_at > starts_at),
  max_hours    integer CHECK (max_hours BETWEEN 1 AND 9),
  PRIMARY KEY (activity_id, day)
);

-- FR01.03: code + version as chosen from the central reference data (P2); CLO keeps its course
CREATE TABLE activity_outcomes (
  activity_id  integer NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('PLO', 'CLO')),
  code         text NOT NULL,
  version      text NOT NULL,
  course_code  text,
  CHECK ((kind = 'PLO') = (course_code IS NULL))
);
CREATE UNIQUE INDEX activity_outcomes_unique ON activity_outcomes (activity_id, kind, code, coalesce(course_code, ''));

CREATE INDEX activities_organizer_idx ON activities (organizer_ref);
