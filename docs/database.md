# Sprint 2 PostgreSQL database

The #27 adapter implements the eight methods of `backend/src/contracts/repositories.ts`. It targets the proposed foundation in #32. Node 22.12+ and PostgreSQL 16 are sufficient. Run the commands below from `backend/` with a private, disposable database for development. Supply `DATABASE_URL` through the environment using a database role that owns the demo schema. The separate DB package pins the driver. The seed uses the foundation's bcryptjs installation.

```sh
npm ci
npm --prefix db ci
npm run build
npm --prefix db run migrate
read -rsp 'Demo password: ' DEMO_PASSWORD && echo
export DEMO_PASSWORD
npm --prefix db run seed
npm --prefix db run migrate
npm --prefix db run seed
unset DEMO_PASSWORD
```

The demo email is `student@example.test`. Supply the same password on subsequent runs. An empty password, a password over 72 UTF-8 bytes, or a mismatch with the existing demo account aborts the seed. Password rotation is a separate operator action. Migrations and seed run in transactions and share a transaction-level advisory lock. A checksum ledger detects modified or missing migrations. Add new numbered SQL files in sort order.

## Records and access

| Table | What it stores | Integrity and visibility |
| --- | --- | --- |
| users | Generated ID, normalized email, bcrypt cost-12 hash and creation time | Unique email. Login reads the hash. ID lookup returns only ID and email. |
| problems | Generated ID, stable slug, display fields and creation time | Catalogue reads only ID/title. Detail queries allowlist public fields. |
| test_cases | One private entry per problem/language with source digest, daemon fixture ID and stdin | References the problem. Each mapping identifies one approved source. The daemon owns expected output and execution limits. |
| submissions | Owner, registered problem/language/source digest, lifecycle, timestamps and bounded results | References the user and exact fixture. Its generated ID is also the daemon job ID. Owner GET filters on both IDs. |

IDs use non-cycling bigint identities capped at 4294967295 and cross the API as exact JavaScript numbers. Gaps are normal. The seed selects Echo by slug and retains its public ID on reruns. The two Echo mappings are pinned to the source hashes in the shared contract. Verify the Git blob bytes against the reviewed release before enabling the demo.

A committed pending insert precedes dispatch. An atomic conditional update stores either a graded result or a failure code. Identical finalization retries read the stored outcome. Conflicting retries fail. The status trigger protects terminal rows and submission identity. Captures use bytea so display strings can contain NUL. Each column is bounded at 12,288 UTF-8 bytes, allowing expansion when the bridge decodes up to 4,096 wire bytes with replacement. Failed attempts have no verdict or captured streams. Reconcile stale pending jobs only once the original handler has stopped. Never redispatch an ambiguous attempt.

## API integration

From the backend root after building, the integration owner can construct the two dependencies with the following imports. Pass the same repositories to the app and submission router. Close the pool after the HTTP listener drains on shutdown.

```js
import { openDatabase } from "./db/connection.mjs";
import { createPostgresRepositories } from "./dist/repositories/postgres.js";

const pool = openDatabase();
const repositories = createPostgresRepositories(pool);
```

Use the schema owner for migrations and seeding. Use a separate non-owner role
for the HTTP process. It needs schema usage, SELECT on the four application
tables, INSERT on submissions (user_id, problem_id, language, source_sha256)
and UPDATE on submissions (status, verdict, error_code, stdout, stderr,
stdout_truncated, stderr_truncated, finished_at). It needs no schema creation,
DELETE, migration ledger access or superuser privileges.

The pool allows five seconds to connect. Its default PostgreSQL statement
timeout is ten seconds and the driver waits up to fifteen seconds for a query
response. These bounds also apply to migration and seed statements. A database
login failure, missing database, lock timeout or canceled query is a service
outage (503). A lost response can follow a committed write. Inspect the stored
row before reconciliation and never replay execution automatically.

## Verification

Set `TEST_DATABASE_URL` to a disposable PostgreSQL database. The suite creates and drops its own random schema. It needs permission to create schemas. It generates its own demo password and leaves existing application tables alone.

```sh
npm run typecheck
npm test
npm --prefix db test
```

For the release persistence check, log in, submit the exact Echo C and C++ fixtures and retain the returned IDs and full JSON. Restart the API and the database service with its existing data volume. Log in again, compare both owner GET responses with the saved records, then verify the same reads return 404 using a second account. Team Compose and named-daemon verification belong on the reviewed integration base.
