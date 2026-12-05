// herdr-max: Ask aside. Select text in a pane, press the key, and the same agent opens in a
// new pane to the right with the selection typed into its prompt, waiting for Enter.
// A Claude pane is forked (--resume <its session> --fork-session), so the new one knows the
// whole conversation; every prompt also ends with a pointer to the source terminal, which
// any agent in Herdr can read with `hc read`.
// The text travels by clipboard, because a paste is the only input that doesn't also press Enter.
import { run, exec, hc, focused, panes, terminals, agents, knownAgents, notify, terminalRows } from "herdr";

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

// What the clipboard holds: a mouse selection lands there on release (copy_on_select),
// and a program that draws its own selection copies through OSC 52.
async function clipboardText() {
  const tries = [["wl-paste", ["-n"]], ["xclip", ["-o", "-selection", "clipboard"]], ["pbpaste", []]];
  for (const [cmd, args] of tries) {
    try {
      const r = await exec(cmd, args, { timeout: 2000 });
      if (r.code === 0) return r.stdout;
    } catch {}
  }
  return "";
}

async function setClipboard(text) {
  const r = await exec("sh", ["-c", 'printf %s "$1" | wl-copy 2>/dev/null || printf %s "$1" | xclip -selection clipboard 2>/dev/null || printf %s "$1" | pbcopy', "_", text], { timeout: 3000 });
  return r.code === 0;
}

// The Claude session running in a terminal: Claude Code writes ~/.claude/sessions/<pid>.json
// for each running process, so match those pids against the terminal's process tree.
async function claudeSession(terminal) {
  try {
    const root = JSON.parse((await hc(["get", terminal])).stdout).pid;
    if (!root) return null;
    const kids = new Map();
    for (const line of (await exec("ps", ["-e", "-o", "pid=,ppid="])).stdout.split("\n")) {
      const [pid, ppid] = line.trim().split(/\s+/).map(Number);
      if (pid) kids.set(ppid, [...(kids.get(ppid) ?? []), pid]);
    }
    const tree = new Set([root]);
    for (const pid of tree) for (const k of kids.get(pid) ?? []) tree.add(k);
    const raw = (await exec("sh", ["-c", 'for f in "$HOME"/.claude/sessions/*.json; do [ -f "$f" ] && cat "$f" && echo; done'])).stdout;
    const live = raw.split("\n").flatMap((l) => {
      try {
        const s = JSON.parse(l);
        return tree.has(s.pid) && s.sessionId ? [s] : [];
      } catch {
        return [];
      }
    });
    live.sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
    return live[0]?.sessionId ?? null;
  } catch {
    return null;
  }
}

// The command that starts the source pane's agent, or Claude's when the pane runs none.
// A Claude pane with a session we can find is forked instead of started fresh.
async function agentArgv(f) {
  const here = agents().find((a) => a.pane === f.pane);
  const key = here?.program?.key;
  let list = [];
  try {
    list = await knownAgents();
  } catch {}
  const pick = list.find((k) => k.key === key && k.installed) ?? list.find((k) => k.key === "claude" && k.installed);
  if (!pick?.run) return null;
  if (key === "claude" && pick.key === "claude") {
    const session = await claudeSession(f.terminal);
    if (session) return [...pick.run, "--resume", session, "--fork-session"];
  }
  return pick.run;
}

const count = (hay, needle) => (needle ? hay.split(needle).length - 1 : 0);

let busy = false;

export async function askAside(cx) {
  if (busy) return;
  const f = focused();
  if (!f?.terminal || !f.pane) return;
  // focused() can miss a mouse selection that terminals() still has; the clipboard
  // covers a selection Herdr never saw.
  const sel = f.selection ?? terminals().find((t) => (t.terminal ?? t.id) === f.terminal)?.selection ?? null;
  busy = true;
  try {
    const text = sel ? selectionText(f.terminal, sel) : (await clipboardText()).trim();
    if (!text) {
      notify({ title: "Select some text first", body: "Ask aside sends the selection to a new agent pane.", level: "info", timeout: 3000 });
      return;
    }
    const argv = await agentArgv(f);
    if (!argv) {
      notify({ title: "No agent to start", body: "Ask aside found no installed agent.", level: "warning" });
      return;
    }
    const snippet = text.split("\n")[0].trim().slice(0, 16);
    const where = f.cwd ? ` in ${f.cwd.replace(/^\/home\/[^/]+|^\/Users\/[^/]+/, "~")}` : "";
    const pointer = `(Selected from Herdr terminal ${f.terminal}${where}. For more of where it came from: hc read ${f.terminal} --lines 200)`;
    if (!(await setClipboard(`${text}\n\n${pointer}`))) {
      notify({ title: "Ask aside failed", body: "Couldn't write the clipboard (wl-copy, xclip or pbcopy).", level: "error" });
      return;
    }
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
    // A fork shows the old conversation, which may hold the snippet already: count, don't search.
    const seen = (t) => count(t, snippet) + count(t, "[Pasted text") + count(t, "hc read " + f.terminal);
    for (let tries = 0; tries < 4; tries++) {
      const before = seen(screen(fresh.terminal) ?? "");
      run("pane.focus", { pane: fresh.pane });
      run("terminal.paste");
      const landed = await waitFor(cx, () => seen(screen(fresh.terminal) ?? "") > before, 1200);
      if (landed) return;
    }
  } catch (e) {
    notify({ title: "Ask aside failed", body: String(e?.message ?? e), level: "error" });
  } finally {
    busy = false;
  }
}
