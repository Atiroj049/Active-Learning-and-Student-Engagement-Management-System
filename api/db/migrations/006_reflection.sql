-- P5-FR04.01: 3 questions per activity; a changed question makes a new version, and answers keep the version they used
CREATE TABLE reflection_question_sets (
  activity_id  integer NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  version      integer NOT NULL CHECK (version >= 1),
  question_1   text NOT NULL CHECK (question_1 <> ''),
  question_2   text NOT NULL CHECK (question_2 <> ''),
  question_3   text NOT NULL CHECK (question_3 <> ''),
  created_by   text NOT NULL REFERENCES accounts(ref),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, version)
);

-- P5-FR04.02
CREATE TABLE reflection_windows (
  activity_id  integer PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
  opens_at     timestamptz NOT NULL,
  closes_at    timestamptz NOT NULL,
  CHECK (closes_at > opens_at)
);

-- P5-FR04.03, P5-FR04.04: one row per (activity, student). It stays when the student is later changed to absent, but is not counted (P5-FR05.01).
CREATE TABLE reflection_answers (
  activity_id           integer NOT NULL,
  student_ref           text NOT NULL,
  question_set_version  integer NOT NULL,
  answer_1              text NOT NULL CHECK (answer_1 <> ''),
  answer_2              text NOT NULL CHECK (answer_2 <> ''),
  answer_3              text NOT NULL CHECK (answer_3 <> ''),
  submitted_at          timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, student_ref),
  FOREIGN KEY (activity_id, student_ref) REFERENCES registrations ON DELETE CASCADE,
  FOREIGN KEY (activity_id, question_set_version) REFERENCES reflection_question_sets
);

-- P5-FR05.04
CREATE TABLE activity_results (
  activity_id         integer PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
  result              text NOT NULL CHECK (result <> ''),
  improvement         text,
  reflection_summary  text,
  updated_by          text NOT NULL REFERENCES accounts(ref),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
