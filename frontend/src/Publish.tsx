import { useState } from "react";
import { CircleCheck, Send } from "lucide-react";
import { request, RequestFailure, type Problem } from "./api";
import { Heading } from "./ui";

type Props = {
  token: string;
  busy: boolean;
  perform: (label: string, work: () => Promise<void>) => Promise<void>;
  open: (id: number) => void;
};

export function Publish({ token, busy, perform, open }: Props) {
  const [created, setCreated] = useState<Problem>();
  const [validation, setValidation] = useState("");

  async function publish(form: HTMLFormElement) {
    const fields = Object.fromEntries(new FormData(form));
    const { title, exampleInput, exampleOutput } = fields;
    if (!String(title).trim()) return setValidation("Enter a problem title.");
    if (!String(exampleInput).trim())
      return setValidation("Enter one line of example input.");
    if (exampleInput !== exampleOutput)
      return setValidation(
        "Echo output must match the input exactly, including spaces.",
      );
    setValidation("");
    await perform("Publishing problem…", async () => {
      try {
        const { problem } = await request<{ problem: Problem }>(
          "/problems",
          token,
          fields,
        );
        if (
          !Number.isInteger(problem.id) ||
          problem.id < 1 ||
          problem.id > 4294967295 ||
          problem.title !== title
        )
          throw new Error();
        setCreated(problem);
      } catch (error) {
        if (error instanceof RequestFailure) {
          if (error.status === 401) throw error;
          if (error.status === 403)
            throw new RequestFailure(
              "Instructor access required. Sign in again.",
            );
          if (error.status === 400)
            throw new RequestFailure(
              "Check the title and matching single-line examples.",
            );
          if (error.status === 409)
            throw new RequestFailure(
              "This problem already exists. Check the catalogue.",
            );
        }
        throw new RequestFailure(
          "Publication could not be confirmed. Check the catalogue before retrying.",
        );
      }
    });
  }

  return (
    <div className="publication">
      <Heading title="Publish problem">
        {created
          ? "Your exercise is in the catalogue."
          : "Publish a new Echo exercise for students. All fields are required."}
      </Heading>
      {created ? (
        <section className="panel form-panel">
          <p className="activity good" role="status">
            <CircleCheck size={18} />
            Published #{created.id} · {created.title}
          </p>
          <div className="actions">
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => open(created.id)}
            >
              Open published problem
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => setCreated(undefined)}
            >
              Publish another
            </button>
          </div>
        </section>
      ) : (
        <form
          className="panel form-panel"
          onSubmit={(event) => {
            event.preventDefault();
            void publish(event.currentTarget);
          }}
        >
          <label>
            Problem title
            <input
              name="title"
              aria-describedby="title-help"
              required
              maxLength={120}
              placeholder="Echo lab"
              disabled={busy}
            />
          </label>
          <span id="title-help" className="muted">
            Use up to 120 characters.
          </span>
          <div className="form-grid">
            <label>
              Judge configuration
              <select name="configuration" disabled={busy} required>
                <option value="echo">Echo · C / C++</option>
              </select>
            </label>
            <label>
              Problem statement
              <input name="description" value="Echo the input line." readOnly />
            </label>
          </div>
          <p className="muted">
            The Linux judge supports this statement with the approved Echo
            programs only.
          </p>
          <h2>Public example</h2>
          <p id="example-help" className="muted">
            Enter the same line in both fields, up to 256 characters. The final
            newline is implied.
          </p>
          <div className="form-grid">
            <label>
              Example input
              <input
                name="exampleInput"
                className="mono"
                aria-describedby="example-help"
                required
                maxLength={256}
                disabled={busy}
              />
            </label>
            <label>
              Example output
              <input
                name="exampleOutput"
                className="mono"
                aria-describedby="example-help"
                required
                maxLength={256}
                disabled={busy}
              />
            </label>
          </div>
          {validation && (
            <p className="inline-error" role="alert">
              {validation}
            </p>
          )}
          <button className="btn primary" disabled={busy}>
            <Send size={16} />
            {busy ? "Please wait…" : "Publish problem"}
          </button>
        </form>
      )}
    </div>
  );
}
