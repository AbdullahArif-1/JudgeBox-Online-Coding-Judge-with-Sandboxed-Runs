# P2 — JudgeBox

**Operating Systems Lab (CC323L), University of Management and Technology, Lahore**
Instructor Haroon Waheed · Sprint 1 proposal summary prepared for review on 8 December 2026.

A coding judge must distinguish a rejected source file, a failed program, an incorrect result and a failure of the judge itself. The Sprint 1 deliverable is a Linux terminal application that makes these distinctions observable through real process creation, inter-process communication and kernel resource accounting.

A student selects a trusted C17 or C++17 exercise. The daemon receives the request over a private filesystem socket, enqueues it and dispatches it to a fixed worker process. A worker compiles the selected source, feeds the program its input, captures its output and compares it with the exercise's registered answer. The client receives a verdict carrying the original job ID. Operators can inspect execution measurements and child PIDs during the demonstration.

| Team member | Assigned scope |
| --- | --- |
| Abdullah, F2024266228 | Project leadership, shared interfaces, compiler and execution runner. Acting implementer of Shujaan's Sprint 1 delivery. |
| M Zain ul Abidin Suharwardi, F2024266933 | Second-in-command, CPU and address-space policy, deadline and verdict classification. |
| Mobeen Ahsan, F2024266481 | Bounded FIFO, reusable worker processes, IPC and recovery. |
| Shujaan Ali Shahid, F2024266628 | Original socket, CLI, test, build and integration assignment. Unavailable for this implementation. |

Acceptance requires independently checked protocol frames, real compiler and runner results, concurrent worker evidence, bounded resource use, cleanup, a reproducible Make build, Linux CI and peer review. The repository uses trusted local exercises with no descendants. Arbitrary student uploads, multi-user isolation, an execution API and a connected web application are outside the demonstrated Sprint 1 boundary. The separate browser prototype covers milestone issues #17–19 using local sample data. Its screens demonstrate the proposed workflow.

This summary was written from the repository and the project leader's brief. Original proposal submission and instructor sign-off require separate records.
