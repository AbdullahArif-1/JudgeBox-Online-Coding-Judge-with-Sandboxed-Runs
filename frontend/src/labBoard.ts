import { request, RequestFailure } from "./api";

type Entry = { rank: number; displayName: string; score: number };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function scores(entries: Entry[]) {
  const table = node("table");
  table.setAttribute("aria-label", "Lab standings");
  const header = table.createTHead().insertRow();
  for (const label of ["Rank", "Student", "Solved"]) {
    const th = node("th", label);
    th.scope = "col";
    header.append(th);
  }
  const body = table.createTBody();
  for (const { rank, displayName, score } of entries) {
    const row = body.insertRow();
    const badge = node("span", String(rank));
    if (rank === 1) badge.className = "lab-first";
    row.insertCell().append(badge);
    row.insertCell().textContent = displayName;
    row.insertCell().textContent = String(score);
  }
  return table;
}

// Own just this subtree. Discard late results on lab switch or sign-out.
export function mountLabBoard(host: HTMLElement, token: string, onExpired: () => void) {
  const board = node("section");
  board.className = "lab-board";
  const title = node("h1", "Lab leaderboard");
  const description = node("p", "Each solved problem earns one point. Repeat accepts add no points. Equal scores share a rank.");
  const tools = node("div");
  tools.className = "lab-tools";
  const labs = node("select");
  labs.setAttribute("aria-label", "Select lab");
  for (const id of ["1", "2"]) labs.add(new Option("Lab " + id, id));
  const refresh = node("button", "Refresh");
  refresh.className = "btn";
  refresh.type = "button";
  tools.append(labs, refresh);
  const results = node("div");
  results.className = "lab-results";
  results.setAttribute("aria-live", "polite");
  board.append(title, description, tools, results);
  host.replaceChildren(board);
  let generation = 0;
  async function load() {
    const current = ++generation;
    refresh.disabled = true;
    refresh.textContent = "Refresh";
    results.replaceChildren(node("p", "Loading standings…"));
    try {
      const { entries } = await request<{ entries: Entry[] }>(
        "/leaderboard?labId=" + labs.value, token,
      );
      if (current !== generation) return;
      if (!Array.isArray(entries)) throw new Error();
      results.replaceChildren(entries.length ? scores(entries) :
        node("p", "No solves yet. The first accepted solution will appear here."));
    } catch (error) {
      if (current !== generation) return;
      if (error instanceof RequestFailure && error.status === 401) {
        onExpired();
        return;
      }
      const message = node("p", "Could not load standings. Check your connection and retry.");
      message.setAttribute("role", "alert");
      results.replaceChildren(message);
      refresh.textContent = "Retry";
    } finally {
      if (current === generation) refresh.disabled = false;
    }
  }
  labs.onchange = refresh.onclick = load;
  void load();
  return () => {
    generation++;
    host.replaceChildren();
  };
}
