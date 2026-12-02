CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  student_key TEXT NOT NULL,
  gpa INTEGER NOT NULL CHECK (gpa BETWEEN 0 AND 400),
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX submissions_student ON submissions (student_key);
