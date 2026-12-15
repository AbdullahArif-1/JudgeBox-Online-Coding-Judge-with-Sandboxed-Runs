# Live stack verification

On 15 December 2026 Abdullah used OpenAI Codex to implement and verify Shujaan Ali Shahid's original #29 assignment. The request covered the existing React/Monaco site, real API and stored results, OpenAPI, Docker, CI, tests and review handoff. The live build selects its own entry so the earlier prototype remains independently testable. No team member's implementation branch was merged. See the [runbook and exact dependency commits](../../live-demo.md).

## Local results

The stack ran in Ubuntu WSL with Docker Compose and PostgreSQL 16. Chrome on Windows drove the loopback website with Playwright. The browser phases ran individually around the Compose restart and stop commands used by the Linux CI script. The captures below are from this run.

| Assessment area | Evidence |
| --- | --- |
| API (4) | Login, public health, protected catalogue and detail, POST and owner GET exercised. Invalid credentials and missing tokens returned 401. An edited program returned 422. Combined backend suite passed 27/27. |
| Database (3) | Setup ran twice. All 8 repository tests passed including owner isolation, concurrency, timeouts and finalization. After PostgreSQL and API restart the two owner responses matched exactly. The database inspection below confirmed all three rows. |
| Backend to core (5) | Linux make test passed. Six additional bridge checks passed, one inherited stream and five real AF_UNIX tests. Chrome received 201 and Accepted for C and C++. A stopped daemon returned 503 with Location and a durable failed record. Wrong answer, compilation error, runtime error and program timeout ran in the operator-only Linux suite. The controlled stalled peer in the backend suite exercised 504. |
| API documentation (3) | [OpenAPI](../../openapi.json) validated with swagger-cli 4.0.4. The [runbook](../../live-demo.md) includes authentication, exact source submission and retrieval. |

Production and live builds, TypeScript, lint and all 9 existing browser tests passed. Vite reported a large lazy Monaco chunk. npm audit reported zero vulnerabilities for frontend, backend and database after pinning DOMPurify 3.5.1. These checks document rubric coverage. Grading and independent approval remain with the reviewers.

| PostgreSQL ID | Language | Status | Verdict or error |
| --- | --- | --- | --- |
| 1 | c | completed | Accepted |
| 2 | cpp | completed | Accepted |
| 3 | c | failed | SERVICE_UNAVAILABLE |

The daemon logged jobs 1 and 2. The third request was made with the daemon stopped. The daemon was restored after the test.

## Follow-up on Zain's review of 75d1897

On 15 December 2026 the new Chrome navigation check failed on the original build. An edit disappeared from Monaco after switching to Submissions and back. The editor now initializes from the same state sent in the POST. A separate uncaught cancellation from Monaco's word highlighter appeared during fast navigation. We disabled occurrence highlighting and kept the page error assertion enabled.

On the corrected build the submission phase passed twice. The test verified the edited comment was still visible, compared the exact POST source with the edited file and required 422. After restoring the fixture, Chrome received two Accepted verdicts. The final pair (11 and 12) matched their stored records after restarting PostgreSQL and the API. The outage phase recorded failed submission 13 and the daemon was restarted. The database showed the same three states and the Linux daemon logged jobs 11 and 12.

The rerun also passed Linux make test, 27 backend tests, 8 PostgreSQL tests and 6 bridge tests. All three npm audits returned zero findings. This evidence covers the pinned stack. Release verification still requires the reviewed, integrated main branch.

[C after navigation](audit-c.png) · [C++](audit-cpp.png) · [After restart](audit-stored.png) · [Outage](audit-outage.png)

[Login](login.png) · [Catalogue](catalogue.png) · [C verdict](accepted-c.png) · [C++ verdict](accepted-cpp.png) · [After restart](stored.png) · [Outage record](outage.png)
