// Todo: the current repo's dump of things to do, kept in a Markdown checklist that never
// leaves this machine. The file is TODO.md in the main checkout (every worktree shares it),
// listed in .git/info/exclude as soon as it exists so it is never committed. A repo that already
// commits a TODO.md of its own gets TODO.local.md instead. People and agents edit it by hand
// too; todo.js rewrites only the line an action touches.
// A todo can go to an agent, into a new worktree, or to Claude's /issue, which shapes it into
// a tracker issue and checks the line off with the issue's key.
// Clicking a todo opens it on its own: its text, due date, notes (the indented lines under it)
// and what to hand it to. Its fields save when you press Enter or click anywhere else.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, TextareaState } from "gpui-base";
import {
  spaces, panes, agents, knownAgents, exec, hc, run, layout, layoutOptions, theme, shared, setShared,
  readTextFile, writeTextFile, checking, home, appHome,
} from "herdr";
import {
  parse, toggle, setDue, findTask, removeTask, clearDone, appendTask, quickAdd, dueChoices, dueLabel, groups,
  dayString,
} from "./todo.js";
import { menuMethods } from "./menus.js";
import { detailMethods } from "./detail.js";
import {
  Panel, PanelHeader, IconButton, GroupHeader, TextButton, TextField, Message, Busy, Icon, TEXT, codeFont, bare, CARD,
} from "./ui.js";

const CONTEXT_POLL_MS = 1000;
const READ_SHOWN_MS = 1500;
const READ_HIDDEN_MS = 10000;
const NOTICE_MS = 5000;
const DEFAULT_WORKTREE_ROOT = "~/.herdr/worktrees";
// Agents whose first prompt must come through a flag rather than a trailing argument.
const PROMPT_FLAG = { agy: "--prompt-interactive" };

function activeSpace() {
  const sp = spaces().find((s) => s.active);
  if (!sp) return null;
  const tab = sp.tabs?.find((t) => t.active)?.id;
  const candidates = panes().filter((p) => p.tab === tab && p.cwd);
  const current = candidates.find((p) => p.focused) ?? candidates[0];
  return { ...sp, folder: current?.cwd ?? sp.folder };
}

const contextKey = (sp) => (sp ? `${sp.machine ?? "local"}:${sp.id}:${sp.folder}` : "");

// Whether a mod's block is on screen: every parent shown, and the chosen child of any stack.
function panelShown(node, mod) {
  if (!node || node.hidden) return false;
  if (node.content?.mod === mod) return true;
  const children = node.children ?? [];
  if (node.type !== "stack") return children.some((child) => panelShown(child, mod));
  const active = children.find((child) => child.id === node.active) ?? children[0];
  return panelShown(active, mod);
}

const baseName = (path) => (path ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
const slug = (text) =>
  text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "todo";

// Where this space's list lives: the main checkout's root, so every worktree of a repo shares one.
async function findList(sp) {
  const on = sp.machine ?? null;
  const r = await exec("git", ["-C", sp.folder, "rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], { on });
  if (r.code !== 0) return { root: sp.folder, name: "TODO.md", path: `${sp.folder.replace(/\/$/, "")}/TODO.md`, git: null, on };
  const [common, top] = r.stdout.trim().split("\n");
  const root = common.endsWith("/.git") ? common.slice(0, -5) : top;
  const tracked = (await exec("git", ["-C", root, "ls-files", "--error-unmatch", "--", "TODO.md"], { on })).code === 0;
  const name = tracked ? "TODO.local.md" : "TODO.md";
  return { root, name, path: `${root}/${name}`, git: common, on };
}

function publishCount(spaceId, count) {
  if (!spaceId) return;
  const all = shared("herdr-max.counts") ?? {};
  const cur = all[spaceId] ?? {};
  if (cur.todo === count) return;
  setShared("herdr-max.counts", { ...all, [spaceId]: { ...cur, todo: count } });
}

const describe = (task) => `${task.text}${task.due ? ` (due ${task.due})` : ""}`;
const handoff = (task, list) =>
  `${describe(task)}\n\nThis is a todo from ${list.path}. When it's done, check its line off there: "- [ ]" becomes "- [x]", with done:<today's date, YYYY-MM-DD> added.`;
const issueAsk = (task, list) =>
  `/issue ${describe(task)}\n\nThis came from the todo list at ${list.path}. Once the issue is filed, check that line off there ("- [ ]" becomes "- [x]") and add " → <issue key>" to its end.`;

class Todo extends View {
  init(_props, cx) {
    this.menuFocus = cx.focus_handle();
    this.doneOpen = localStorage.getItem("done-open") === "1";
    this.add = InputState.new({ placeholder: "Add a todo · end with fri, tomorrow, dec 12…" });
    this.add.on("submit", (_e, cx) => this.addTask(cx));
    this.detailFocus = cx.focus_handle();
    this.title = InputState.new({ placeholder: "What needs doing" });
    this.title.on("focus", (_e, cx) => this.fieldFocus("title", true, cx));
    this.title.on("blur", (_e, cx) => this.fieldFocus("title", false, cx));
    this.title.on("submit", (_e, cx) => this.title.blur());
    this.notes = TextareaState.new({ placeholder: "Notes · context, links, what done looks like", rows: 4 });
    this.notes.set_auto_grow(4, 18);
    this.notes.on("focus", (_e, cx) => this.fieldFocus("notes", true, cx));
    this.notes.on("blur", (_e, cx) => this.fieldFocus("notes", false, cx));
    this.focused = {};
    if (checking()) return;
    cx.timer.every(CONTEXT_POLL_MS, (cx) => this.poll(cx));
    this.poll(cx);
  }

  poll(cx) {
    const sp = activeSpace();
    const key = contextKey(sp);
    if (key !== this.key) return this.follow(sp, key, cx);
    if (this.notice && Date.now() - this.noticeAt > NOTICE_MS) {
      this.notice = null;
      cx.notify();
    }
    const every = panelShown(layout(), "max-todo") ? READ_SHOWN_MS : READ_HIDDEN_MS;
    if (this.list && !this.reading && Date.now() - (this.readAt ?? 0) > every) this.read(cx);
  }

  // A new space or folder: find its list, read it, and learn which agents can start there.
  follow(sp, key, cx) {
    this.key = key;
    this.sp = sp;
    this.list = null;
    this.text = null;
    this.tasks = undefined;
    this.error = null;
    this.open = null;
    this.follow = null;
    this.openMenu = null;
    cx.notify();
    if (!sp?.folder) return;
    cx.spawn(async (cx) => {
      try {
        const list = await findList(sp);
        if (key !== this.key) return;
        this.list = list;
        await this.read(cx);
      } catch (e) {
        if (key === this.key) this.error = e.message || String(e);
      }
      cx.notify();
    });
    cx.spawn(async (cx) => {
      try {
        const known = await knownAgents({ on: sp.machine ?? null });
        if (key === this.key) this.newAgents = known.filter((a) => a.installed);
      } catch {
        this.newAgents = [];
      }
      cx.notify();
    });
  }

  async read(cx) {
    const list = this.list;
    if (!list) return;
    this.reading = true;
    const gen = this.gen ?? 0;
    try {
      const text = await readTextFile(list.path, { on: list.on });
      // A write landed meanwhile: this read may be from before it.
      if (list !== this.list || gen !== (this.gen ?? 0)) return;
      this.readAt = Date.now();
      // A list someone else started (by hand, or an agent) is kept out of Git all the same.
      if (text !== null) await this.exclude(list);
      if (text !== this.text || this.tasks === undefined) {
        this.text = text;
        this.tasks = parse(text ?? "").tasks;
        publishCount(this.sp?.id, this.tasks.filter((t) => !t.done).length);
        this.followOpen(text);
        cx.notify();
      }
      if (this.error) {
        this.error = null;
        cx.notify();
      }
    } catch (e) {
      this.error = e.message || String(e);
      cx.notify();
    } finally {
      this.reading = false;
    }
  }

  say(notice, cx) {
    this.notice = notice;
    this.noticeAt = Date.now();
    cx?.notify();
  }

  // Applies `change` to the file as it is now, not as it was read; a write that lost a race
  // with someone else's reads again and retries. `change` returns null when its line is gone.
  // The open todo keeps its line number through its own edits, so it is found there afterwards.
  apply(change, cx) {
    const list = this.list;
    if (!list) return;
    this.gen = (this.gen ?? 0) + 1;
    // One write at a time, each on the file the one before left.
    const before = this.queue ?? Promise.resolve();
    let finished;
    this.queue = new Promise((r) => (finished = r));
    this.pending = (this.pending ?? 0) + 1;
    cx.spawn(async (cx) => {
      await before;
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const fresh = await readTextFile(list.path, { on: list.on });
          const next = change(fresh);
          if (next === null) {
            this.say("That line changed in the file. Here's the current list.", cx);
            break;
          }
          const target = this.follow;
          const at = target && fresh !== null ? findTask(fresh, target)?.index : undefined;
          await this.exclude(list);
          try {
            await this.write(list, next, fresh);
          } catch (e) {
            if (attempt < 2 && /stale|match|changed/i.test(e.message ?? "")) continue;
            throw e;
          }
          this.gen++;
          const now = at === undefined ? null : parse(next).tasks.find((t) => t.index === at);
          if (now && this.follow === target) {
            this.follow = now;
            if (this.open) this.open = now;
          }
          break;
        }
      } catch (e) {
        this.error = e.message || String(e);
      }
      finished();
      // Nothing left to write for a closed todo: stop following it.
      if (--this.pending === 0 && !this.open) this.follow = null;
      this.readAt = 0;
      await this.read(cx);
      cx.notify();
    });
  }

  // The open todo moves to a new line when it's edited; a change queued behind that edit
  // must use the new one.
  live(task) {
    return this.follow && this.follow.index === task.index ? this.follow : task;
  }

  async write(list, text, expected) {
    if (!list.on) return writeTextFile(list.path, text, expected);
    // writeTextFile is this machine only; on another one the shell writes it.
    const r = await exec("sh", ["-c", 'printf %s "$1" > "$2"', "_", text, list.path], { on: list.on });
    if (r.code !== 0) throw new Error(r.stderr?.trim() || `Couldn't write ${list.path}`);
  }

  // Keeps the list out of Git, for every worktree of the repo, without touching .gitignore.
  async exclude(list) {
    if (!list.git || list.excluded) return;
    list.excluded = true;
    await exec("sh", ["-c", 'mkdir -p "$1/info" && { grep -qxF "$2" "$1/info/exclude" 2>/dev/null || printf "%s\\n" "$2" >> "$1/info/exclude"; }', "_", list.git, `/${list.name}`], { on: list.on });
  }

  // ── Actions ───────────────────────────────────────────────────────────────

  addTask(cx) {
    const { text, due } = quickAdd(this.add.value(), dayString());
    if (!text) return;
    this.add.set_value("");
    this.apply((fresh) => appendTask(fresh, text, due), cx);
  }

  toggleTask(task, cx) {
    this.apply((fresh) => (fresh === null ? null : toggle(fresh, this.live(task), dayString())), cx);
  }

  setTaskDue(task, due, cx) {
    this.apply((text) => (text === null ? null : setDue(text, this.live(task), due)), cx);
  }

  deleteTask(task, cx) {
    if (this.open && this.open.index === task.index) this.closeDetail(cx);
    this.apply((text) => (text === null ? null : removeTask(text, this.live(task))), cx);
  }

  // ── Handing a todo on ─────────────────────────────────────────────────────

  startAgent(agent, message, cx) {
    const sp = this.sp;
    const flag = PROMPT_FLAG[String(agent.run[0] ?? "").split("/").pop()];
    run("tab.new", flag
      ? { space: sp?.id, folder: sp?.folder, argv: [...agent.run, flag, message] }
      : { space: sp?.id, folder: sp?.folder, argv: agent.run, task: message });
    this.say(`Started ${agent.name}.`, cx);
  }

  sendTo(address, task, cx) {
    const agent = agents().find((a) => a.address === address);
    if (!agent) return;
    const name = agent.tab_name || agent.title || "the agent";
    cx.spawn(async (cx) => {
      const r = await hc(["send", agent.address, handoff(task, this.list)]);
      if (r.code !== 0) this.error = r.stderr || "Couldn't reach the agent.";
      else this.say(`Sent to ${name}.`, cx);
      cx.notify();
    });
  }

  async worktreeRoot(sp) {
    const raw = await readTextFile(`${appHome()}/settings.json`);
    const dir = String((raw ? JSON.parse(raw) : {})?.worktrees?.directory || DEFAULT_WORKTREE_ROOT).replace(/\\/g, "/");
    let user = home();
    if (sp.machine) user = (await exec("sh", ["-c", 'printf %s "$HOME"'], { on: sp.machine })).stdout.trim() || user;
    const path = dir === "~" || dir.startsWith("~/") ? user.replace(/\/$/, "") + dir.slice(1) : dir;
    return path.replace(/\/+$/, "") || "/";
  }

  worktree(agent, task, cx) {
    const sp = this.sp;
    const list = this.list;
    if (!sp?.folder || !list?.git) return;
    this.say("Creating the worktree…", cx);
    cx.spawn(async (cx) => {
      const opts = { cwd: list.root, on: sp.machine ?? null };
      try {
        const base = `todo-${slug(task.text)}`;
        let branch = base;
        for (let i = 2; i < 20; i++) {
          const exists = await exec("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], opts);
          if (exists.code === 1) break;
          branch = `${base}-${i}`;
        }
        const head = await exec("git", ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], opts);
        const start = head.code === 0 && head.stdout.trim() ? head.stdout.trim() : "HEAD";
        const path = `${await this.worktreeRoot(sp)}/${baseName(list.root)}/${branch}`;
        const added = await exec("git", ["worktree", "add", "-b", branch, "--", path, start], opts);
        if (added.code !== 0) throw new Error(added.stderr?.trim() || added.stdout?.trim() || "Couldn't create the worktree.");
        const message = handoff(task, list);
        const flag = PROMPT_FLAG[String(agent.run[0] ?? "").split("/").pop()];
        run("space.new", { folder: path, machine: sp.machine ?? "", tab: task.text.slice(0, 24), argv: flag ? [...agent.run, flag, message] : [...agent.run, message] });
        this.say(`Created ${branch} with ${agent.name}.`, cx);
      } catch (e) {
        this.error = e.message || String(e);
        this.notice = null;
      }
      cx.notify();
    });
  }

  makeIssue(task, cx) {
    const claude = (this.newAgents ?? []).find((a) => a.key === "claude");
    if (claude) this.startAgent(claude, issueAsk(task, this.list), cx);
  }

  choose(id, task, cx) {
    const today = dayString();
    const [kind, arg] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
    const fresh = (this.newAgents ?? []).find((a) => a.key === arg);
    if (kind === "due") this.setTaskDue(task, dueChoices(today)[arg], cx);
    else if (kind === "send") this.sendTo(arg, task, cx);
    else if (kind === "new" && fresh) this.startAgent(fresh, handoff(task, this.list), cx);
    else if (kind === "wt" && fresh) this.worktree(fresh, task, cx);
    else if (kind === "do" && arg === "issue") this.makeIssue(task, cx);
    else if (kind === "do" && arg === "open") this.openDetail(task, cx);
    else if (kind === "do" && arg === "delete") this.deleteTask(task, cx);
  }

  menuChoices(task) {
    if (task.done) return [{ id: "do:open", label: "Open" }, { id: "do:delete", label: "Delete", divided: true }];
    return [
      { id: "do:open", label: "Open" },
      { id: "due:today", label: "Due today", divided: true },
      { id: "due:tomorrow", label: "Due tomorrow" },
      { id: "due:week", label: "Due next week" },
      ...(task.due ? [{ id: "due:none", label: "No due date" }] : []),
      ...this.handOnChoices(task),
      { id: "do:delete", label: "Delete", divided: true },
    ];
  }

  // Sending it to an agent, starting one, a worktree, or an issue.
  handOnChoices(task, first = true) {
    const running = agents().filter((a) => a.space === this.sp?.id);
    const fresh = this.newAgents ?? [];
    const hasClaude = fresh.some((a) => a.key === "claude");
    return [
      ...running.map((a, i) => ({ id: `send:${a.address}`, label: `Send to ${a.tab_name || a.title || a.address}`, detail: a.status, divided: i === 0 })),
      ...fresh.map((a, i) => ({ id: `new:${a.key}`, label: `Start ${a.name}`, divided: i === 0 && !running.length })),
      ...(this.list?.git ? fresh.map((a) => ({ id: `wt:${a.key}`, label: `New worktree · ${a.name}`, detail: "Fresh branch and space" })) : []),
      { id: "do:issue", label: "Make it an issue", detail: hasClaude ? "Claude runs /issue, then checks it off" : "Needs Claude installed", disabled: !hasClaude, divided: true },
    ].map((c, i) => (i === 0 && !first ? { ...c, divided: false } : c));
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  header() {
    const t = theme();
    const mc = layoutOptions().look === "mission";
    const list = this.list;
    return PanelHeader()
      .when(Boolean(this.open), (el) => el.child(IconButton({
        id: "todo-back",
        icon: "chevron-left",
        label: "Back to the list",
        onClick: (cx) => this.closeDetail(cx),
      }).ml(-6)))
      .child(div().flex_none().font_medium()
        .when(mc, (el) => el.font_family(codeFont()).text_size(10.5).text_color(t.muted))
        .child(mc ? "TODO" : "Todo"))
      .when(Boolean(list), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(TEXT.small).text_color(t.dim)
        .tooltip(list.path)
        .child(baseName(list.root))))
      .when(!list, (el) => el.child(div().flex_1()))
      .when(Boolean(list), (el) => el.child(IconButton({
        id: "todo-open-file",
        icon: "edit",
        label: `Open ${list.name} in your editor`,
        onClick: () => run("tab.new", {
          space: this.sp?.id,
          folder: list.root,
          name: list.name,
          argv: ["sh", "-lc", 'exec "${VISUAL:-${EDITOR:-vi}}" "$1"', "_", list.path],
        }),
      })));
  }

  checkBox(task, id, overdue = false) {
    const t = theme();
    return div()
      .id(`${id}-check`)
      .size(15)
      .mt(2)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(4)
      .border_1()
      .border_color(task.done ? t.ansi2 : overdue ? t.ansi1 : t.dim)
      .when(task.done, (el) => el.bg(t.ansi2).text_color(t.background).child(Icon("check", 10)))
      .cursor_pointer()
      .accessibility_label(task.done ? "Mark open" : "Mark done")
      .hover((s) => s.border_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.toggleTask(task, cx);
      });
  }

  taskRow(task, today) {
    const t = theme();
    const id = `todo-${task.index}`;
    const overdue = !task.done && task.due && task.due < today;
    const dueTone = overdue ? t.ansi1 : task.due === today ? t.ansi3 : t.dim;
    const menuId = `${id}-menu`;
    return h_flex()
      .id(id)
      .flex_none()
      .items_start()
      .gap(9)
      .px(8)
      .py(5)
      .rounded(7)
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("right", (_e, cx) => {
        this.openMenu = menuId;
        this.menuIndex = 0;
        cx.notify();
      })
      .child(this.checkBox(task, id, overdue))
      .child(v_flex()
        .id(`${id}-text`)
        .flex_1()
        .min_w(0)
        .cursor_pointer()
        .on_click((_e, cx) => this.openDetail(task, cx))
        .child(div()
          .whitespace_normal()
          .text_color(task.done ? t.dim : t.foreground)
          .when(task.done, (el) => el.line_through())
          .child(task.text))
        .when(Boolean(task.notes), (el) => el.child(div()
          .mt(1)
          .truncate()
          .text_size(TEXT.caption)
          .text_color(t.dim)
          .child(task.notes.split("\n").find((l) => l.trim())?.trim() ?? ""))))
      .when(Boolean(task.ref), (el) => el.child(div().flex_none().mt(1).font_family(codeFont()).text_size(TEXT.caption).text_color(t.dim).child(`→ ${task.ref}`)))
      .when(Boolean(task.due) && !task.done, (el) => el.child(div().flex_none().mt(1).text_size(TEXT.caption).text_color(dueTone).child(dueLabel(task.due, today))))
      .child(this.chooser({
        id: menuId,
        width: 250,
        accessibilityLabel: "Todo actions",
        trigger: div().id(`${menuId}-trigger`).size(20).flex_none().flex().items_center().justify_center().rounded(5)
          .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.selected).text_color(t.foreground))
          .child(Icon("more", 14)),
        choices: this.menuChoices(task),
        onChoose: (choice, cx) => this.choose(choice, task, cx),
      }));
  }

  render() {
    const t = theme();
    const root = Panel({ id: "todo-root" });
    root.child(this.header());
    if (!this.sp?.folder) return root.child(Message("Open a space with a folder to keep a todo list for it."));
    if (this.error) root.child(Message(this.error, true).id("todo-error"));
    if (!this.list) return this.error ? root : root.child(Busy("Finding this repo's list…"));
    if (this.open) return this.renderDetail(root);
    root.child(h_flex().id("todo-add").flex_none().px(bare() ? CARD.edge : 10).pt(2).pb(6)
      .child(TextField({ id: "todo-add-field", state: this.add, height: 32 })));
    if (this.notice) root.child(Message(this.notice).id("todo-notice"));
    const today = dayString();
    const shown = groups(this.tasks ?? [], today);
    const body = v_flex().id("todo-list").flex_1().min_h(0).overflow_y_scrollbar().px(bare() ? CARD.edge - 4 : 6).pb(10).gap(1);
    if (!shown.length)
      body.child(div().p(10).text_size(TEXT.small).text_color(t.dim).whitespace_normal()
        .child(`Nothing yet. What you add goes to ${this.list.name} in ${baseName(this.list.root)}${this.list.git ? ", kept out of Git" : ""}. Agents can add to it too.`));
    shown.forEach((g, i) => {
      const isDone = g.key === "done";
      const tone = g.key === "overdue" ? t.ansi1 : g.key === "today" ? t.ansi3 : undefined;
      body.child(GroupHeader({
        id: `todo-group-${g.key}`,
        label: g.label,
        count: g.tasks.length,
        divided: i > 0,
        collapsed: isDone && !this.doneOpen,
        icon: tone ? div().size(6).rounded(3).bg(tone) : undefined,
        action: isDone && this.doneOpen
          ? TextButton({ id: "todo-clear-done", label: "Clear", onClick: (cx) => this.apply((text) => (text === null ? null : clearDone(text)), cx) })
          : undefined,
        onClick: isDone
          ? (cx) => {
              this.doneOpen = !this.doneOpen;
              localStorage.setItem("done-open", this.doneOpen ? "1" : "0");
              cx.notify();
            }
          : undefined,
      }));
      if (!isDone || this.doneOpen) body.children(g.tasks.map((task) => this.taskRow(task, today)));
    });
    return root.child(body);
  }
}

Object.assign(Todo.prototype, menuMethods, detailMethods);

export default Todo;
