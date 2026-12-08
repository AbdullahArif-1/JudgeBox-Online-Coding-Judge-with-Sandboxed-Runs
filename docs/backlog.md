# Sprint 1 backlog

The [milestone](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/milestone/1) contains the objectives, dependencies, test procedures and deliverables. The table records the original assignments. All 17 existing milestone issues now have verified GitHub assignees, with Abdullah covering #11–13. Use Backlog, Ready, In Progress, In Review and Done on the Projects board. Move work to Done after its reviewed acceptance criteria have passed.

| Issue | Owner | Deliverable |
| --- | --- | --- |
| [#1](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/1) | Abdullah | Define shared process and job contracts |
| [#2](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/2) | Abdullah | Build C and C++ compiler adapter |
| [#3](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/3) | Abdullah | Implement controlled execution and stream capture |
| [#4](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/4) | Abdullah | Exercise compiler and runner failure paths |
| [#5](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/5) | Zain ul Abidin | Implement child resource policy |
| [#6](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/6) | Zain ul Abidin | Enforce wall deadlines and interpret resource usage |
| [#7](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/7) | Zain ul Abidin | Classify raw outcomes into verdicts |
| [#8](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/8) | Mobeen Ahsan | Implement bounded parent-owned FIFO |
| [#9](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/9) | Mobeen Ahsan | Build worker process dispatch |
| [#10](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/10) | Mobeen Ahsan | Implement worker shutdown and failure recovery |
| [#11](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/11) | Shujaan | Implement loopback request and response framing |
| [#12](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/12) | Shujaan | Connect terminal client, server and workers |
| [#13](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/13) | Shujaan | Integrate Linux build and all owner suites |
| [#14](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/14) | Abdullah | Check Sprint 1 evidence against the handbook |

## Student-facing stories and proposed estimates

These estimates were drafted during the handoff for planning review. They have not been ratified by the team or entered on a verified Projects board. Each issue above carries its acceptance and test procedure.

| Issue | Story | Proposed points |
| --- | --- | ---: |
| 1 | As a module author, I can build against one shared job and result contract. | 2 |
| 2 | As a student, I can compile a reviewed C or C++ example and read compiler diagnostics. | 3 |
| 3 | As a student, I can supply binary input and inspect separate bounded output streams. | 5 |
| 4 | As a maintainer, I can exercise process failures and check that children are reaped. | 3 |
| 5 | As an operator, I can cap CPU seconds and address space in each execution child. | 3 |
| 6 | As an operator, I can terminate a slow run and inspect its measured resource use. | 3 |
| 7 | As a student, I can distinguish compile, runtime, output, timeout and answer failures. | 3 |
| 8 | As an operator, I can queue a bounded number of submissions in arrival order. | 3 |
| 9 | As a student, I can receive the result of my own job while other jobs run. | 5 |
| 10 | As an operator, I can stop the worker pool and account for failed jobs. | 5 |
| 11 | As a client author, I can exchange a versioned frame and detect malformed messages. | 3 |
| 12 | As a student, I can submit a trusted fixture from the terminal and receive its real verdict. | 5 |
| 13 | As a reviewer, I can reproduce the Linux build and have failed suites fail CI. | 3 |
| 14 | As the project leader, I can link each rubric criterion to evidence or an outstanding requirement. | 2 |

## Projects handoff

GitHub denied the inventory query with `INSUFFICIENT_SCOPES`. The assigned issues and milestone are live. The proposed board title is **JudgeBox — Sprint Management**. Verify the course's required organization and inventory its Projects as well as Abdullah's before creating a personal board.

1. In a local PowerShell session, authenticate as AbdullahArif-1 with `gh auth login --hostname github.com --web --scopes project`. For an existing GitHub CLI login, use `gh auth refresh --hostname github.com --scopes project`. Confirm with `gh api user --jq .login`.
2. Open the repository's Projects tab, Abdullah's profile Projects tab and the course organization's Projects tab if applicable. Check both open and closed boards for the title, repository links or existing JudgeBox issues. Reuse a matching board. If the inventory is clear and the owner is confirmed, create a board with the proposed title and link the existing JudgeBox repository.
3. Configure the built-in Status options as **Backlog**, **Ready**, **In Progress**, **In Review** and **Done**. Add a numeric **Story points** field and a text **Acceptance criteria** field. Show Assignees and Milestone in the planning view. Use the Sprint 1 milestone filter. Put frontend items in a separate view so their progress is visible alongside the standalone core.
4. Add existing repository issues #1–14 and #17–19. Each card then inherits its GitHub assignee. Copy the issue body's Acceptance text into the board field. For the three frontend issues use the deliverables in their descriptions. Populate Story points from the proposed estimates above after team confirmation. Preserve all existing issue IDs.
5. The initial review candidates are #1–12, which have open implementation PRs. #13–14 remain In Progress pending whole-tree integration and course evidence. #17–19 are In Progress in a local frontend worktree. Suggested frontend estimates are 3, 5 and 5 respectively. Reconcile these planning values with the team. Use Done only after acceptance, review and integration evidence is available.
6. Verify all 17 linked issue URLs are unique, the five statuses exist, every card has an assignee and acceptance criteria, and story points are numeric. Copy the verified board URL from its page.
