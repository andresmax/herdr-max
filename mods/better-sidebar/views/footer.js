// The sidebar's last line: Settings, Mod settings, live Fleet Telemetry pill (with
// Fleet Popover on click), and Add machine.
import { div } from "gpui-kit";
import { h_flex, v_flex, Popover } from "gpui-base";
import {
  theme,
  run,
  updates,
  readTextFile,
  appHome,
  agents,
  spaces,
  shared,
  settings,
  layout,
} from "herdr";
import { findNode } from "./find-node.js";
import { Icon, SIZE, TEXT, withAlpha } from "./ui.js";

const FALLBACK_COLORS = {
  ansi6: "#22a99a",
  ansi3: "#e3814f",
  ansi4: "#5b8def",
  ansi5: "#8b7cf6",
  ansi2: "#3fae6a",
  ansi1: "#d9649a",
};

const GROUPS = [
  { status: "blocked", label: "Needs you" },
  { status: "done", label: "Done" },
  { status: "working", label: "Working" },
  { status: "idle", label: "Ready" },
];

export class Footer {
  init(_given, cx) {
    this.hasConfig = false;
    this.fleetOpen = false;
    this.fleetFocus = cx.focus_handle();
    readTextFile(`${appHome()}/mods/better-config/mod.json`)
      .then((raw) => {
        this.hasConfig = raw !== null;
        cx?.notify();
      })
      .catch(() => {});
  }

  button(id, label, action, t, icons) {
    return h_flex()
      .id(id)
      .h(SIZE.icon)
      .px(6)
      .gap(3)
      .flex_none()
      .items_center()
      .rounded(6)
      .text_color(t.muted)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(label)
      .tooltip(label)
      .on_click(action)
      .children(icons);
  }

  spaceKeycap(space, t) {
    const color = (shared("space.colors") ?? {})[space?.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (t[color] ?? FALLBACK_COLORS[color] ?? t.accent);
    const ch = (String(space?.name ?? "").match(/[A-Za-z0-9~]/)?.[0] ?? "•").toUpperCase();
    return div()
      .size(15)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(4)
      .bg(fill)
      .text_size(9)
      .font_bold()
      .text_color(t.background)
      .child(ch);
  }

  statusGlyph(status, t) {
    if (status === "working")
      return Icon("astrolabe", 13).flex_none().text_color(t.working).spin(1400);
    if (status === "blocked")
      return div()
        .size(7)
        .flex_none()
        .rounded_full()
        .bg(t.blocked)
        .loop("opacity", { from: 0.45, to: 1, period: 1000 });
    if (status === "done")
      return div().text_size(11).flex_none().text_color(t.done).child("✦");
    return div()
      .size(7)
      .flex_none()
      .rounded_full()
      .border(1.5)
      .border_color(withAlpha(t.idle ?? t.dim, "88"));
  }

  fleetPopoverBody(list, t) {
    const spaceById = new Map(spaces().map((s) => [s.id, s]));
    const body = v_flex()
      .id("fleet-popover-body")
      .w(252)
      .max_h(340)
      .p(6)
      .gap(4)
      .rounded(10)
      .bg(t.popover)
      .text_color(t.foreground)
      .track_focus(this.fleetFocus)
      .on_key_down((event, cx) => {
        if (event.key !== "escape") return;
        cx.stop_propagation();
        this.fleetOpen = false;
        cx.notify();
      });

    body.child(
      h_flex()
        .px(6)
        .pt(2)
        .pb(4)
        .items_center()
        .justify_between()
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(div().text_size(12).font_semibold().text_color(t.foreground).child("Fleet"))
            .child(
              div()
                .px(5)
                .py(1)
                .rounded(4)
                .bg(withAlpha(t.accent, "18"))
                .text_size(TEXT.badge)
                .font_medium()
                .text_color(t.foreground)
                .child(String(list.length)),
            ),
        )
        .child(
          div()
            .id("fleet-next-btn")
            .px(7)
            .py(2)
            .rounded(5)
            .bg(t.canvas)
            .text_size(10.5)
            .text_color(t.muted)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => {
              this.fleetOpen = false;
              run("agent.next");
              cx.notify();
            })
            .child("Cycle next"),
        ),
    );

    const scroll = v_flex().id("fleet-list").flex_1().min_h(0).gap(2).overflow_y_scrollbar();
    for (const g of GROUPS) {
      const members = list.filter((a) => (a.status ?? "idle") === g.status);
      if (!members.length) continue;
      scroll.child(
        div()
          .px(6)
          .pt(4)
          .pb(2)
          .text_size(10.5)
          .font_medium()
          .text_color(g.status === "blocked" ? t.blocked : g.status === "working" ? t.working : t.dim)
          .child(`${g.label} · ${members.length}`),
      );
      for (const a of members) {
        const sp = spaceById.get(a.space);
        const name = a.tab_name || a.title || a.program?.name || a.address;
        scroll.child(
          h_flex()
            .id(`fleet-agent-${a.address}`)
            .h(28)
            .px(6)
            .gap(8)
            .flex_none()
            .items_center()
            .rounded(7)
            .cursor_pointer()
            .when(a.focused, (el) => el.bg(t.selected))
            .when(!a.focused, (el) => el.hover((s) => s.bg(t.hover)))
            .on_click((_e, cx) => {
              this.fleetOpen = false;
              run("pane.focus", { pane: a.pane });
              cx.notify();
            })
            .child(this.spaceKeycap(sp, t))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(12)
                .text_color(a.focused ? t.foreground : t.muted)
                .child(name),
            )
            .when(Boolean(sp?.name), (el) =>
              el.child(
                div()
                  .flex_none()
                  .max_w(64)
                  .truncate()
                  .text_size(10.5)
                  .text_color(t.dim)
                  .child(sp.name),
              ),
            )
            .child(this.statusGlyph(a.status, t)),
        );
      }
    }
    return body.child(scroll);
  }

  fleetTelemetry(t) {
    if ((findNode(layout(), "sidebar")?.size?.px ?? 268) < 160) return null;
    const list = agents();
    if (!list.length) return null;
    const blocked = list.filter((a) => a.status === "blocked").length;
    const working = list.filter((a) => a.status === "working").length;
    const tone = blocked ? t.blocked : working ? t.working : t.dim;
    const label =
      blocked && working
        ? `${blocked} ATTN · ${working} LIVE`
        : blocked
          ? `${blocked} ATTN`
          : working
            ? `${working} LIVE`
            : `${list.length} READY`;
    const dot = div()
      .size(6)
      .rounded_full()
      .bg(tone)
      .when(blocked > 0 || working > 0, (el) =>
        el.loop("opacity", { from: 0.35, to: 1, period: blocked ? 950 : 1800 }),
      );
    const trigger = h_flex()
      .id("factory-telemetry")
      .h(22)
      .px(8)
      .gap(6)
      .flex_none()
      .items_center()
      .rounded(6)
      .bg(this.fleetOpen ? t.selected : t.canvas)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip("Inspect active fleet")
      .on_click((_e, cx) => {
        this.fleetOpen = !this.fleetOpen;
        if (this.fleetOpen) this.fleetFocus.focus();
        cx.notify();
      })
      .child(dot)
      .child(
        div()
          .font_family(settings().font_family ?? "JetBrains Mono")
          .text_size(10)
          .font_medium()
          .text_color(blocked || working || this.fleetOpen ? t.foreground : t.muted)
          .child(label),
      );

    return Popover.new("fleet-popover")
      .open(this.fleetOpen)
      .anchor("bottom_left")
      .track_focus(this.fleetFocus)
      .on_open_change((open, cx) => {
        this.fleetOpen = open;
        cx.notify();
      })
      .trigger(trigger)
      .when(this.fleetOpen, (el) => el.content(this.fleetPopoverBody(list, t)));
  }

  render() {
    const t = theme();
    const updateDot = updates().app.ready ? [div().size(6).rounded_full().bg(t.accent)] : [];
    const telemetry = this.fleetTelemetry(t);
    return h_flex()
      .id("sidebar-footer")
      .size_full()
      .px(8)
      .gap(2)
      .items_center()
      .bg(t.chrome)
      .child(
        this.button("settings", "Settings", () => run("app.settings"), t, [
          Icon("settings"),
          ...updateDot,
        ]),
      )
      .when(this.hasConfig, (el) =>
        el.child(
          this.button("mod-settings", "Mod settings", () => run("mod.open", { name: "better-config" }), t, [
            Icon("sliders"),
          ]),
        ),
      )
      .child(div().flex_1())
      .when(Boolean(telemetry), (el) => el.child(telemetry))
      .child(div().w(4))
      .child(
        this.button("machine", "Add machine", () => run("mod.open", { name: "machine-add" }), t, [
          Icon("plus", 12),
          Icon("server"),
        ]),
      );
  }
}
