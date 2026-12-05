// Unified sidebar top row: recessed borderless search well matching Spaces/Agents and
// the top toolbar, plus the sidebar rail/hide button.
import { div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { keys, layout, layoutOptions, run, setShared, shared, theme, window } from "herdr";
import { findNode } from "./find-node.js";
import { Icon } from "./ui.js";

const DEFAULT_SIDEBAR_WIDTH = 268;
const expanded = (w) => typeof w === "number" && w >= 160;
const railWidth = () => (window()?.platform === "macos" ? 76 : 44);
const sidebarMode = () => (layoutOptions().sidebar_button === "hide" ? "hide" : "rail");
const widthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);

function toggleSidebar() {
  const root = layout();
  const sidebar = findNode(root, "sidebar");
  if (!sidebar) return;
  const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
  if (sidebar.hidden || !expanded(width)) {
    const remembered = shared(widthKey());
    run("layout.resize", {
      id: "sidebar",
      px: expanded(width) ? width : expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH,
    });
    if (sidebar.hidden) {
      run("layout.show", { id: "sidebar" });
      run("layout.hide", { id: "sheet-left-margin" });
    }
    return;
  }
  setShared(widthKey(), width);
  if (sidebarMode() === "hide") {
    run("layout.hide", { id: "sidebar" });
    run("layout.show", { id: "sheet-left-margin" });
  } else {
    run("layout.resize", { id: "sidebar", px: railWidth() });
  }
}

function formatShortcut(raw, mac) {
  if (!raw) return "";
  const stroke = String(raw).trim().split(/\s+/)[0] ?? "";
  const parts = stroke.split("-").filter(Boolean);
  if (!parts.length) return "";
  const map = mac
    ? { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘", super: "⌘", secondary: "⌘" }
    : { ctrl: "Ctrl", alt: "Alt", shift: "⇧", cmd: "Super", super: "Super", secondary: "Ctrl" };
  return parts
    .map((p) => {
      const low = p.toLowerCase();
      return map[low] ?? (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1));
    })
    .join(mac ? "" : " ");
}

export class Top {
  init() {}

  toggleButton(t, narrow) {
    const label = narrow
      ? "Expand sidebar"
      : sidebarMode() === "hide"
        ? "Hide sidebar"
        : "Fold sidebar";
    return h_flex()
      .id("sidebar-fold-toggle")
      .size(26)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(7)
      .text_color(t.dim)
      .cursor_pointer()
      .tooltip(label)
      .accessibility_label(label)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => toggleSidebar())
      .child(Icon("panel-left", 15));
  }

  searchBox(t, mac, width) {
    const hint = formatShortcut(
      keys().find((k) => k.section === "global" && k.action === "app.palette")?.keys,
      mac,
    );
    return h_flex()
      .id("sidebar-search")
      .h(28)
      .flex_1()
      .min_w(0)
      .items_center()
      .px(9)
      .gap(8)
      .rounded(8)
      .bg(t.canvas)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => run("app.palette"))
      .child(image("frame/welcome/herdr.png").size(15).rounded(4).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_size(12).child("Search or run"))
      .when(Boolean(hint) && width >= 210, (el) =>
        el.child(
          div()
            .flex_none()
            .px(5)
            .py(1)
            .rounded(4)
            .bg(t.chrome)
            .text_size(10)
            .text_color(t.dim)
            .child(hint),
        ),
      );
  }

  render() {
    const t = theme();
    const root = layout();
    const node = findNode(root, "sidebar");
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    const mac = window()?.platform === "macos";
    const hasLights = mac && !window()?.fullscreen;
    const toggle = this.toggleButton(t, narrow);

    if (narrow) {
      const rail = h_flex().size_full().bg(t.chrome).justify_center();
      return hasLights && window()?.titlebar === "none"
        ? rail
        : rail.pt(11).items_center().child(toggle);
    }
    if (hasLights)
      return h_flex().size_full().bg(t.chrome).pt(11).pr(8).items_center().justify_end().child(toggle);
    return h_flex()
      .size_full()
      .bg(t.chrome)
      .pt(11)
      .pl(9.5)
      .pr(8)
      .gap(4)
      .items_center()
      .child(this.searchBox(t, mac, width))
      .child(toggle);
  }
}
