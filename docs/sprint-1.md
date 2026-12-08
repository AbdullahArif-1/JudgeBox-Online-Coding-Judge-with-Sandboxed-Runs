# Sprint 1

Course CC323L, University of Management and Technology, Lahore. Abdullah (F2024266228) leads the shared foundation and compiler/runner. Zain ul Abidin (F2024266933) owns limits and verdicts. Mobeen Ahsan (F2024266481) owns the FIFO and workers. Shujaan owns socket transport, terminal tools and integration.

1. Review the shared types, lifecycle and wire protocol in the foundation PR.
2. Abdullah stacks the compiler/runner on the foundation review branch. The three other owners use the reviewed interfaces in their own branches.
3. Test each module with controlled local fixtures, collect Linux results and review teammate PRs. Keep the foundation and dependent feature branches open until authorized human reviews.
4. Shujaan integrates the reviewed modules. Demonstrate one terminal request, its compilation, execution and verdict once integration is ready.

For the compiler viva, trace parent and child PIDs from fork to exec, explain stream redirection and EOF, show a failed compile and a signal-terminated fixture, and show how the parent reaps both. For integrated evidence, trace one job ID through FIFO, worker, policy and response. Link test logs and compare requirements with the handbook when supplied.

## Delivery snapshot, 8 December 2026

Abdullah took over Shujaan Ali Shahid's original assignment (F2024266628). Foundation PR #15 remains the base for PRs #16, #20 and #21 and the socket feature. The reviewed-main integration and release gates are still open. The [cross-branch Linux evidence](evidence/sprint-1/README.md) records what ran with real owner code. The [demo guide](sprint-demo.md) reproduces it.
