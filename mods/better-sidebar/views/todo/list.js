// Where a space's todo list lives, and writing it back. The Todo panel and the sidebar's Todos
// tab both use this; better-sidebar/views/todo/ holds an identical copy, because a mod can't
// import another mod's files. tests/max-todo.test.mjs checks the two copies match.
import { exec, readTextFile, writeTextFile } from "herdr";

// The list of the repo at `sp.folder`: TODO.md at its main checkout's root, so every worktree
// shares one, or TODO.local.md when the repo commits a TODO.md of its own.
export async function findList(sp) {
  const on = sp.machine ?? null;
  const r = await exec("git", ["-C", sp.folder, "rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], { on });
  if (r.code !== 0) return { root: sp.folder, name: "TODO.md", path: `${sp.folder.replace(/\/$/, "")}/TODO.md`, git: null, on };
  const [common, top] = r.stdout.trim().split("\n");
  const root = common.endsWith("/.git") ? common.slice(0, -5) : top;
  const tracked = (await exec("git", ["-C", root, "ls-files", "--error-unmatch", "--", "TODO.md"], { on })).code === 0;
  const name = tracked ? "TODO.local.md" : "TODO.md";
  return { root, name, path: `${root}/${name}`, git: common, on };
}

async function writeList(list, text, expected) {
  if (!list.on) return writeTextFile(list.path, text, expected);
  // writeTextFile is this machine only; on another one the shell writes it.
  const r = await exec("sh", ["-c", 'printf %s "$1" > "$2"', "_", text, list.path], { on: list.on });
  if (r.code !== 0) throw new Error(r.stderr?.trim() || `Couldn't write ${list.path}`);
}

// Keeps the list out of Git, for every worktree of the repo, without touching .gitignore.
export async function excludeList(list) {
  if (!list.git || list.excluded) return;
  list.excluded = true;
  await exec("sh", ["-c", 'mkdir -p "$1/info" && { grep -qxF "$2" "$1/info/exclude" 2>/dev/null || printf "%s\\n" "$2" >> "$1/info/exclude"; }', "_", list.git, `/${list.name}`], { on: list.on });
}

// Applies `change` to the file as it is now, not as it was read; a write that lost a race with
// someone else's reads again and retries. `change` returns null when its line is gone, and then
// this returns false.
export async function changeList(list, change) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const fresh = await readTextFile(list.path, { on: list.on });
    const next = change(fresh);
    if (next === null) return false;
    await excludeList(list);
    try {
      await writeList(list, next, fresh);
    } catch (e) {
      if (attempt < 2 && /stale|match|changed/i.test(e.message ?? "")) continue;
      throw e;
    }
    return true;
  }
  return true;
}
