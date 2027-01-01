CREATE TABLE labs (
  id bigint PRIMARY KEY CHECK (id BETWEEN 1 AND 4294967295),
  title text NOT NULL
);
INSERT INTO labs VALUES (1, 'Lab 1'), (2, 'Lab 2');

ALTER TABLE users
  ADD COLUMN role text NOT NULL DEFAULT 'student' CHECK (role IN ('student','instructor')),
  ADD COLUMN display_name text NOT NULL
    DEFAULT ('Student ' || left(gen_random_uuid()::text, 8))
    CHECK (display_name ~ '^[A-Za-z0-9 _-]{1,48}$' AND btrim(display_name) <> '');

ALTER TABLE problems
  ADD COLUMN lab_id bigint NOT NULL DEFAULT 1 REFERENCES labs(id),
  ADD COLUMN instructor_id bigint REFERENCES users(id),
  ADD COLUMN published boolean NOT NULL DEFAULT false,
  ADD COLUMN example_input text,
  ADD COLUMN example_output text,
  ADD CONSTRAINT echo_example_pair CHECK (
    (example_input IS NULL AND example_output IS NULL) OR
    (example_input IS NOT NULL AND example_output IS NOT NULL AND example_input = example_output)
  );

-- Only the reviewed Sprint 2 configuration is eligible for automatic publication.
UPDATE problems SET published = true WHERE slug = 'echo';

CREATE INDEX history_order ON submissions(user_id, created_at DESC, id DESC);
CREATE INDEX solved_problems ON submissions(problem_id,user_id)
  WHERE status='completed' AND verdict='Accepted';
CREATE INDEX lab_problems ON problems(lab_id,id) WHERE published;
