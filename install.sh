#!/bin/sh
# Installs herdr-max into Herdr: the layout, its mods, the PR helper built for this
# machine, and the mods' shortcuts. Run it again after a pull; it updates in place.
# - Settings you changed in a mod (Better Config writes them into its mod.json) are kept.
# - Shortcuts are added to your keys.json; a key you already use is left alone and reported.
# - The layout is copied, not switched to: herdr-app do layout.switch '{"name":"herdr-max"}'
set -eu
cd "$(dirname "$0")"
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
for tool in rsync python3 go; do
  command -v "$tool" >/dev/null 2>&1 || { echo "herdr-max needs $tool" >&2; exit 1; }
done
mkdir -p "$home/mods" "$home/layouts" "$home/themes"

for dir in mods/*/; do
  mod=$(basename "$dir")
  target="$home/mods/$mod"
  saved=$(python3 -c 'import json,sys
try: print(json.dumps(json.load(open(sys.argv[1])).get("settings") or {}))
except Exception: print("{}")' "$target/mod.json")
  mkdir -p "$target"
  # bin holds the built helper, .cache Better Files' picture copies, *.d.ts Herdr's types.
  rsync -a --delete --exclude bin --exclude .cache --exclude '*.d.ts' --exclude jsconfig.json "$dir" "$target/"
  python3 -c 'import json,sys
path, saved = sys.argv[1], json.loads(sys.argv[2])
if saved:
    m = json.load(open(path)); m["settings"] = saved
    open(path, "w").write(json.dumps(m, indent=2) + "\n")' "$target/mod.json" "$saved"
done

build() { # helper source, mod, binary
  mkdir -p "$home/mods/$2/bin"
  go -C "helpers/$1" build -trimpath -buildvcs=false -o "$home/mods/$2/bin/.$3.new" .
  mv "$home/mods/$2/bin/.$3.new" "$home/mods/$2/bin/$3"
}
build branch-pr branch-pr herdr-pr

cp themes/herdr-max.json "$home/themes/herdr-max.json"
cp themes/mission-control.json "$home/themes/mission-control.json"
cp layouts/herdr-max.json "$home/layouts/herdr-max.json"
# Pull live colors from Omarchy when its generated theme is present; keep the built-in Atelier default otherwise.
if [ -f "$home/themes/omarchy.json" ]; then
  python3 - "$home/layouts/herdr-max.json" <<'PY'
import json, sys
path = sys.argv[1]
doc = json.load(open(path))
doc["theme"] = "omarchy"
open(path, "w").write(json.dumps(doc, indent=2) + "\n")
PY
fi

# Shells show a small terminal window instead of Herdr's prompt arrow, everywhere Herdr draws
# a program's icon (tabs, pane headers, the sidebar). Adds to programs.json; an icon you set
# for shells yourself stays.
python3 - "$home/programs.json" <<'PY'
import json, os, sys
path = sys.argv[1]
doc = json.load(open(path)) if os.path.exists(path) else {}
shell = doc.setdefault("programs", {}).setdefault("shell", {})
if "icon" not in shell:
    shell.update({"icon": "mods/better-sidebar/icons/terminal.svg", "tint": True})
    open(path, "w").write(json.dumps(doc, indent=2) + "\n")
PY

# trees (the issue TUI) gets its own full-color icon and name in tabs, pane headers and
# the sidebar. A picture, so tint is off. Refreshed on every install; the "trees" entry is ours.
# Herdr caches an icon by its path until restart, so the file is named after its contents:
# a changed icon gets a new path and shows at once.
mkdir -p "$home/icons-max"
python3 - "$home" icons/trees.png <<'PY'
import hashlib, json, os, shutil, sys
home, src = sys.argv[1], sys.argv[2]
name = "trees-" + hashlib.sha256(open(src, "rb").read()).hexdigest()[:8] + ".png"
for old in os.listdir(f"{home}/icons-max"):
    if old.startswith("trees") and old.endswith(".png") and old != name:
        os.remove(f"{home}/icons-max/{old}")
shutil.copyfile(src, f"{home}/icons-max/{name}")
path = f"{home}/programs.json"
doc = json.load(open(path)) if os.path.exists(path) else {}
doc.setdefault("programs", {})["trees"] = {"name": "trees", "icon": f"icons-max/{name}", "tint": False}
open(path, "w").write(json.dumps(doc, indent=2) + "\n")
PY

case "$(uname)" in Darwin) keys=keys/macos.json ;; *) keys=keys/linux.json ;; esac
python3 - "$home/keys.json" "$keys" <<'PY'
import json, os, sys
path, ours = sys.argv[1], json.load(open(sys.argv[2]))
if not os.path.exists(path):
    print(f"No {path}: Herdr uses its defaults. Add these keys yourself if you want them: {sys.argv[2]}")
    sys.exit()
keys = json.load(open(path)); added, skipped = [], []
for section, binds in ours.items():
    have = keys.setdefault(section, {})
    for key, action in binds.items():
        if key not in have: have[key] = action; added.append(key)
        elif have[key] != action: skipped.append(f"{key} (already {have[key]})")
if added:
    open(path, "w").write(json.dumps(keys, indent=2, ensure_ascii=False) + "\n")
print("Keys added: " + (", ".join(added) or "none"))
if skipped: print("Keys left alone: " + ", ".join(skipped))
PY

if command -v herdr-app >/dev/null 2>&1; then
  for dir in mods/*/; do herdr-app check "$home/mods/$(basename "$dir")" 2>&1 | tail -1; done
fi
echo "Installed herdr-max in $home. Switch to it: herdr-app do layout.switch '{\"name\":\"herdr-max\"}'"
