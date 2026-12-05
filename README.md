# herdr-max

My [Herdr](https://herdr.dev) setup: a layout for directing agents, with spaces and agents on the left, the session in the middle, and a panel on the right for Files, Changes, PRs and Issues. Issues shows the current repo's [shipd](https://shipd.so) issues (with one-click worktree launch), or Linear for repos that opt in.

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

## Issues per repo

shipd is the default and needs no setup. The panel matches the repo's `origin` to its shipd app. A repo on Linear opts in from its own `.git/config`, which is never committed:

```sh
git config herdr.issues linear
git config herdr.linear-key "op://<vault>/<item>/credential"
```

## What's inside

| Panel | Mod | From |
| --- | --- | --- |
| Search row, spaces, agents, agent pill and quota gauges in the footer, panel toggle | `better-sidebar` | munza/herdr-mods |
| Tabs and pure-type toolbar with live count chips | `better-tabs` | munza/herdr-mods |
| Files | `better-files` | munza/herdr-mods |
| Changes | `better-changes` | munza/herdr-mods |
| PRs | `branch-pr` | munza/herdr-mods |
| Issues (shipd + one-click worktree launch, or Linear) | `max-issues` | fork of Branch Issue |
| Mod settings dialog | `better-config` | munza/herdr-mods |
| Search popup | `better-search` | munza/herdr-mods |

Shortcuts: search ⌘⌥P, mod settings ⌘⌥, (comma), panel toggle ⌘⇧B, files ⌘⇧E. On Linux, use Ctrl-Alt with P, comma, B and E.

**Ask aside:** select text in any pane and press ⌘⌥A (Ctrl-Alt-A on Linux). The same agent opens in a new pane beside it with your selection in its prompt, waiting for you to press Enter. A Claude Code pane is forked, so the new one knows the whole conversation; any agent also gets a line telling it how to read the original pane.

## What it reads and runs

- Git in each space's folder, `gh` for PR status, and `hc` to hand issues to agents.
- shipd's API for Issues, with a token from `SHIPD_TOKEN` in your login shell. Linear repos use their own key instead.
- The footer's quota gauges read your Claude Code login (`~/.claude/.credentials.json`) and ask Anthropic's usage endpoint for your limits every 3 minutes. For Codex they read its recent session files. Nothing else leaves your machine.

`RECIPE.md` has the full description: what each part does, what it runs, and how to check an install.

## Credits

The Better mods, Branch PR and Branch Issue are by [Tawsif Aqib](https://github.com/munza/herdr-mods), Apache 2.0. See `NOTICE`.
