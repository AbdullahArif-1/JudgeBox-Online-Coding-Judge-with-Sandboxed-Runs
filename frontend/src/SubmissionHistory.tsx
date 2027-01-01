import { useEffect, useState } from "react";
import { explain, request, RequestFailure, type Submission } from "./api";
import "./history.css";

type Attempt = Pick<Submission, "id" | "problemId" | "language" | "status"> & {
  title: string;
  createdAt: string;
  verdict?: string;
};

export function SubmissionHistory({ token, open, busy, onExpired }: {
  token: string;
  open: (id: string) => void;
  busy: boolean;
  onExpired: () => void;
}) {
  const [rows, setRows] = useState<Attempt[]>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    request<{ submissions: Attempt[] }>("/submissions", token)
      .then(({ submissions }) => {
        if (!Array.isArray(submissions)) throw new Error();
        if (active) setRows(submissions);
      })
      .catch((e) => {
        if (!active) return;
        if (e instanceof RequestFailure && e.status === 401) onExpired();
        else setError(explain(e));
      });
    return () => { active = false; };
  }, [token, refresh, onExpired]);

  return (
    <section className="attempts panel" aria-label="Your attempts">
      <div className="pane-title">
        Your attempts
        <button className="btn right" disabled={busy || (!error && !rows)}
          onClick={() => {
            setError("");
            setRows(undefined);
            setRefresh(n => n + 1);
          }}>
          Refresh history
        </button>
      </div>
      {error ? <p role="alert">{error}</p> :
        !rows ? <p role="status">Loading history…</p> :
        !rows.length ? <p>No submissions yet.</p> :
        rows.map(row => (
          <button className="attempt" key={row.id} disabled={busy}
            onClick={() => open(String(row.id))}>
            <span>
              <strong>#{row.id} · {row.title}</strong>
              <small>Problem {row.problemId} · {row.language === "cpp" ? "C++" : "C"} · {" "}
                <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString()}</time>
              </small>
            </span>
            <strong data-verdict={row.verdict ?? row.status}>{row.verdict ?? row.status}</strong>
          </button>
        ))}
    </section>
  );
}
