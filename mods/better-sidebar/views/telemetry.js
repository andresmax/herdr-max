// herdr-max: Mission control's two telemetry blocks. The strip under the terminals
// counts working and blocked agents; the alert at the foot of the panel names the
// first blocked one. A click on either goes to that agent.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, layout, run, settings, theme } from "herdr";
import { findNode } from "./find-node.js";
import { hasLook, mission } from "./look.js";

const mono = () => settings().font_family ?? "JetBrains Mono";
const blockedAgents = () => agents().filter((a) => a.status === "blocked");
const nameOf = (a) => String(a.program?.name ?? a.tab_name ?? "agent").toUpperCase();

// The alert shows only in Mission control and only while an agent is blocked.
// A layout option can't say "while", so this view moves it.
export function syncAlert() {
  if (!hasLook()) return;
  const node = findNode(layout(), "blocked-alert");
  if (!node) return;
  const want = mission() && blockedAgents().length > 0;
  if (Boolean(node.hidden) === want) run(want ? "layout.show" : "layout.hide", { id: "blocked-alert" });
}

export class Strip {
  init() {}

  render() {
    const t = theme();
    const list = agents();
    const working = list.filter((a) => a.status === "working").length;
    const blocked = blockedAgents();
    const caps = (s) => div().child(s);
    return h_flex()
      .id("telemetry-strip")
      .size_full()
      .px(18)
      .gap(6)
      .items_center()
      .justify_end()
      .bg(t.background)
      .border_t(1)
      .border_color(t.border)
      .font_family(mono())
      .text_size(10)
      .text_color(t.dim)
      .child(caps(`${working} AGENT${working === 1 ? "" : "S"}`))
      .child(caps("WORKING").text_color(t.working))
      .when(blocked.length > 0, (el) =>
        el
          .child(caps("·"))
          .child(
            h_flex()
              .id("telemetry-blocked")
              .gap(6)
              .cursor_pointer()
              .on_click(() => run("pane.focus", { pane: blocked[0].pane }))
              .child(caps(String(blocked.length)))
              .child(caps("BLOCKED").text_color(t.blocked)),
          ),
      );
  }
}

export class Alert {
  init() {}

  render() {
    const t = theme();
    const blocked = blockedAgents();
    const first = blocked[0];
    const card = v_flex()
      .id("blocked-alert-card")
      .size_full()
      .p(8)
      .bg(t.background);
    if (!first) return card;
    const where = String(first.space_name ?? "").toUpperCase();
    return card.child(
      v_flex()
        .id("blocked-alert-box")
        .flex_1()
        .justify_center()
        .gap(4)
        .px(14)
        .rounded(8)
        .border_1()
        .border_color(`${t.blocked}55`)
        .bg(`${t.blocked}0d`)
        .cursor_pointer()
        .hover((s) => s.bg(`${t.blocked}1a`))
        .on_click(() => run("pane.focus", { pane: first.pane }))
        .child(
          div()
            .font_family(mono())
            .text_size(10)
            .text_color(t.blocked)
            .truncate()
            .child(`▲ BLOCKED · ${nameOf(first)}${where ? ` @ ${where}` : ""}${blocked.length > 1 ? `  +${blocked.length - 1}` : ""}`),
        )
        .child(div().text_size(12).text_color(t.foreground).truncate().child(first.tab_name ? `${first.tab_name}. Needs you.` : "Needs you.")),
    );
  }
}
