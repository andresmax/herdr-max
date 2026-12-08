// herdr-max: the Todos tab. The open todos of every space whose repo keeps a list (the
// TODO.md the Todo panel shows), under each space's name, soonest first. A worktree shares its
// repo's list, so a repo shows once. Clicking a todo goes to its space and opens the Todo panel;
// the box checks it off in place. The files in ./todo/ are copies of max-todo's.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, spaces, panes, run, layout, readTextFile, checking } from "herdr";
import { parse, toggle, groups, dueLabel, dayString } from "./todo/todo.js";
import { findList, changeList } from "./todo/list.js";
import { TEXT, GroupHeader } from "./ui.js";

const POLL_MS = 1000;
const READ_SHOWN_MS = 10000;
const READ_HIDDEN_MS = 60000;

const trim = (path) => (path ?? "").replace(/\/+$/, "");

// The layout nodes from the root down to the Todo panel's block, or null when there is none.
function pathTo(node, mod) {
  if (!node || node.content?.mod === mod) return node ? [node] : null;
  for (const child of node.children ?? []) {
    const rest = pathTo(child, mod);
    if (rest) return [node, ...rest];
  }
  return null;
}

function showTodoPanel() {
  const path = pathTo(layout(), "max-todo");
  if (!path) return;
  path.forEach((node, i) => {
    const next = path[i + 1];
    if (node.type === "stack" && next && (node.active ?? node.children[0]?.id) !== next.id)
      run("layout.select", { stack: node.id, child: next.id });
    if (node.hidden) run("layout.show", { id: node.id });
  });
}

export class Todos {
  // `shown` says whether the tab is on screen; hidden, it still reads now and then for its count.
  init(shown, cx) {
    this.shown = shown;
    this.found = new Map(); // "machine:folder" → its list, or null outside one
    this.lists = undefined;
    this.folded = new Set(JSON.parse(localStorage.getItem("todos.folded") ?? "[]"));
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      const every = this.shown() ? READ_SHOWN_MS : READ_HIDDEN_MS;
      if (Date.now() - (this.readAt ?? 0) > every) this.refresh(cx);
    });
    this.refresh(cx);
  }

  // Due today or overdue, across every list: the tab's count.
  dueCount() {
    const today = dayString();
    return (this.lists ?? []).reduce((n, l) => n + l.tasks.filter((t) => t.due && t.due <= today).length, 0);
  }

  refresh(cx) {
    if (this.reading) return void (this.again = true);
    this.reading = true;
    this.readAt = Date.now();
    cx.spawn(async (cx) => {
      try {
        this.lists = await this.readAll();
      } catch (e) {
        this.error = e.message || String(e);
      } finally {
        this.reading = false;
      }
      cx.notify();
      if (this.again) {
        this.again = false;
        this.refresh(cx);
      }
    });
  }

  async readAll() {
    const sp = spaces();
    const spaceByTab = new Map(sp.flatMap((w) => (w.tabs ?? []).map((tab) => [tab.id, w])));
    const firstCwd = new Map();
    for (const p of panes()) {
      const w = p.cwd && spaceByTab.get(p.tab);
      if (w && !firstCwd.has(w.id)) firstCwd.set(w.id, p.cwd);
    }
    // Each space's list, found once per folder; spaces of one repo land on the same file.
    const byFile = new Map();
    for (const w of sp) {
      const folder = firstCwd.get(w.id) || w.folder;
      if (!folder) continue;
      const key = `${w.machine ?? "local"}:${folder}`;
      if (!this.found.has(key)) {
        let list = null;
        try {
          list = await findList({ folder, machine: w.machine });
        } catch {}
        this.found.set(key, list);
      }
      const list = this.found.get(key);
      if (!list) continue;
      const file = `${list.on ?? "local"}:${list.path}`;
      if (!byFile.has(file)) byFile.set(file, { file, list, spaces: [] });
      byFile.get(file).spaces.push(w);
    }
    const today = dayString();
    const out = [];
    for (const entry of byFile.values()) {
      let text = null;
      try {
        text = await readTextFile(entry.list.path, { on: entry.list.on });
      } catch {}
      if (text === null) continue;
      const tasks = groups(parse(text).tasks, today)
        .filter((g) => g.key !== "done")
        .flatMap((g) => g.tasks);
      if (!tasks.length) continue;
      // Named and opened as the repo's main checkout when it's open, else its first space.
      const space = entry.spaces.find((w) => trim(w.folder) === trim(entry.list.root)) ?? entry.spaces[0];
      out.push({ ...entry, space, tasks });
    }
    return out;
  }

  fold(file, cx) {
    if (this.folded.has(file)) this.folded.delete(file);
    else this.folded.add(file);
    localStorage.setItem("todos.folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  open(entry) {
    run("space.select", { id: entry.space.id });
    showTodoPanel();
  }

  check(entry, task, cx) {
    // Gone from the list at once; the next read brings it back if the write didn't land.
    entry.tasks = entry.tasks.filter((t) => t !== task);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await changeList(entry.list, (fresh) => (fresh === null ? null : toggle(fresh, task, dayString())));
      } catch (e) {
        this.error = e.message || String(e);
      }
      this.refresh(cx);
    });
  }

  row(entry, task, today, t) {
    const id = `todos-${entry.file}-${task.index}`;
    const overdue = task.due && task.due < today;
    const tone = overdue ? t.ansi1 : task.due === today ? t.ansi3 : t.dim;
    return h_flex()
      .id(id)
      .flex_none()
      .items_start()
      .gap(8)
      .ml(4)
      .px(8)
      .py(4)
      .rounded(7)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(`Open in ${entry.space.name}`)
      .on_click(() => this.open(entry))
      .child(
        div()
          .id(`${id}-check`)
          .size(14)
          .mt(2)
          .flex_none()
          .rounded(4)
          .border_1()
          .border_color(overdue ? t.ansi1 : t.dim)
          .accessibility_label("Mark done")
          .hover((s) => s.border_color(t.foreground))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.check(entry, task, cx);
          }),
      )
      .child(div().flex_1().min_w(0).whitespace_normal().text_color(t.foreground).child(task.text))
      .when(Boolean(task.due), (el) =>
        el.child(div().flex_none().mt(1).text_size(TEXT.caption).text_color(tone).child(dueLabel(task.due, today))),
      );
  }

  render(t) {
    const body = v_flex().id("todos-list").flex_1().min_h(0).overflow_y_scrollbar().px(6).pb(10).gap(1);
    if (this.lists === undefined) return body.child(this.note("Reading your lists…", t));
    if (!this.lists.length)
      return body.child(this.note("No open todos in your spaces. Add one in the Todo panel on the right.", t));
    const today = dayString();
    this.lists.forEach((entry, i) => {
      const folded = this.folded.has(entry.file);
      body.child(
        GroupHeader({
          id: `todos-group-${entry.file}`,
          label: entry.space.name,
          count: entry.tasks.length,
          folded,
          divided: i > 0,
          onClick: (cx) => this.fold(entry.file, cx),
        }),
      );
      if (!folded) body.children(entry.tasks.map((task) => this.row(entry, task, today, t)));
    });
    return body;
  }

  note(text, t) {
    return div().px(10).py(8).whitespace_normal().text_size(TEXT.small).text_color(t.dim).child(text);
  }
}
