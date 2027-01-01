# AI-assisted development record

The official handbook and its AI disclosure format were unavailable at setup. Abdullah requested AI assistance for repository administration, shared architecture, contributor instructions, compiler/runner implementation, controlled tests and verification. Codex drafted the artifacts under the lead's account. A Git commit records the account responsible for a change. It does not establish human review or understanding.

| Work | Assistance requested | Verification and human follow-up |
| --- | --- | --- |
| Shared foundation | Define ownership, public types, wire protocol, tests and Sprint 1 issues | Check the foundation PR, contract test, teacher requirements and peer review |
| Compiler and runner | Implement Linux compilation, stream handling and cleanup on Abdullah's feature branch | Inspect the feature PR, exact CI log and demonstrate lifecycle in a viva |
| Other member modules | Prepare individual prompts and acceptance criteria | Each member records their own implementation, tests and review in their PR |

For each future PR, record the tool, date, task or prompt summary, files affected, decisions corrected by the contributor, exact tests and reviewer. Preserve actual outcomes and record open limitations. Update the disclosure after the official handbook is supplied.

## Socket feature, 8 December 2026

Abdullah explicitly requested Codex implementation, inspection of live GitHub history, Linux and Docker tests, and PR delivery for Shujaan's assigned modules. Codex wrote the C transport, CLI and daemon adapter, test harnesses, Make/CI changes and the evidence handoff. The wire protocol retains server-owned limits and expected bytes. Testing corrected a compiler warning and a Valgrind-version assumption and exposed the close_range descriptor diagnostic retained in the evidence. Authorship belongs to Abdullah's authenticated account for this delivery. Shujaan did not perform this implementation. Human peer review, course approval and the team's retrospective remain separate activities.

## Release review, 9 December 2026

Abdullah requested a technical review, conflict resolution, verification of three regressions, board updates and an evidence report. Codex reconciled the existing engine PR with foundation, carried forward the pending daemon scratch and worker FD changes, added a deterministic interrupted-GCC regression, fixed the clean Docker mount and ran native, container and browser checks. It prepared the existing local frontend for separate review. Its technical review used GitHub history, source inspection and test transcripts. A teammate's GitHub review and course sign-off require that person's own action.

## P2 integration, 1 January 2027

Abdullah Arif requested implementation with OpenAI Codex on top of PR #42.
Codex wrote and tested the sandbox, case transport, database upgrade, API,
editor and publication changes, browser and resource checks, Compose setup,
CI and documentation. Testing exposed a startup syscall probe, shared UID
process limits and a race when the test container exited after worker loss.
See the integration PR for results. Independent review and the team's own
viva preparation remain outstanding.
