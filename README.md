# herdr-max

My [Herdr](https://herdr.dev) setup: Herdr's default layout for directing agents, with spaces and agents on the left, the session in the middle, and a panel on the right for Files, Changes, PRs and Issues. Issues shows the current repo's [shipd](https://shipd.so) issues, or Linear for repos that opt in.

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
| Sidebar, pane headers | `sheet-side`, `sheet-pane` | Herdr |
| Tabs and panel buttons | `max-tabs` | fork of Herdr's `sheet-tabs` |
| Files | `better-files` | munza/herdr-mods |
| Changes | `better-changes` | munza/herdr-mods |
| PRs | `branch-pr` | munza/herdr-mods |
| Issues | `max-issues` | fork of Branch Issue |
| Mod settings dialog | `better-config` | munza/herdr-mods |
| Search popup | `better-search` | munza/herdr-mods |

Shortcuts: search ⌘⌥P, mod settings ⌘⌥, (comma), panel toggle ⌘⇧B, files ⌘⇧E. On Linux, use Ctrl-Alt with P, comma, B and E.

`RECIPE.md` has the full description: what each part does, what it runs, and how to check an install.

## Credits

`max-tabs` is adapted from Herdr Desktop's `sheet-tabs`. The Better mods, Branch PR and Branch Issue are by [Tawsif Aqib](https://github.com/munza/herdr-mods), Apache 2.0. See `NOTICE`.
