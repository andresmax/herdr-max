// The todo file's parser and dates: they rewrite a file people and agents edit by hand,
// so every case here is about not losing a line. Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parse, toggle, editTask, setDue, removeTask, clearDone, appendTask,
  quickAdd, addDays, dueLabel, groups,
} from "../mods/max-todo/todo.js";

const TODAY = "2026-12-07"; // a Monday

test("parse reads open and done tasks with their tokens, and leaves other lines alone", () => {
  const file = "# Notes\n\nfree text\n- [ ] Fix footer due:2026-12-10\n  * [x] Rename step done:2026-12-07 → ABC-12\n- not a task\n";
  const { tasks } = parse(file);
  assert.equal(tasks.length, 2);
  assert.deepEqual(
    { text: tasks[0].text, due: tasks[0].due, done: tasks[0].done, index: tasks[0].index },
    { text: "Fix footer", due: "2026-12-10", done: false, index: 3 },
  );
  assert.deepEqual(
    { text: tasks[1].text, doneOn: tasks[1].doneOn, ref: tasks[1].ref, done: tasks[1].done },
    { text: "Rename step", doneOn: "2026-12-07", ref: "ABC-12", done: true },
  );
});

test("toggle checks a task off with today's date and keeps every other line byte for byte", () => {
  const file = "# Notes\r\n- [ ] One\r\n  - [ ] Two due:2026-12-09\r\nlast line, no newline";
  const two = parse(file).tasks[1];
  const out = toggle(file, two, TODAY);
  assert.equal(out, "# Notes\r\n- [ ] One\r\n  - [x] Two due:2026-12-09 done:2026-12-07\r\nlast line, no newline");
  const back = toggle(out, parse(out).tasks[1], TODAY);
  assert.equal(back, file);
});

test("a write finds its line by text when the file moved underneath it", () => {
  const file = "- [ ] One\n- [ ] Two\n";
  const two = parse(file).tasks[1];
  const moved = "- [ ] New from an agent\n- [ ] One\n- [ ] Two\n";
  assert.equal(toggle(moved, two, TODAY), "- [ ] New from an agent\n- [ ] One\n- [x] Two done:2026-12-07\n");
});

test("a write whose line is gone changes nothing and says so", () => {
  const file = "- [ ] One\n";
  const one = parse(file).tasks[0];
  assert.equal(toggle("- [ ] Something else\n", one, TODAY), null);
  assert.equal(removeTask("- [ ] Something else\n", one), null);
});

test("two identical lines: the write takes the one at the task's own index", () => {
  const file = "- [ ] Same\n- [ ] Same\n";
  const second = parse(file).tasks[1];
  assert.equal(toggle(file, second, TODAY), "- [ ] Same\n- [x] Same done:2026-12-07\n");
});

test("edit, due and delete keep the bullet and indent", () => {
  const file = "  * [ ] Old text → ABC-1\n";
  const t = parse(file).tasks[0];
  assert.equal(editTask(file, t, "New text", "2026-12-12"), "  * [ ] New text due:2026-12-12 → ABC-1\n");
  assert.equal(setDue(file, t, "2026-12-08"), "  * [ ] Old text due:2026-12-08 → ABC-1\n");
  const dated = "- [ ] Thing due:2026-12-08\n";
  assert.equal(setDue(dated, parse(dated).tasks[0], null), "- [ ] Thing\n");
  assert.equal(removeTask("a\n- [ ] Thing\nb\n", parse("a\n- [ ] Thing\nb\n").tasks[0]), "a\nb\n");
});

test("clearDone drops done tasks only", () => {
  assert.equal(clearDone("# T\n- [x] a\n- [ ] b\n- [X] c\nnote\n"), "# T\n- [ ] b\nnote\n");
});

test("appendTask adds a line, creating the file or fixing a missing newline", () => {
  assert.equal(appendTask(null, "A", null), "- [ ] A\n");
  assert.equal(appendTask("", "A", "2026-12-08"), "- [ ] A due:2026-12-08\n");
  assert.equal(appendTask("- [ ] x", "A", null), "- [ ] x\n- [ ] A\n");
  assert.equal(appendTask("- [ ] x\r\n", "A", null), "- [ ] x\r\n- [ ] A\r\n");
});

test("quickAdd reads a date from the end only", () => {
  assert.deepEqual(quickAdd("Call the bank tomorrow", TODAY), { text: "Call the bank", due: "2026-12-08" });
  assert.deepEqual(quickAdd("Ship it today", TODAY), { text: "Ship it", due: TODAY });
  assert.deepEqual(quickAdd("Review fri", TODAY), { text: "Review", due: "2026-12-11" });
  assert.deepEqual(quickAdd("Standup monday", TODAY), { text: "Standup", due: TODAY });
  assert.deepEqual(quickAdd("Plan next week", TODAY), { text: "Plan", due: "2026-12-14" });
  assert.deepEqual(quickAdd("Taxes dec 12", TODAY), { text: "Taxes", due: "2026-12-12" });
  assert.deepEqual(quickAdd("Taxes 3 jan", TODAY), { text: "Taxes", due: "2027-01-03" });
  assert.deepEqual(quickAdd("Renew in 10d", TODAY), { text: "Renew", due: "2026-12-17" });
  assert.deepEqual(quickAdd("Renew in 2 weeks", TODAY), { text: "Renew", due: "2026-12-21" });
  assert.deepEqual(quickAdd("Thing 2027-02-01", TODAY), { text: "Thing", due: "2027-02-01" });
  assert.deepEqual(quickAdd("Thing due:2027-02-01 more", TODAY), { text: "Thing more", due: "2027-02-01" });
  assert.deepEqual(quickAdd("Call mon about the fri release", TODAY), { text: "Call mon about the fri release", due: null });
  assert.deepEqual(quickAdd("tomorrow", TODAY), { text: "tomorrow", due: null });
  assert.deepEqual(quickAdd("  plain  ", TODAY), { text: "plain", due: null });
});

test("dates are local calendar days, never shifted by time zone", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.equal(addDays("2026-03-08", 1), "2026-03-09"); // a DST change in the US
});

test("dueLabel says the day the way you'd say it", () => {
  assert.equal(dueLabel(TODAY, TODAY), "Today");
  assert.equal(dueLabel("2026-12-08", TODAY), "Tomorrow");
  assert.equal(dueLabel("2026-12-06", TODAY), "Yesterday");
  assert.equal(dueLabel("2026-12-11", TODAY), "Fri");
  assert.equal(dueLabel("2026-12-20", TODAY), "Dec 20");
  assert.equal(dueLabel("2026-11-30", TODAY), "Nov 30");
  assert.equal(dueLabel("2027-01-05", TODAY), "Jan 5 2027");
});

test("groups: overdue, today, upcoming by date, no date in file order, done last", () => {
  const file = [
    "- [ ] later due:2026-12-20",
    "- [ ] undated one",
    "- [ ] soon due:2026-12-09",
    "- [ ] late due:2026-12-01",
    "- [x] finished",
    "- [ ] now due:2026-12-07",
    "- [ ] undated two",
  ].join("\n");
  const g = groups(parse(file).tasks, TODAY);
  assert.deepEqual(g.map((x) => [x.key, x.tasks.map((t) => t.text)]), [
    ["overdue", ["late"]],
    ["today", ["now"]],
    ["upcoming", ["soon", "later"]],
    ["someday", ["undated one", "undated two"]],
    ["done", ["finished"]],
  ]);
});

test("the sidebar's Todos tab carries the same todo file code as the panel", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const name of ["todo.js", "list.js"]) {
    const panel = await readFile(new URL(`../mods/max-todo/${name}`, import.meta.url), "utf8");
    const sidebar = await readFile(new URL(`../mods/better-sidebar/views/todo/${name}`, import.meta.url), "utf8");
    assert.equal(sidebar, panel, `copy mods/max-todo/${name} to mods/better-sidebar/views/todo/`);
  }
});
