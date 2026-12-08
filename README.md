# herdr-max

My [Herdr](https://herdr.dev) setup: a layout for directing agents, with spaces and agents on the left, the session in the middle, and a panel on the right for Files, Changes, PRs and Todo. Todo is the current repo's to-do list: a Markdown file that stays on your machine. You can hand a todo to an agent, start it in a new worktree, or turn it into an issue when you're ready.

Ships a built-in warm default theme (`themes/herdr-max.json`) and automatically follows your live [Omarchy](https://omarchy.org) theme when `~/.config/herdr-app/themes/omarchy.json` is present.

![herdr-max](preview.png)

## Install

Point your Herdr agent at it:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/andresmax/herdr-max
```

Or do it yourself (needs `rsync`, `python3` and Go 1.23+):

```sh
git clone https://github.com/andresmax/herdr-max.git
cd herdr-max
./install.sh
herdr-app do layout.switch '{"name":"herdr-max"}'
```

Run `./install.sh` again after a pull. It keeps your mod settings and never replaces a shortcut you already use.

## Todo per repo

Each repo keeps its list in `TODO.md` at the root of its main checkout, so all its worktrees share one list. The panel adds the file to `.git/info/exclude`, so it never gets committed. A repo that already commits a `TODO.md` of its own gets `TODO.local.md` instead.

```md
- [ ] Fix the invoice footer due:2026-12-10
- [x] Rename onboarding step 3 done:2026-12-07 → ABC-12
```

Type in the box at the top of the panel. End with a day to set when it's due: `fri`, `tomorrow`, `dec 12`, `in 3d`. Click a box to check it off, click the text to edit it. The `⋯` menu (or a right-click) sets a due date, sends the todo to an agent, starts an agent on it in a new worktree, or has Claude Code shape it into an issue with `/issue`. You and your agents can edit the file by hand too; the panel picks up changes within two seconds.

The **Todos** tab in the left sidebar lists the open todos of every space you have open, grouped by space, with overdue and today first. Its count is what's due today or overdue. Click a todo to go to its space and open the Todo panel, or click its box to check it off.

## What's inside

| Panel | Mod | From |
| --- | --- | --- |
| Search row, spaces, agents, agent pill and quota gauges in the footer, panel toggle | `better-sidebar` | munza/herdr-mods |
| Tabs and pure-type toolbar with live count chips | `better-tabs` | munza/herdr-mods |
| Files | `better-files` | munza/herdr-mods |
| Changes | `better-changes` | munza/herdr-mods |
| PRs | `branch-pr` | munza/herdr-mods |
| Todo: the repo's local to-do list | `max-todo` | herdr-max, with Branch Issue's UI kit |
| Mod settings dialog | `better-config` | munza/herdr-mods |
| Search popup | `better-search` | munza/herdr-mods |

Shortcuts: search ⌘⌥P, mod settings ⌘⌥, (comma), panel toggle ⌘⇧B, files ⌘⇧E. On Linux, use Ctrl-Alt with P, comma, B and E.

**Ask aside:** select text in any pane and press ⌘⌥A (Ctrl-Alt-A on Linux). The same agent opens in a new pane beside it with your selection in its prompt, waiting for you to press Enter. A Claude Code pane is forked, so the new one knows the whole conversation; any agent also gets a line telling it how to read the original pane.

## What it reads and runs

- Git in each space's folder, `gh` for PR status, and `hc` to hand todos to agents.
- Todo reads and writes the repo's `TODO.md` and adds one line to `.git/info/exclude`.
- The footer's quota gauges read your Claude Code login (`~/.claude/.credentials.json`) and ask Anthropic's usage endpoint for your limits every 3 minutes. For Codex they read its recent session files. Nothing else leaves your machine.

`RECIPE.md` has the full description: what each part does, what it runs, and how to check an install.

## Credits

The Better mods, Branch PR and Branch Issue are by [Tawsif Aqib](https://github.com/munza/herdr-mods), Apache 2.0. See `NOTICE`.
