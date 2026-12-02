ALTER TABLE submissions ADD COLUMN term_number INTEGER CHECK (term_number > 0);
--> statement-breakpoint
ALTER TABLE submissions ADD COLUMN term_type TEXT NOT NULL DEFAULT 'academic' CHECK (term_type IN ('academic', 'internship'));
--> statement-breakpoint
WITH terms AS MATERIALIZED (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY student_key ORDER BY id) AS term_number
  FROM submissions
)
UPDATE submissions SET term_number = (SELECT terms.term_number FROM terms WHERE terms.id = submissions.id);
--> statement-breakpoint
CREATE UNIQUE INDEX submissions_student_term ON submissions (student_key, term_number);
