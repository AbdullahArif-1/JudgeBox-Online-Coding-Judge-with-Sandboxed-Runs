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
  const [custom, setCustom] = useState(true);
  const [count, setCount] = useState(1);
  const [created, setCreated] = useState<Problem>();
  const [validation, setValidation] = useState("");

  async function publish(form: HTMLFormElement) {
    const data = new FormData(form);
    const fields = {
      title: data.get("title"), configuration: data.get("configuration"),
      description: data.get("description"), exampleInput: data.get("exampleInput"),
      exampleOutput: data.get("exampleOutput"),
      ...(custom ? {hiddenCases: Array.from({length: count}, (_, i) => ({
        input: data.get("input" + i), output: data.get("output" + i),
      }))} : {}),
    };
    const { title, exampleInput, exampleOutput } = fields;
    if (!String(title).trim()) return setValidation("Enter a problem title.");
    if (!custom && !String(exampleInput).trim())
      return setValidation("Enter one line of example input.");
    if (!custom && exampleInput !== exampleOutput)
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
              "Check the statement, examples and case size limits.",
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
          : "Students see the statement and example. Only the judge sees hidden cases."}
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
              placeholder="Double a number"
              disabled={busy}
            />
          </label>
          <span id="title-help" className="muted">
            Use up to 120 characters.
          </span>
          <div className="form-grid">
            <label>
              Judge configuration
              <select name="configuration" disabled={busy} value={custom ? "custom" : "echo"}
                onChange={(e) => {setCustom(e.target.value === "custom"); setValidation("");}}>
                <option value="custom">Custom · C / C++</option>
                <option value="echo">Echo · C / C++</option>
              </select>
            </label>
            {custom && <label>Hidden case count
              <select value={count} disabled={busy} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({length: 8}, (_, n) => <option key={n}>{n}</option>)}
              </select>
            </label>}
          </div>
          <label>Problem statement
            {custom ? <textarea required name="description" maxLength={4095} disabled={busy}
              placeholder="Describe the task, input format and expected output."/> :
              <input name="description" value="Echo the input line." readOnly />}
          </label>
          <h2>Public example</h2>
          <p className="muted">
            {custom ? "The judge runs the example first. Each field allows 4095 UTF-8 bytes, with 32 KiB total for cases including headers. Nonempty text gets a final newline if missing." :
            "Enter the same line in both fields, up to 256 characters. The final newline is implied."}
          </p>
          <div className="form-grid">
            <label>Example input
              <textarea name="exampleInput" className="mono" required={!custom}
                maxLength={custom ? 4095 : 256} disabled={busy}/>
            </label>
            <label>Example output
              <textarea name="exampleOutput" className="mono" required={!custom}
                maxLength={custom ? 4095 : 256} disabled={busy}/>
            </label>
          </div>
          {custom && Array.from({length: count}, (_, i) => (
            <div key={i} className="form-grid">
              <label>Hidden input {i+1}
                <textarea className="mono" name={"input"+i} maxLength={4095} disabled={busy}/>
              </label>
              <label>Expected output {i+1}
                <textarea className="mono" name={"output"+i} maxLength={4095} disabled={busy}/>
              </label>
            </div>
          ))}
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
