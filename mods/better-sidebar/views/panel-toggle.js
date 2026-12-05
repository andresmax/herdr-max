// The button that hides and shows the right panel, in its own small block beside
// the tab bar, and the key command that does the same.
import { h_flex } from "gpui-base";
import { theme, run, props, layout, nextCommand } from "herdr";
import { findNode } from "./find-node.js";
import { IconButton } from "./ui.js";
import { syncLook } from "./look.js";
import { syncAlert } from "./telemetry.js";
import { askAside } from "./ask-aside.js"; // herdr-max

export class PanelToggle {
  init(_props, cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "toggle-panel") this.toggle();
        if (c === "ask-aside") askAside(cx); // herdr-max
      }
    });
  }

  panel() {
    return findNode(layout(), props()?.target ?? "panel");
  }

  // Hide the container, not its active child, so reopening keeps the selection.
  toggle() {
    const panel = this.panel();
    if (panel) run("layout.toggle", { id: panel.id });
  }

  render() {
    syncLook(); // herdr-max
    syncAlert(); // herdr-max
    const t = theme();
    const panel = this.panel();
    const bar = h_flex()
      .id("panel-toggle-bar")
      .size_full()
      .pr(10)
      // herdr-max: centered in the row, level with the toolbar.
      .items_center()
      .justify_end()
      // herdr-max: no bottom line; the sheet below has its own edge.
      .bg(t.chrome);
    if (!panel) return bar;
    return bar.child(
      IconButton({
        id: "panel-toggle",
        icon: "panel-right",
        label: panel.hidden ? "Show sidebar" : "Hide sidebar",
        iconSize: 16,
        muted: panel.hidden,
        onClick: () => this.toggle(),
      }),
    );
  }
}
