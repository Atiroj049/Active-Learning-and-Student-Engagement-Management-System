-- CR-8: mark rows that came from an E-ticket scan, so the page can label them and the recorder can undo a wrong scan
ALTER TABLE attendance ADD COLUMN source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'scan'));
