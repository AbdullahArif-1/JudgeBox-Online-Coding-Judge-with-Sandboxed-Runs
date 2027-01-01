-- Keep historic digests, verdicts and IDs. A submission now identifies its
-- own source, while the language still has to exist for this problem.
ALTER TABLE submissions
  DROP CONSTRAINT submissions_problem_id_language_source_sha256_fkey,
  ADD FOREIGN KEY (problem_id,language) REFERENCES test_cases(problem_id,language),
  ADD CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  DROP CONSTRAINT submissions_verdict_check,
  ADD CHECK (verdict IN ('Accepted','Wrong Answer','Compilation Error','Runtime Error',
    'Time Limit Exceeded','Memory Limit Exceeded','Output Limit Exceeded'));

ALTER TABLE problems DROP CONSTRAINT echo_example_pair,
  ADD CHECK ((example_input IS NULL) = (example_output IS NULL));
ALTER TABLE test_cases
  ALTER COLUMN source_sha256 DROP NOT NULL,
  ADD COLUMN expected bytea CHECK (octet_length(expected) <= 4096),
  ADD COLUMN hidden jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(hidden)='array' AND jsonb_array_length(hidden) <= 7),
  ADD CHECK (expected IS NOT NULL OR source_sha256 IS NOT NULL);

UPDATE problems SET constraints='C17 or C++17. 128 MiB and 500 ms per case.'
  WHERE constraints='One server-configured case using the approved C or C++ source.';
