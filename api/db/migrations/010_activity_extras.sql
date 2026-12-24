-- CR-23: description (P5-FR01.01) and poster (P5-FR01.09); the bytes are in FILES_DIR/private/<poster_key>
ALTER TABLE activities
  ADD COLUMN description text CHECK (length(description) <= 5000),
  ADD COLUMN poster_key  text UNIQUE,
  ADD COLUMN poster_mime text CHECK (poster_mime IN ('image/jpeg', 'image/png')),
  ADD COLUMN poster_alt  text CHECK (length(poster_alt) BETWEEN 1 AND 250),
  ADD CHECK ((poster_key IS NULL) = (poster_mime IS NULL) AND (poster_key IS NULL) = (poster_alt IS NULL));

-- P5-FR02.08
CREATE TABLE activity_pins (
  activity_id  integer NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  student_ref  text NOT NULL REFERENCES accounts(ref),
  pinned_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, student_ref)
);

CREATE INDEX activity_days_day_idx ON activity_days (day);
