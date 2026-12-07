// One todo on its own: its text, when it's due, its notes, and what to hand it to.
// Its two fields save on Enter or when you click anywhere else; Esc puts the text back.
// Esc outside a field, or the back arrow, goes back to the list.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme } from "herdr";
import { editTask, setNotes, findTask, dueChoices, dueLabel, dayString } from "./todo.js";
import { TEXT, codeFont, bare, CARD, TextButton, TextField, TextBox, MenuButton, Message } from "./ui.js";

const DUE_OPTIONS = [
  ["today", "Today"],
  ["tomorrow", "Tomorrow"],
  ["week", "Next week"],
  ["none", "No date"],
];

export const detailMethods = {
  openDetail(task, cx) {
    this.open = task;
    this.follow = task;
    this.openMenu = null;
    this.syncFields(true);
    cx.timer.after(30, () => this.detailFocus.focus());
    cx.notify();
  },

  closeDetail(cx) {
    // Whatever was typed is kept, as clicking away would keep it.
    if (this.open) {
      this.saveField("title", cx);
      this.saveField("notes", cx);
    }
    this.open = null;
    this.focused = {};
    if (!this.pending) this.follow = null;
    cx.notify();
  },

  // Puts the open todo's text in the fields, except one being typed in.
  syncFields(force = false) {
    const task = this.open;
    if (!task) return;
    if (force || !this.focused.title) this.title.set_value(task.text);
    if (force || !this.focused.notes) this.notes.set_value(task.notes ?? "");
    this.sent = { title: task.text, notes: task.notes ?? "" };
  },

  // After a read: the open todo as the file has it now. Gone means someone deleted it.
  followOpen(text) {
    if (!this.open) return;
    const now = findTask(text ?? "", this.open);
    if (!now) {
      this.open = null;
      this.follow = null;
      this.focused = {};
      this.say("That todo is no longer in the file.");
      return;
    }
    const changed = now.text !== this.open.text || now.notes !== this.open.notes;
    this.open = now;
    this.follow = now;
    if (changed) this.syncFields();
  },

  fieldFocus(name, on, cx) {
    this.focused = { ...this.focused, [name]: on };
    if (!on) this.saveField(name, cx);
    cx.notify();
  },

  saveField(name, cx) {
    const task = this.open;
    if (!task) return;
    const value = name === "title" ? this.title.value().trim() : this.notes.value();
    if (value === this.sent?.[name]) return;
    if (name === "title" && !value) {
      // An empty title would drop the todo; put the old one back.
      this.title.set_value(task.text);
      return;
    }
    this.sent = { ...this.sent, [name]: value };
    // Queued behind any other write, so it edits the todo as that write left it.
    if (name === "title") this.apply((fresh) => (fresh === null ? null : editTask(fresh, this.live(task), value, this.live(task).due)), cx);
    else this.apply((fresh) => (fresh === null ? null : setNotes(fresh, this.live(task), value)), cx);
  },

  // Esc in a field puts its text back and leaves the field.
  revertField(name) {
    const task = this.open;
    if (!task) return;
    if (name === "title") {
      this.title.set_value(task.text);
      this.title.blur();
    } else {
      this.notes.set_value(task.notes ?? "");
      this.notes.blur();
    }
  },

  // A field that gives up the keyboard, and so saves, when you press anywhere outside it.
  field(name, element) {
    const state = name === "title" ? this.title : this.notes;
    return div()
      .id(`todo-field-${name}`)
      .w_full()
      .on_mouse_down_out(() => {
        if (this.focused[name]) state.blur();
      })
      .on_key_down((event, cx) => {
        if (event.key !== "escape") return;
        cx.stop_propagation();
        this.revertField(name);
      })
      .child(element);
  },

  label(text) {
    return div().text_size(TEXT.caption).font_medium().text_color(theme().dim).child(text);
  },

  renderDetail(root) {
    const t = theme();
    const task = this.open;
    const today = dayString();
    const id = `todo-open-${task.index}`;
    const choices = dueChoices(today);
    const known = DUE_OPTIONS.some(([key]) => choices[key] === task.due);
    const overdue = !task.done && task.due && task.due < today;

    if (this.notice) root.child(Message(this.notice).id("todo-notice"));
    const body = v_flex()
      .id(`${id}-body`)
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .px(bare() ? CARD.edge + 4 : 14)
      .pt(6)
      .pb(14)
      .gap(16)
      .track_focus(this.detailFocus)
      .on_key_down((event, cx) => {
        if (event.key !== "escape" || this.openMenu) return;
        cx.stop_propagation();
        this.closeDetail(cx);
      });

    body.child(h_flex()
      .gap(10)
      .items_center()
      .child(this.checkBox(task, id, overdue).mt(0))
      .child(this.field("title", TextField({ id: `${id}-title`, state: this.title, height: 34 }))));

    if (task.done || task.ref)
      body.child(h_flex().gap(10).text_size(TEXT.caption).text_color(t.dim)
        .when(task.done, (el) => el.child(task.doneOn ? `Done ${dueLabel(task.doneOn, today)}` : "Done"))
        .when(Boolean(task.ref), (el) => el.child(div().font_family(codeFont()).child(`→ ${task.ref}`))));

    if (!task.done)
      body.child(v_flex().gap(6)
        .child(this.label("Due"))
        .child(h_flex().gap(4).flex_wrap()
          .children(DUE_OPTIONS.map(([key, label]) => TextButton({
            id: `${id}-due-${key}`,
            label,
            active: choices[key] === task.due,
            onClick: (cx) => this.setTaskDue(task, choices[key], cx),
          })))
          .when(!known && Boolean(task.due), (el) => el.child(TextButton({
            id: `${id}-due-set`,
            label: dueLabel(task.due, today),
            active: true,
            onClick: () => {},
          })))));

    body.child(v_flex().gap(6)
      .child(this.label("Notes"))
      .child(this.field("notes", TextBox({ id: `${id}-notes`, state: this.notes, label: "Notes", height: null }))));

    const actions = h_flex().gap(8).items_center();
    if (!task.done)
      actions.child(this.chooser({
        id: `${id}-hand-on`,
        width: 250,
        accessibilityLabel: "Hand this todo on",
        trigger: MenuButton({ id: `${id}-hand-on-trigger`, label: "Hand it on" }),
        choices: this.handOnChoices(task, false),
        onChoose: (choice, cx) => this.choose(choice, task, cx),
      }));
    actions.child(div().flex_1()).child(TextButton({ id: `${id}-delete`, label: "Delete", onClick: (cx) => this.deleteTask(task, cx) }));
    body.child(actions);

    body.child(div().text_size(TEXT.caption).text_color(t.dim).whitespace_normal()
      .child(`Notes are the indented lines under this todo in ${this.list.name}. Enter or a click elsewhere saves; Esc puts the text back.`));
    return root.child(body);
  },
};
