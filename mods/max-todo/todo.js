// The todo file: a Markdown checklist people and agents both edit by hand.
//   - [ ] Fix the invoice footer due:2026-12-10
//   - [x] Rename onboarding step 3 done:2026-12-07 → ABC-12
//     Notes are the indented lines under a todo; they move and go with it.
// Every change rewrites only the one line it touches, found again by its text, so an edit made
// meanwhile by hand or by an agent is never lost. Pure: no Herdr imports, so `node --test` runs it.

const TASK = /^(\s*[-*+] \[)([ xX])(\] ?)(.*)$/;
const DUE = /(?:^|\s)due:(\d{4}-\d{2}-\d{2})(?=\s|$)/;
const DONE_ON = /(?:^|\s)done:(\d{4}-\d{2}-\d{2})(?=\s|$)/;
const REF = /\s*→\s*(\S+)\s*$/;

const lineOf = (raw) => (raw.endsWith("\r") ? raw.slice(0, -1) : raw);

function readBody(body) {
  let rest = body;
  const ref = rest.match(REF)?.[1] ?? null;
  if (ref) rest = rest.replace(REF, "");
  const due = rest.match(DUE)?.[1] ?? null;
  const doneOn = rest.match(DONE_ON)?.[1] ?? null;
  rest = rest.replace(DUE, " ").replace(DONE_ON, " ");
  return { text: rest.replace(/\s+/g, " ").trim(), due, doneOn, ref };
}

const indentOf = (line) => line.match(/^\s*/)[0].length;

// How many lines under task line `i` are its notes: deeper-indented lines that aren't todos,
// with blank lines between them counted only when a note follows.
function noteCount(lines, i) {
  const own = indentOf(lineOf(lines[i]));
  let count = 0;
  for (let j = i + 1; j < lines.length; j++) {
    const line = lineOf(lines[j]);
    if (!line.trim()) continue;
    if (indentOf(line) <= own || TASK.test(line)) break;
    count = j - i;
  }
  return count;
}

function readNotes(lines, i, count) {
  const cut = indentOf(lineOf(lines[i])) + 2;
  return lines
    .slice(i + 1, i + 1 + count)
    .map((raw) => {
      const line = lineOf(raw);
      return line.slice(Math.min(cut, indentOf(line)));
    })
    .join("\n");
}

export function parse(text) {
  const lines = (text ?? "").split("\n");
  const tasks = [];
  lines.forEach((raw, index) => {
    const line = lineOf(raw);
    const m = line.match(TASK);
    if (!m) return;
    const notes = readNotes(lines, index, noteCount(lines, index));
    tasks.push({ index, line, prefix: m[1], done: m[2] !== " ", ...readBody(m[4]), notes });
  });
  return { lines, tasks };
}

function compose(prefix, done, { text, due, doneOn, ref }) {
  const open = prefix.endsWith("[") ? prefix : `${prefix}[`;
  return `${open}${done ? "x" : " "}] ${text}${due ? ` due:${due}` : ""}${done && doneOn ? ` done:${doneOn}` : ""}${ref ? ` → ${ref}` : ""}`;
}

// Where `task` is in `text` now: its own line if unchanged, else the same line nearest to it.
function locate(lines, task) {
  if (lineOf(lines[task.index] ?? "") === task.line) return task.index;
  let best = -1;
  lines.forEach((raw, i) => {
    if (lineOf(raw) === task.line && (best < 0 || Math.abs(i - task.index) < Math.abs(best - task.index))) best = i;
  });
  return best < 0 ? null : best;
}

// The task as it is in `text` now, or null when its line is gone.
export function findTask(text, task) {
  const i = locate((text ?? "").split("\n"), task);
  return i === null ? null : parse(text).tasks.find((t) => t.index === i) ?? null;
}

// Replaces the task's line with `next(current)`, or drops it and its notes when `next` returns
// null. Returns the new file, or null when the line is no longer there.
function rewrite(text, task, next) {
  const lines = text.split("\n");
  const i = locate(lines, task);
  if (i === null) return null;
  const cr = lines[i].endsWith("\r") ? "\r" : "";
  const current = parse(lineOf(lines[i])).tasks[0];
  const out = next(current);
  if (out === null) lines.splice(i, 1 + noteCount(lines, i));
  else lines[i] = out + cr;
  return lines.join("\n");
}

export const toggle = (text, task, today) =>
  rewrite(text, task, (t) => compose(t.prefix, !t.done, { ...t, doneOn: t.done ? null : today }));

export const editTask = (text, task, body, due) =>
  rewrite(text, task, (t) => compose(t.prefix, t.done, { ...t, text: body, due }));

export const setDue = (text, task, due) => rewrite(text, task, (t) => compose(t.prefix, t.done, { ...t, due }));

export const removeTask = (text, task) => rewrite(text, task, () => null);

// Replaces the todo's notes; empty notes remove them.
export function setNotes(text, task, notes) {
  const lines = text.split("\n");
  const i = locate(lines, task);
  if (i === null) return null;
  const cr = lines[i].endsWith("\r") ? "\r" : "";
  const pad = " ".repeat(indentOf(lineOf(lines[i])) + 2);
  const body = notes.replace(/\r/g, "").replace(/\s+$/, "").replace(/^(\s*\n)+/, "");
  const next = body.trim() ? body.split("\n").map((l) => (l.trim() ? pad + l.trimEnd() : "") + cr) : [];
  lines.splice(i + 1, noteCount(lines, i), ...next);
  return lines.join("\n");
}

export function clearDone(text) {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lineOf(lines[i]).match(TASK);
    if (m && m[2] !== " ") lines.splice(i, 1 + noteCount(lines, i));
  }
  return lines.join("\n");
}

export function appendTask(text, body, due) {
  const line = compose("- [", false, { text: body, due });
  if (!text) return `${line}\n`;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return `${text.endsWith("\n") ? text : text + eol}${line}${eol}`;
}

// ── Dates: local calendar days as YYYY-MM-DD, compared as strings ────────────

const pad = (n) => String(n).padStart(2, "0");
export const dayString = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = (day) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day, n) => fromUtc(utc(day) + n * 86400000);
const weekday = (day) => new Date(utc(day)).getUTCDay();
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayOfWeek(word) {
  const w = word.toLowerCase();
  if (w.length < 3) return -1;
  return DAYS.findIndex((d, i) => w.startsWith(d) && ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"][i].startsWith(w));
}

function month(word) {
  const w = word.toLowerCase();
  if (w.length < 3) return -1;
  return MONTHS.findIndex((m, i) => w.startsWith(m) && ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"][i].startsWith(w.replace(/\.$/, "")));
}

function monthDay(m, d, today) {
  if (m < 0 || !(d >= 1 && d <= 31)) return null;
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const day = `${y}-${pad(m + 1)}-${pad(d)}`;
    if (fromUtc(utc(day)) !== day) return null; // Feb 30 and the like
    if (day >= today) return day;
  }
  return null;
}

// A date said in the last one to three words, and how many words it took.
function trailingDate(words, today) {
  const at = (n) => words.slice(-n).map((w) => w.toLowerCase());
  if (words.length >= 3) {
    const [a, b, c] = at(3);
    const n = Number(b);
    if (a === "in" && n > 0 && /^(d|days?)$/.test(c)) return [addDays(today, n), 3];
    if (a === "in" && n > 0 && /^(w|weeks?)$/.test(c)) return [addDays(today, 7 * n), 3];
  }
  if (words.length >= 2) {
    const [a, b] = at(2);
    if (a === "next" && b === "week") return [addDays(today, ((8 - weekday(today)) % 7) || 7), 2];
    const span = b.match(/^(\d+)(d|w)$/);
    if (a === "in" && span) return [addDays(today, Number(span[1]) * (span[2] === "w" ? 7 : 1)), 2];
    const md = monthDay(month(a), Number(b), today) ?? monthDay(month(b), Number(a), today);
    if (md) return [md, 2];
  }
  const [w] = at(1);
  if (w === "today" || w === "tod") return [today, 1];
  if (w === "tomorrow" || w === "tmrw" || w === "tmr") return [addDays(today, 1), 1];
  const span = w.match(/^\+(\d+)(d|w)$/);
  if (span) return [addDays(today, Number(span[1]) * (span[2] === "w" ? 7 : 1)), 1];
  if (/^\d{4}-\d{2}-\d{2}$/.test(w) && fromUtc(utc(w)) === w) return [w, 1];
  const dow = dayOfWeek(w);
  if (dow >= 0) return [addDays(today, (dow - weekday(today) + 7) % 7), 1];
  return null;
}

// What the add box means: a todo, and a due date if one was written last (or as due:…).
export function quickAdd(input, today) {
  let text = input.trim();
  const tagged = text.match(DUE);
  if (tagged) return { text: text.replace(DUE, " ").replace(/\s+/g, " ").trim(), due: tagged[1] };
  const words = text.split(/\s+/).filter(Boolean);
  const found = trailingDate(words, today);
  if (!found || found[1] >= words.length) return { text: words.join(" "), due: null };
  return { text: words.slice(0, -found[1]).join(" "), due: found[0] };
}

// What each quick due choice means today. Next week is next Monday, as typing "next week" says.
export const dueChoices = (today) => ({
  today,
  tomorrow: addDays(today, 1),
  week: addDays(today, ((8 - weekday(today)) % 7) || 7),
  none: null,
});

export function dueLabel(due, today) {
  const n = daysBetween(today, due);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (n > 1 && n < 7) return DAY_NAMES[weekday(due)];
  const [y, m, d] = due.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${d}${String(y) === today.slice(0, 4) ? "" : ` ${y}`}`;
}

export const GROUPS = [
  ["overdue", "Overdue"],
  ["today", "Today"],
  ["upcoming", "Upcoming"],
  ["someday", "No date"],
  ["done", "Done"],
];

// The list as the panel shows it; empty groups are left out.
export function groups(tasks, today) {
  const by = Object.fromEntries(GROUPS.map(([k]) => [k, []]));
  for (const t of tasks) {
    if (t.done) by.done.push(t);
    else if (!t.due) by.someday.push(t);
    else if (t.due < today) by.overdue.push(t);
    else if (t.due === today) by.today.push(t);
    else by.upcoming.push(t);
  }
  by.overdue.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  by.upcoming.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return GROUPS.filter(([k]) => by[k].length).map(([key, label]) => ({ key, label, tasks: by[key] }));
}
