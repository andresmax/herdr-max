// The sidebar's last line: Settings, Mod settings, live Fleet Telemetry pill (with
// Fleet Popover), Option B Provider Quota micro-gauges (with Quota Popover), and Add machine.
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
  checking,
  window,
} from "herdr";
import { findNode } from "./find-node.js";
import { Icon, SIZE, TEXT, withAlpha } from "./ui.js";
import {
  formatReset,
  headlinePercent,
  loadCachedQuota,
  pacePercent,
  readAllQuotas,
  saveCachedQuota,
} from "../quota/source.js";

const QUOTA_POLL_MS = 180_000;
const MINI_BAR_W = 18;
const POPOVER_BAR_W = 222;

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

function burnTone(pct, t) {
  if (pct >= 85) return t.ansi1 ?? t.blocked;
  if (pct >= 65) return t.ansi3 ?? t.accent;
  return t.ansi2 ?? t.done;
}

function agoLabel(ts) {
  if (!ts) return "";
  const m = Math.floor(Math.max(0, Date.now() - ts) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

export class Footer {
  init(_given, cx) {
    this.hasConfig = false;
    this.fleetOpen = false;
    this.fleetFocus = cx.focus_handle();
    this.quotaOpen = false;
    this.quotaLoading = false;
    this.quotaFocus = cx.focus_handle();
    this.quota = loadCachedQuota();

    readTextFile(`${appHome()}/mods/better-config/mod.json`)
      .then((raw) => {
        this.hasConfig = raw !== null;
        cx?.notify();
      })
      .catch(() => {});

    if (checking()) return;
    this.refreshQuota(cx);
    cx.timer.every(QUOTA_POLL_MS, (cx) => {
      if (window()?.visible === false) return;
      this.refreshQuota(cx);
    });
  }

  refreshQuota(cx) {
    if (this.quotaLoading) return;
    this.quotaLoading = true;
    cx?.notify();
    cx.spawn(async (cx) => {
      try {
        const next = await readAllQuotas();
        if (next.claude || next.codex) {
          this.quota = next;
          saveCachedQuota(next);
        }
      } finally {
        this.quotaLoading = false;
        cx.notify();
      }
    });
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

  fleetTelemetry(t, compact = false) {
    const list = agents();
    if (!list.length) return null;
    const blocked = list.filter((a) => a.status === "blocked").length;
    const working = list.filter((a) => a.status === "working").length;
    const tone = blocked ? t.blocked : working ? t.working : t.dim;
    const label = compact
      ? blocked
        ? `${blocked}!`
        : working
          ? String(working)
          : String(list.length)
      : blocked && working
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
      .px(compact ? 7 : 8)
      .gap(compact ? 5 : 6)
      .flex_none()
      .items_center()
      .rounded(6)
      .bg(this.fleetOpen ? t.selected : t.canvas)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(
        `${blocked ? `${blocked} blocked · ` : ""}${working} working · ${list.length} agents\n` +
          "Click: next active agent · Right-click: all agents",
      )
      // herdr-max: a click goes to the next blocked or working agent after the focused one,
      // round and round; with none active, to the next agent. Right-click opens the fleet.
      .on_click((_e, cx) => {
        this.quotaOpen = false;
        this.fleetOpen = false;
        const active = [
          ...list.filter((a) => a.status === "blocked"),
          ...list.filter((a) => a.status === "working"),
        ];
        if (!active.length) return run("agent.next");
        const at = active.findIndex((a) => a.focused);
        run("pane.focus", { pane: active[(at + 1) % active.length].pane });
        cx.notify();
      })
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.quotaOpen = false;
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

  quotaWindowRow(label, win, t, now) {
    if (!win) return null;
    const mono = settings().font_family ?? "JetBrains Mono";
    const fillW = win.pct > 0 ? Math.max(3, Math.round((win.pct / 100) * POPOVER_BAR_W)) : 0;
    const pace = pacePercent(win, now);
    const reset = formatReset(win.resetsAt, now);
    return v_flex()
      .gap(4)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .font_family(mono)
          .text_size(10)
          .child(div().text_color(t.muted).child(label))
          .child(
            h_flex()
              .gap(5)
              .items_center()
              .child(div().font_semibold().text_color(t.foreground).child(`${win.pct}%`))
              .when(Boolean(reset), (el) => el.child(div().text_color(t.dim).child(`· ${reset}`))),
          ),
      )
      .child(
        div()
          .relative()
          .w(POPOVER_BAR_W)
          .h(4)
          .rounded_full()
          .bg(withAlpha(t.foreground, "1a"))
          .when(fillW > 0, (el) =>
            el.child(div().w(fillW).h(4).rounded_full().bg(burnTone(win.pct, t))),
          )
          .when(pace !== null, (el) =>
            el.child(
              div()
                .absolute()
                .top(-2)
                .left(Math.min(POPOVER_BAR_W - 2, Math.round((pace / 100) * POPOVER_BAR_W)))
                .w(1.5)
                .h(8)
                .rounded(1)
                .bg(withAlpha(t.foreground, "88")),
            ),
          ),
      );
  }

  quotaPopoverBody(providers, t) {
    const mono = settings().font_family ?? "JetBrains Mono";
    const now = Date.now();
    const body = v_flex()
      .id("quota-popover-body")
      .w(256)
      .p(8)
      .gap(8)
      .rounded(10)
      .bg(t.popover)
      .text_color(t.foreground)
      .track_focus(this.quotaFocus)
      .on_key_down((event, cx) => {
        if (event.key !== "escape") return;
        cx.stop_propagation();
        this.quotaOpen = false;
        cx.notify();
      });

    body.child(
      h_flex()
        .px(2)
        .items_center()
        .justify_between()
        .child(div().text_size(12).font_semibold().text_color(t.foreground).child("Quota & Burn"))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(
              div()
                .font_family(mono)
                .text_size(9.5)
                .text_color(t.dim)
                .child(agoLabel(this.quota?.updatedAt)),
            )
            .child(
              div()
                .id("quota-refresh")
                .size(20)
                .flex()
                .items_center()
                .justify_center()
                .rounded(5)
                .text_color(t.muted)
                .cursor_pointer()
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip("Refresh quota")
                .on_click((_e, cx) => this.refreshQuota(cx))
                .child(
                  this.quotaLoading
                    ? Icon("refresh", 12).spin(900)
                    : Icon("refresh", 12),
                ),
            ),
        ),
    );

    for (const p of providers) {
      const card = v_flex()
        .id(`quota-card-${p.key}`)
        .p(9)
        .gap(8)
        .rounded(8)
        .bg(t.canvas)
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .child(div().text_size(11.5).font_semibold().text_color(t.foreground).child(p.name))
            .when(Boolean(p.plan), (el) =>
              el.child(div().font_family(mono).text_size(9.5).text_color(t.dim).child(p.plan)),
            ),
        );
      const r5 = this.quotaWindowRow("5h window", p.fiveHour, t, now);
      const r7 = this.quotaWindowRow("7d weekly", p.sevenDay, t, now);
      if (r5) card.child(r5);
      if (r7) card.child(r7);
      body.child(card);
    }

    body.child(
      div()
        .px(2)
        .font_family(mono)
        .text_size(9.5)
        .text_color(t.dim)
        .child("│ tick = elapsed window pace"),
    );
    return body;
  }

  quotaGauges(t) {
    const providers = [this.quota?.claude, this.quota?.codex].filter(Boolean);
    if (!providers.length) return null;
    const mono = settings().font_family ?? "JetBrains Mono";
    const summary = providers
      .map((p) => {
        const parts = [];
        if (p.fiveHour) parts.push(`5h ${p.fiveHour.pct}%`);
        if (p.sevenDay) parts.push(`7d ${p.sevenDay.pct}%`);
        return `${p.name} ${parts.join(" · ")}`;
      })
      .join("  |  ");

    const trigger = h_flex()
      .id("quota-pill")
      .h(22)
      .px(7)
      .gap(7)
      .flex_none()
      .items_center()
      .rounded(6)
      .bg(this.quotaOpen ? t.selected : t.canvas)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(summary)
      .on_click((_e, cx) => {
        this.fleetOpen = false;
        this.quotaOpen = !this.quotaOpen;
        if (this.quotaOpen) this.quotaFocus.focus();
        cx.notify();
      })
      .children(
        providers.map((p) => {
          const pct = headlinePercent(p) ?? 0;
          const fillW = pct > 0 ? Math.max(2, Math.round((pct / 100) * MINI_BAR_W)) : 0;
          return h_flex()
            .gap(4)
            .items_center()
            .child(
              div()
                .font_family(mono)
                .text_size(9.5)
                .font_medium()
                .text_color(pct >= 85 ? burnTone(pct, t) : t.muted)
                .child(p.short),
            )
            .child(
              div()
                .w(MINI_BAR_W)
                .h(3)
                .rounded_full()
                .bg(withAlpha(t.foreground, "1c"))
                .when(fillW > 0, (el) =>
                  el.child(div().w(fillW).h(3).rounded_full().bg(burnTone(pct, t))),
                ),
            );
        }),
      );

    return Popover.new("quota-popover")
      .open(this.quotaOpen)
      .anchor("bottom_left")
      .track_focus(this.quotaFocus)
      .on_open_change((open, cx) => {
        this.quotaOpen = open;
        cx.notify();
      })
      .trigger(trigger)
      .when(this.quotaOpen, (el) => el.content(this.quotaPopoverBody(providers, t)));
  }

  render() {
    const t = theme();
    const narrow = (findNode(layout(), "sidebar")?.size?.px ?? 268) < 160;
    const updateDot = updates().app.ready ? [div().size(6).rounded_full().bg(t.accent)] : [];
    const gauges = narrow ? null : this.quotaGauges(t);
    const telemetry = narrow ? null : this.fleetTelemetry(t, Boolean(gauges));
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
      .when(Boolean(telemetry) && Boolean(gauges), (el) => el.child(div().w(3)))
      .when(Boolean(gauges), (el) => el.child(gauges))
      .child(div().w(4))
      .child(
        this.button("machine", "Add machine", () => run("mod.open", { name: "machine-add" }), t, [
          Icon("plus", 12),
          Icon("server"),
        ]),
      );
  }
}
