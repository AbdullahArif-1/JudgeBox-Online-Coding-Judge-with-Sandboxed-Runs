# JudgeBox Sprint 2 demo

Issue #29 was originally assigned to Shujaan Ali Shahid. Abdullah (AbdullahArif-1) implemented this integration with OpenAI Codex assistance. Zain owns PostgreSQL and Mobeen owns the daemon bridge. Their histories remain on their PRs.

## Start on Linux or Ubuntu WSL

Use a full clone with all remote branches, Bash, Git, OpenSSL, Docker Engine and Compose v2. Run from the feature branch at the repository root. WSL users should keep the distribution running while viewing the site. Building from a Linux filesystem is faster than a Windows mount.

```bash
git fetch origin
bash demo/prepare.sh
bash demo/compose build judge app
bash demo/compose up -d --wait app
bash demo/compose ps
```

Open [JudgeBox](http://127.0.0.1:3180). Sign in as `student@example.test` with the generated `DEMO_PASSWORD` in the local ignored `.env.demo`. Keep this file private. The preparation script preserves it on reruns. Keep the same secrets with the same database volume. Set `DEMO_PORT` in the shell to change the loopback port. The default PostgreSQL admin and runtime passwords are separate generated hex strings. The API signing key is 32 random bytes encoded as hex.

Choose Echo, select C or C++ and submit the supplied source. The result shows a PostgreSQL submission ID, verdict and output. Select **View saved submission** to retrieve it again. Keep the ID to look up the same record under Submissions after signing in again. The token stays in memory and is discarded on reload, sign-out or a protected 401. API v1 has no history-list endpoint.

The website and Express share one HTTP origin. Only this service has a host port. The one-shot setup service runs the versioned migrations and repeatable seed, then grants the HTTP role limited reads and submission writes. The non-root judge has no network. It publishes a socket in a shared volume mounted read-only by the API. The API validates the exact fixture digest and sends a fixture ID, job ID and private input. The daemon compiles the matching trusted file. Edits outside the allowlist return 422. This local demonstration must never be exposed as a public execution service.

Stop with `bash demo/compose down`. The database volume persists. To restart after a source change, repeat the preparation, build and startup commands. The original Sprint 1 prototype remains available through `npm run dev` in frontend and has separate simulated data. The Compose application uses the live Vite entry and does not load the simulator.

## Verify

Use a dedicated demo instance. The test restarts the API and database, then stops and restores the daemon. It adds submissions. Node 24 and a local Playwright browser are required for the browser steps.

```bash
bash demo/compose build verify
bash demo/compose run --rm verify
(cd frontend && npm ci --ignore-scripts && npx playwright install --with-deps chromium)
JUDGEBOX_BROWSER=chromium bash demo/e2e.sh
```

Browser evidence is written to `frontend/artifacts/live/`. The runner executes Linux regression tests, backend tests, PostgreSQL tests in a disposable schema, inherited-stream and real socket suites. Wrong Answer, Compilation Error, Runtime Error and Time Limit Exceeded use operator-selected test fixture directories in the Linux suite. They are never exposed as browser-selectable verdicts. A bridge timeout produces a failed attempt with HTTP 504. A genuine program time limit is a completed grade.

## Dependency handoff

Until integration issue #30 is complete, `demo/prepare.sh` exports exact Git trees into ignored tar files. It checks the shared API ancestor and byte-compares the UI source with both approved core files. A shallow or single-branch clone may lack the required commits. CI fetches full history.

| Input | Commit | Scope |
| --- | --- | --- |
| #15 after #16 | cff3d6b | C core, Makefile, examples and tests |
| #32 | 403275a | Express contract shared by #33 and #34 |
| #34 with #35 | d7d58ad | Foundation, PostgreSQL and bounded availability handling |
| #33 | c816f41 | Submission service, router, socket bridge and tests |
| #23 | 8b1572d | Base for this frontend branch |

After approval and integration, switch to the reviewed in-tree dependencies, compare the fixtures with v0.1, and repeat verification on main. This feature PR does not close the dependency reviews or authorize a release.

## API reference

[OpenAPI 3.0.3](openapi.json) is also served at [the local schema URL](http://127.0.0.1:3180/openapi.json). Import it into Swagger Editor or Postman. Use the login response token as the bearer credential. For the exact request bytes, use `frontend/src/echo.c` or `frontend/src/echo.cpp` with its final LF. The following Node 24 example reads the local demo password from the environment, prints only the saved result and never retries a POST.

```bash
node --env-file=.env.demo --input-type=module <<'JS'
import { readFile } from 'node:fs/promises'
const base = 'http://127.0.0.1:' + (process.env.DEMO_PORT || 3180) + '/api'
let token
async function call(path, body) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {}) },
    body: JSON.stringify(body)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error.code + ' ' + (response.headers.get('Location') || ''))
  return data
}
token = (await call('/auth/login', {email:'student@example.test', password:process.env.DEMO_PASSWORD})).token
const {problems} = await call('/problems')
const problemId = problems.find(p => p.title === 'Echo').id
await call('/problems/' + problemId)
const source = await readFile('frontend/src/echo.c', 'utf8')
const {submission} = await call('/submissions', {problemId, language:'c', source})
console.log(await call('/submissions/' + submission.id))
JS
```
