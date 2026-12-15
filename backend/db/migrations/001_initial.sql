CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY (MAXVALUE 4294967295) PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 1 AND 254),
  password_hash text NOT NULL CHECK (password_hash ~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE problems (
  id bigint GENERATED ALWAYS AS IDENTITY (MAXVALUE 4294967295) PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL,
  input_format text NOT NULL,
  output_format text NOT NULL,
  constraints text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE test_cases (
  problem_id bigint NOT NULL REFERENCES problems(id),
  language text NOT NULL,
  fixture_id smallint NOT NULL,
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  stdin bytea NOT NULL CHECK (octet_length(stdin) <= 32768),
  PRIMARY KEY (problem_id, language),
  UNIQUE (problem_id, language, source_sha256),
  CHECK ((language = 'c' AND fixture_id = 1) OR (language = 'cpp' AND fixture_id = 2))
);

CREATE TABLE submissions (
  id bigint GENERATED ALWAYS AS IDENTITY (MAXVALUE 4294967295 NO CYCLE) PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id),
  problem_id bigint NOT NULL,
  language text NOT NULL,
  source_sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  verdict text CHECK (verdict IN ('Accepted', 'Wrong Answer', 'Compilation Error',
    'Runtime Error', 'Time Limit Exceeded', 'Output Limit Exceeded')),
  error_code text CHECK (error_code IN ('CAPACITY_REACHED', 'SERVICE_UNAVAILABLE',
    'EXECUTION_TIMEOUT', 'INTERNAL_ERROR')),
  -- Up to 4096 wire bytes, each potentially decoded to a three-byte replacement character.
  stdout bytea CHECK (octet_length(stdout) <= 12288),
  stderr bytea CHECK (octet_length(stderr) <= 12288),
  stdout_truncated boolean,
  stderr_truncated boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  FOREIGN KEY (problem_id, language, source_sha256)
    REFERENCES test_cases(problem_id, language, source_sha256),
  CHECK (
    (status = 'pending' AND num_nonnulls(verdict, error_code, stdout, stderr,
      stdout_truncated, stderr_truncated, finished_at) = 0)
    OR (status = 'completed' AND error_code IS NULL AND
      num_nonnulls(verdict, stdout, stderr, stdout_truncated, stderr_truncated, finished_at) = 6)
    OR (status = 'failed' AND error_code IS NOT NULL AND finished_at IS NOT NULL AND
      num_nonnulls(verdict, stdout, stderr, stdout_truncated, stderr_truncated) = 0)
  )
);

CREATE INDEX submissions_user_id_idx ON submissions (user_id, id);
CREATE INDEX submissions_case_idx ON submissions (problem_id, language, source_sha256);

CREATE FUNCTION enforce_submission_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN RETURN NEW; END IF;
  ELSIF OLD.status = 'pending' AND NEW.status IN ('completed', 'failed') AND
    ROW(OLD.id, OLD.user_id, OLD.problem_id, OLD.language, OLD.source_sha256, OLD.created_at)
    IS NOT DISTINCT FROM
    ROW(NEW.id, NEW.user_id, NEW.problem_id, NEW.language, NEW.source_sha256, NEW.created_at)
  THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Invalid submission transition' USING ERRCODE = '23514';
END
$$;
CREATE TRIGGER submission_transition BEFORE INSERT OR UPDATE ON submissions
FOR EACH ROW EXECUTE FUNCTION enforce_submission_transition();
