// herdr-max: Ask aside. Select text in a pane, press the key, and the same agent opens in a
// new pane to the right with the selection typed into its prompt, waiting for Enter.
// The text travels by clipboard: terminal.copy in the source pane, terminal.paste in the
// new one, because a paste is the only input that doesn't also press Enter.
import { run, focused, panes, agents, knownAgents, notify, terminalRows } from "herdr";

const READY_MS = 20_000; // how long to wait for the new agent to start
// An agent reports itself before its prompt box takes input, so the pane counts as
// ready once its screen has held still this long.
const STILL_MS = 900;

// No setTimeout in mods: waits go through the task's own timer.
const sleep = (cx, ms) => new Promise((r) => cx.timer.after(ms, () => r()));

async function waitFor(cx, fn, ms, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(cx, every);
  }
}

// A terminal's text from row `from` to `to`, joined by newlines (the view must be attached).
function rowsText(terminal, from, to) {
  const out = [];
  for (let r = from; r <= to; r += 128) {
    const got = terminalRows(terminal, r, Math.min(128, to - r + 1));
    if (!got) return null;
    for (const row of got.rows) out.push(row.cells.map((c) => c.text || " ").join("").trimEnd());
  }
  return out.join("\n");
}

function screen(terminal) {
  const total = terminalRows(terminal, 0, 1)?.total;
  return total ? rowsText(terminal, Math.max(0, total - 60), total - 1) : null;
}

// The selection's text, trimmed to its columns on the first and last rows.
function selectionText(terminal, sel) {
  let [a, b] = [sel.start, sel.end];
  if (b.row < a.row || (b.row === a.row && b.col < a.col)) [a, b] = [b, a];
  const lines = rowsText(terminal, a.row, b.row)?.split("\n");
  if (!lines) return "";
  lines[lines.length - 1] = lines[lines.length - 1].slice(0, b.col + 1);
  lines[0] = lines[0].slice(a.col);
  return lines.join("\n").trim();
}

// The command that starts the source pane's agent, or Claude's when the pane runs none.
async function agentArgv(pane) {
  const here = agents().find((a) => a.pane === pane);
  const key = here?.program?.key;
  let list = [];
  try {
    list = await knownAgents();
  } catch {}
  const pick = list.find((k) => k.key === key && k.installed) ?? list.find((k) => k.key === "claude" && k.installed);
  return pick?.run ?? null;
}

let busy = false;

export async function askAside(cx) {
  if (busy) return;
  const f = focused();
  if (!f?.terminal || !f.pane) return;
  if (!f.selection) {
    notify({ title: "Select some text first", body: "Ask aside sends the selection to a new agent pane.", level: "info", timeout: 3000 });
    return;
  }
  busy = true;
  try {
    const argv = await agentArgv(f.pane);
    if (!argv) {
      notify({ title: "No agent to start", body: "Ask aside found no installed agent.", level: "warning" });
      return;
    }
    const snippet = selectionText(f.terminal, f.selection).split("\n")[0].trim().slice(0, 16);
    run("terminal.copy");
    const before = new Set(panes().map((p) => p.pane));
    run("terminal.open", { argv, folder: f.cwd ?? undefined, place: "right" });
    const fresh = await waitFor(cx, () => panes().find((p) => p.tab === f.tab && !before.has(p.pane) && p.terminal), 5000);
    if (!fresh) return;
    await waitFor(cx, () => agents().find((a) => a.pane === fresh.pane), READY_MS);
    // Wait for the screen to hold still, then paste; check it landed, and paste again if not.
    let last = null;
    let stillSince = Date.now();
    await waitFor(cx, () => {
      const now = screen(fresh.terminal);
      if (now !== last) [last, stillSince] = [now, Date.now()];
      return now && Date.now() - stillSince >= STILL_MS;
    }, READY_MS);
    for (let tries = 0; tries < 4; tries++) {
      run("pane.focus", { pane: fresh.pane });
      run("terminal.paste");
      const landed = await waitFor(cx, () => {
        const now = screen(fresh.terminal) ?? "";
        return !snippet || now.includes(snippet) || now.includes("[Pasted text");
      }, 1200);
      if (landed) return;
    }
  } catch (e) {
    notify({ title: "Ask aside failed", body: String(e?.message ?? e), level: "error" });
  } finally {
    busy = false;
  }
}
