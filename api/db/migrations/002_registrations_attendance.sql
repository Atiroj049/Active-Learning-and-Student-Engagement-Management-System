-- P5-FR02.02–FR02.07: one registration per (activity, student) — BRL-03, ADR-02
CREATE TABLE registrations (
  activity_id    integer NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  student_ref    text NOT NULL REFERENCES accounts(ref),
  registered_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, student_ref)
);

-- P5-FR03.01–FR03.08, ADR-03, CR-5: one current row per (activity, student, activity day).
-- A row is written only by "save and confirm", so a row = ตรวจสอบแล้ว; no row = รอตรวจสอบ.
CREATE TABLE attendance (
  activity_id  integer NOT NULL,
  student_ref  text NOT NULL,
  day          date NOT NULL,
  attended     boolean NOT NULL,
  evidence     text NOT NULL CHECK (evidence <> ''),
  hours        integer NOT NULL CHECK (hours BETWEEN 0 AND 9 AND (attended OR hours = 0)),
  recorded_by  text NOT NULL REFERENCES accounts(ref),
  recorded_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, student_ref, day),
  FOREIGN KEY (activity_id, student_ref) REFERENCES registrations ON DELETE CASCADE,
  FOREIGN KEY (activity_id, day) REFERENCES activity_days  -- NO ACTION: a day with attendance cannot be dropped alone, but deleting the activity cascades
);

-- P5-FR03.03 / N02.02: every change to a verified row, with old and new values
CREATE TABLE attendance_history (
  id            serial PRIMARY KEY,
  activity_id   integer NOT NULL,
  student_ref   text NOT NULL,
  day           date NOT NULL,
  old_attended  boolean NOT NULL,
  old_evidence  text NOT NULL,
  old_hours     integer NOT NULL,
  new_attended  boolean NOT NULL,
  new_evidence  text NOT NULL,
  new_hours     integer NOT NULL,
  reason        text NOT NULL CHECK (reason <> ''),
  changed_by    text NOT NULL REFERENCES accounts(ref),
  changed_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (activity_id, student_ref, day) REFERENCES attendance ON DELETE CASCADE
);

CREATE INDEX registrations_student_idx ON registrations (student_ref);
