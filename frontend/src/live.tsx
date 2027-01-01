import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  LockKeyhole,
  Mail,
  BookOpen,
  Trophy,
  CircleCheck,
  CircleAlert,
  ChevronRight,
  ClipboardList,
  Code2,
  FileCode2,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  RotateCcw,
  Send,
  Sun,
  Terminal,
  UserRound,
} from "lucide-react";
import { Heading, Mark } from "./ui";
import { Leaderboard } from "./Leaderboard";
import { SubmissionHistory } from "./SubmissionHistory";
import { Publish } from "./Publish";
import { explain, request, RequestFailure } from "./api";
import type { Detail, Language, Problem, Session, Submission } from "./api";
import c from "./echo.c?raw";
import cpp from "./echo.cpp?raw";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./style.css";
import "./live.css";
import "./obsidian.css";

const Editor = lazy(() => import("./Editor"));
const fixtures = { c, cpp };
const publishHash = "#/instructor/publish";
const titles = {
  leaderboard: "Leaderboard",
  publish: "Publish problem",
  catalogue: "Problem catalogue",
  workspace: "Coding workspace",
  records: "Saved submissions",
};

function Login({
  enter,
  expired,
}: {
  enter: (session: Session) => void;
  expired: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    expired ? "Your session expired. Sign in again." : "",
  );
  return (
    <main className="entry">
      <div className="brand"><Mark />JudgeBox</div>
      <div className="engine-art" aria-hidden="true" />
      <section className="auth">
        <div className="eyebrow"><Terminal size={16} /> Programming lab</div>
        <h1>Sign in to JudgeBox</h1>
        <p>
          Use your lab account to submit a program and retrieve its verdict.
        </p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setBusy(true);
            setError("");
            try {
              const session = await request<Session>("/auth/login", undefined, {
                email: data.get("email"),
                password: data.get("password"),
              });
              if (!session.token || !session.user?.email) throw new Error();
              enter(session);
            } catch (e) {
              setError(explain(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Email
            <Mail aria-hidden="true" size={18} />
            <input
              placeholder="you@example.com"
              type="email"
              name="email"
              required
              maxLength={254}
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <LockKeyhole aria-hidden="true" size={18} />
            <input
              placeholder="Enter your password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <button disabled={busy} className="btn primary">
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight aria-hidden="true" />
          </button>
        </form>
      </section>
      <div className="entry-spec"><Terminal size={15} />Linux judge <span /> C17 <span /> C++17</div>
    </main>
  );
}

export function Result({ row }: { row: Submission }) {
  const verdict =
    row.status === "completed"
      ? row.verdict
      : row.status === "failed"
        ? row.errorCode
        : "Pending";
  const good = verdict === "Accepted";
  return (
    <section aria-label="Submission result" aria-live="polite">
      <div className="result">
        <strong
          className={
            "status " + (good ? "good" : row.status === "pending" ? "" : "bad")
          }
        >
          {good ? <CircleCheck /> : <CircleAlert />}
          {verdict}
        </strong>
        <span>Submission #{row.id}</span>
        <span>Problem {row.problemId}</span>
        <span>{row.language === "cpp" ? "C++" : "C"}</span>
      </div>
      {row.status === "completed" && (
        <div className="console">
          <span className="meta">
            Public example output{row.stdoutTruncated ? " (truncated)" : ""}
          </span>
          <pre>{row.stdout || "No output"}</pre>
          {(row.stderr || row.stderrTruncated) && (
            <>
              <span className="meta">
                Diagnostics{row.stderrTruncated ? " (truncated)" : ""}
              </span>
              <pre>{row.stderr}</pre>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Lab({
  session,
  leave,
}: {
  session: Session;
  leave: (expired: boolean) => void;
}) {
  const expire = useCallback(() => leave(true), [leave]);
  const instructor = session.user.role === "instructor";
  const [page, setPage] = useState<keyof typeof titles>(
    instructor && location.hash === publishHash ? "publish" : "catalogue",
  );
  const [dark, setDark] = useState(true),
    [menu, setMenu] = useState(false);
  const [list, setList] = useState<Problem[]>([]),
    [problem, setProblem] = useState<Detail>();
  const [lang, setLang] = useState<Language>("c"),
    [revision, setRevision] = useState(0);
  const [source, setSource] = useState(c);
  const [busy, setBusy] = useState("Loading problems…"),
    [error, setError] = useState("");
  const [row, setRow] = useState<Submission>(),
    [saved, setSaved] = useState(""),
    [lookup, setLookup] = useState("");
  const pending = useRef(false);
  const token = session.token;
  useEffect(() => {
    const base = location.pathname + location.search;
    const current = base + (page === "publish" ? publishHash : "");
    history.replaceState(null, "", current);
    function navigate() {
      if (pending.current || !instructor) {
        history.replaceState(null, "", current);
        return;
      }
      setMenu(false);
      setError("");
      setPage(location.hash === publishHash ? "publish" : "catalogue");
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [page, instructor]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    return () => {
      document.documentElement.dataset.theme = "dark";
    };
  }, [dark]);
  async function perform(label: string, work: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(label);
    setError("");
    setMenu(false);
    setRow(undefined);
    try {
      await work();
    } catch (e) {
      if (e instanceof RequestFailure) {
        if (e.status === 401) {
          leave(true);
          return;
        }
        if (e.savedId) {
          setSaved(e.savedId);
          setLookup(e.savedId);
        }
      }
      setError(explain(e));
    } finally {
      setBusy("");
      pending.current = false;
    }
  }
  function catalogue() {
    return perform("Loading problems…", async () => {
      setPage("catalogue");
      setList([]);
      const data = await request<{ problems: Problem[] }>("/problems", token);
      setList(data.problems);
    });
  }
  // This component is mounted once per authenticated session.
  useEffect(() => {
    let active = true;
    request<{ problems: Problem[] }>("/problems", token)
      .then((data) => {
        if (active) setList(data.problems);
      })
      .catch((e) => {
        if (!active) return;
        if (e instanceof RequestFailure && e.status === 401) leave(true);
        else setError(explain(e));
      })
      .finally(() => {
        if (active) setBusy("");
      });
    return () => {
      active = false;
    };
  }, [token, leave]);
  function reset(next: Language, target = problem) {
    const starter = next === "c"
      ? "#include <stdio.h>\n\nint main(void) {\n    return 0;\n}\n"
      : "#include <iostream>\n\nint main() {\n    return 0;\n}\n";
    setSource(target?.description === "Echo the input line." ? fixtures[next] : starter);
    setLang(next);
    setRevision((n) => n + 1);
    setRow(undefined);
    setError("");
    setSaved("");
  }
  function select(id: number) {
    void perform("Opening problem…", async () => {
      const data = await request<{ problem: Detail }>("/problems/" + id, token);
      if (data.problem.id !== id) throw new Error();
      setProblem(data.problem);
      reset("c", data.problem);
      setPage("workspace");
    });
  }
  function submit() {
    if (!problem || busy || pending.current) return;
    setSaved("");
    void perform("Judging on Linux…", async () => {
      if (!source.trim())
        throw new RequestFailure(
          "Enter a program or restore the starter code.",
        );
      const result = await request<{ submission: Submission }>(
        "/submissions",
        token,
        { problemId: problem.id, language: lang, source },
      );
      if (result.submission.problemId !== problem.id ||
          result.submission.language !== lang ||
          !Number.isSafeInteger(result.submission.id) || result.submission.id < 1) {
        throw new RequestFailure("Unexpected submission. Check saved submissions before retrying.");
      }
      const id = String(result.submission.id);
      setSaved(id);
      setLookup(id);
      setRow(result.submission);
    });
  }
  function records(id: string) {
    void perform("Retrieving record…", async () => {
      setPage("records");
      setLookup(id);
      if (!id) return;
      if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 4294967295)
        throw new RequestFailure("Enter a valid positive submission ID.");
      const result = await request<{ submission: Submission }>(
        "/submissions/" + id,
        token,
      );
      if (String(result.submission.id) !== id) throw new Error();
      setRow(result.submission);
    });
  }
  return (
    <div className="shell live">
      {menu && (
        <button
          className="backdrop"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"rail " + (menu ? "opened" : "")}>
        <div className="brand">
          <Mark />
          JudgeBox
        </div>
        <nav aria-label="Primary">
          <p className="nav-label">Workspace</p>
          <button
            className={"nav-item " + (page === "catalogue" ? "active" : "")}
            disabled={!!busy}
            onClick={catalogue}
          >
            <BookOpen size={17} />
            Problems
          </button>
          <button
            className={"nav-item " + (page === "leaderboard" ? "active" : "")}
            disabled={!!busy}
            onClick={() => {
              setMenu(false);
              setError("");
              setPage("leaderboard");
            }}
          >
            <Trophy size={17} />
            Leaderboard
          </button>
          {instructor && (
            <button
              className={"nav-item " + (page === "publish" ? "active" : "")}
              disabled={!!busy}
              onClick={() => {
                setMenu(false);
                setError("");
                setPage("publish");
              }}
            >
              <PlusCircle size={17} />
              Publish problem
            </button>
          )}
          {problem && (
            <button
              className={"nav-item " + (page === "workspace" ? "active" : "")}
              disabled={!!busy}
              onClick={() => {
                setMenu(false);
                setError("");
                setRow(undefined);
                setPage("workspace");
              }}
            >
              <Code2 size={17} />
              Workspace
            </button>
          )}
          <button
            className={"nav-item " + (page === "records" ? "active" : "")}
            disabled={!!busy}
            onClick={() => records("")}
          >
            <ClipboardList size={17} />
            Submissions
          </button>
        </nav>
        <div className="rail-foot">
          <div className="avatar">
            <UserRound size={16} />
          </div>
          <div className="account">
            <strong>{session.user.email}</strong>
            <small>{instructor ? "Instructor" : "Student"}</small>
          </div>
          <button
            className="icon"
            aria-label="Sign out"
            disabled={!!busy}
            onClick={() => leave(false)}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <div className="main-col">
        <header className="topbar">
          <button
            className="icon mobile-menu"
            aria-label="Toggle navigation"
            onClick={() => setMenu(!menu)}
          >
            <Menu />
          </button>
          <span className="crumb">Programming lab</span>
          <ChevronRight size={14} />
          <strong>{titles[page]}</strong>
          <div className="top-end">
            <span className="sample-note">
              <Terminal size={15} />
              Linux judge
            </span>
            <button
              className="icon"
              aria-label="Switch theme"
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>
        <main className={"content " + (page === "workspace" ? "wide" : "")}>
          {busy && <p role="status">{busy}</p>}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          {page === "leaderboard" && (
            <Leaderboard token={token} onExpired={expire} />
          )}
          {page === "publish" && instructor && (
            <Publish
              token={token}
              busy={!!busy}
              perform={perform}
              open={select}
            />
          )}
          {page === "catalogue" && (
            <>
              <div className="collection">
                <Heading title={titles.catalogue}>
                  Choose a problem to solve in C or C++.
                </Heading>
                <span className="engine-art" aria-hidden="true" />
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Problem</th>
                      <th>Workspace</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.id}>
                        <td className="mono muted">{p.id}</td>
                        <td><span className="problem-name"><Code2 size={18} aria-hidden="true" />{p.title}</span></td>
                        <td>
                          <button
                            disabled={!!busy}
                            className="btn primary"
                            onClick={() => select(p.id)}
                          >
                            <span>Open<span className="visually-hidden"> {p.title}</span></span>
                            <ArrowRight aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!busy && !list.length && !error && (
                  <p>No problems available.</p>
                )}
              </div>
            </>
          )}
          {page === "records" && (
            <>
              <Heading title={titles.records}>
                Retrieve a result by its submission ID.
              </Heading>
              <section className="panel">
                <form
                  className="lookup"
                  onSubmit={(e) => {
                    e.preventDefault();
                    records(lookup);
                  }}
                >
                  <label>
                    Submission ID
                    <input
                      required
                      inputMode="numeric"
                      value={lookup}
                      onChange={(e) => {
                        setLookup(e.target.value);
                        setRow(undefined);
                      }}
                      disabled={!!busy}
                    />
                  </label>
                  <button className="btn primary" disabled={!!busy}>
                    Retrieve result
                  </button>
                </form>
                {row && <Result row={row} />}
              </section>
              <SubmissionHistory token={token} open={records} busy={!!busy} onExpired={expire} />
            </>
          )}
          {page === "workspace" && problem && (
            <>
              <div className="bench-head">
                <div>
                  <span className="kicker mono">Problem {problem.id}</span>
                  <h1>{problem.title}</h1>
                </div>
                <button className="btn" disabled={!!busy} onClick={catalogue}>
                  <BookOpen />
                  Catalogue
                </button>
              </div>
              <div className="bench">
                <section className="statement panel">
                  <div className="pane-title">
                    <BookOpen size={16} />
                    Problem statement
                  </div>
                  <div className="statement-body" tabIndex={0}>
                    <p>{problem.description}</p>
                    {problem.exampleInput !== undefined && problem.exampleOutput !== undefined && (
                      <section className="example">
                        <span>Example input</span>
                        <pre>{problem.exampleInput}</pre>
                        <span>Example output</span>
                        <pre>{problem.exampleOutput}</pre>
                      </section>
                    )}
                    {[
                      ["Input format", problem.inputFormat],
                      ["Output format", problem.outputFormat],
                      ["Constraints", problem.constraints],
                    ].map(([heading, text]) => (
                      <section key={heading}>
                        <h3>{heading}</h3>
                        <p>{text}</p>
                      </section>
                    ))}
                  </div>
                </section>
                <section className="editor-stack panel">
                  <div className="pane-title">
                    <FileCode2 size={16} />
                    main.{lang}
                    <select
                      className="right"
                      aria-label="Editor language"
                      value={lang}
                      disabled={!!busy}
                      onChange={(e) => reset(e.target.value as Language)}
                    >
                      <option value="c">C</option>
                      <option value="cpp">C++</option>
                    </select>
                  </div>
                  <Suspense
                    fallback={
                      <div className="editor-host loading">Loading editor…</div>
                    }
                  >
                    <Editor
                      key={revision}
                      initial={source}
                      language={lang === "c" ? "C" : "C++"}
                      dark={dark}
                      change={setSource}
                      run={submit}
                      submit={submit}
                    />
                  </Suspense>
                  <div className="runbar">
                    <button
                      className="btn"
                      disabled={!!busy}
                      onClick={() => reset(lang)}
                    >
                      <RotateCcw />
                      Restore source
                    </button>
                    <button
                      className="btn primary"
                      disabled={!!busy}
                      onClick={(e) => { if (e.detail < 2) submit(); }}
                    >
                      <Send />
                      Submit solution
                    </button>
                  </div>
                  {row && <Result row={row} />}
                  {error && !saved && (
                    <button className="saved text-btn" disabled={!!busy} onClick={() => records("")}>
                      Check saved submissions
                    </button>
                  )}
                  {saved && (
                    <button
                      type="button"
                      disabled={!!busy}
                      className="saved text-btn"
                      onClick={() => records(saved)}
                    >
                      View saved submission #{saved}
                    </button>
                  )}
                </section>
              </div>
              <p className="footnote">
                <Terminal />
                Ctrl/Cmd + Enter submits your code. Hidden case output stays private.
              </p>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function Site() {
  const [session, setSession] = useState<Session>();
  const [expired, setExpired] = useState(false);
  return session ? (
    <Lab
      session={session}
      leave={(ended) => {
        if (!ended)
          history.replaceState(null, "", location.pathname + location.search);
        setExpired(ended);
        setSession(undefined);
      }}
    />
  ) : (
    <Login expired={expired} enter={setSession} />
  );
}
createRoot(document.getElementById("root")!).render(<Site />);
