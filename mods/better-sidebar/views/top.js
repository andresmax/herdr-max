// herdr-max: the sidebar's top row in place of Herdr's sheet-side top: a plain
// "Search" field that opens the palette, and the button that folds the sidebar.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, layoutOptions, run, setShared, shared, theme, window } from "herdr";
import { findNode } from "./find-node.js";
import { IconButton } from "./ui.js";

const WIDTH = 268;
const wide = (px) => typeof px === "number" && px >= 160;
const mac = () => window()?.platform === "macos";

// To the rail, or hidden when the layout's Sidebar button option says so, and back.
// A hidden sidebar leaves the sheet at the window's edge, so its margin shows instead.
function toggleSidebar() {
  const node = findNode(layout(), "sidebar");
  if (!node) return;
  const px = node.size?.px ?? WIDTH;
  if (node.hidden || !wide(px)) {
    run("layout.resize", { id: "sidebar", px: wide(px) ? px : wide(shared("sidebar.width")) ? shared("sidebar.width") : WIDTH });
    if (node.hidden) {
      run("layout.show", { id: "sidebar" });
      run("layout.hide", { id: "sheet-left-margin" });
    }
    return;
  }
  setShared("sidebar.width", px);
  if (layoutOptions().sidebar_button === "hide") {
    run("layout.hide", { id: "sidebar" });
    run("layout.show", { id: "sheet-left-margin" });
  } else run("layout.resize", { id: "sidebar", px: mac() ? 76 : 44 });
}

export class Top {
  init() {}

  render() {
    const t = theme();
    const px = findNode(layout(), "sidebar")?.size?.px;
    const toggle = IconButton({
      id: "sidebar-toggle",
      icon: "sidebar-left",
      label: !wide(px) ? "Expand sidebar" : layoutOptions().sidebar_button === "hide" ? "Hide sidebar" : "Fold sidebar",
      muted: true,
      onClick: toggleSidebar,
    });
    const lights = mac() && !window()?.fullscreen;
    // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
    const row = h_flex().size_full().pt(11).items_center().bg(t.chrome);
    if (!wide(px)) return row.justify_center().when(!(lights && window()?.titlebar === "none"), (el) => el.child(toggle));
    // The window buttons take the row's left side on a Mac.
    if (lights) return row.pr(8).justify_end().child(toggle);
    return row
      .pl(8)
      .pr(8)
      .gap(4)
      .child(
        h_flex()
          .id("sidebar-search")
          .h(28)
          .flex_1()
          .min_w(0)
          .px(10)
          .items_center()
          .rounded(7)
          .bg(t.hover)
          .text_size(12.5)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.bg(t.selected).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => run("app.palette"))
          .child(div().truncate().child("Search")),
      )
      .child(toggle);
  }
}
