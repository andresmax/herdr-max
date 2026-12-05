// herdr-max: the Look option (Settings > Look). A layout option can't change the theme,
// so the first view to render after the choice changes picks the theme once:
// mission-control for Mission control, and back to the theme Atelier had.
import { layout, layoutOptions, run, setShared, settings, shared, themes } from "herdr";

export const mission = () => layoutOptions().look === "mission";
// Only a layout that declares Look (herdr-max) is switched; any other layout using
// this mod keeps its own theme.
export const hasLook = () => Boolean(layout()?.options?.look);

export function syncLook() {
  if (!hasLook()) return;
  const look = mission() ? "mission" : "atelier";
  const last = shared("herdr-max.look");
  if (last === look) return;
  setShared("herdr-max.look", look);
  if (last === undefined && look === "atelier") return; // first run: nothing to switch
  if (look === "mission") {
    const pick = settings()?.theme;
    const now = typeof pick === "string" ? pick : (pick?.dark ?? pick?.light);
    if (typeof now === "string" && now !== "mission-control") setShared("herdr-max.atelier-theme", now);
    run("app.theme", { name: "mission-control" });
    return;
  }
  const names = new Set(themes().map((t) => t.name));
  const saved = shared("herdr-max.atelier-theme");
  const back = names.has(saved) ? saved : names.has("omarchy") ? "omarchy" : "herdr-max";
  run("app.theme", { name: back });
}
