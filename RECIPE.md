# herdr-max

A [Herdr](https://herdr.dev) layout for directing agents. Every space and agent is on the left, the session you're working in is in the middle, and a panel on the right switches between Files, Changes, PRs and Issues. Issues follows the repo you're in: it shows shipd issues by default, or Linear for repos that opt in.

![herdr-max](preview.png)

This file is the brief for an agent installing herdr-max into a Herdr app home. It's also enough to rebuild it from an empty folder.

## Installing it

Asked to add this repo (`https://github.com/andresmax/herdr-max`) to a Herdr install:

1. Read `~/.config/herdr-app/AGENTS.md` first. Herdr rewrites it on every start, and it's the truth for this Herdr version.
2. Tell the person what the mods run before installing anything:
   - Git on each space's machine.
   - `gh` (Branch PR and Better Sidebar's PR status).
   - `hc` (handing work to agents).
   - `fetch` to `shipd.so`, and a Linear helper that talks to `api.linear.app`.
   - The shipd token lookup: `~/.claude/bin/secret`, or `op read` on a Mac.

   Branch PR can merge, comment and resolve threads when the person clicks to. Better Changes can stage and commit. Nothing writes on its own.
3. Clone the repo anywhere and run `./install.sh`. It needs `rsync`, `python3` and Go 1.23+. It:
   - copies `layouts/herdr-max.json` and the eight folders in `mods/` into the app home (`$HERDR_APP_HOME`, else `~/.config/herdr-app`), keeping any `settings` already in an installed `mod.json`;
   - builds `helpers/branch-pr` to `mods/branch-pr/bin/herdr-pr` and `helpers/max-issues` to `mods/max-issues/bin/herdr-linear`, for the machine it runs on;
   - adds the shortcuts from `keys/macos.json` or `keys/linux.json` to `keys.json`, leaving any key the person already uses alone and saying which ones it skipped;
   - runs `herdr-app check` on every mod.
4. Switch to it with `herdr-app do layout.switch '{"name":"herdr-max"}'`. The person's other layouts stay; `ctrl-shift-l` cycles back.
5. Check it against **Done when** below.

If the mods were already installed from munza/herdr-mods under the same names, `install.sh` replaces their code with these copies. That's intended: herdr-max pins them. Never overwrite an unrelated mod that happens to share a name.

To update, `git pull` and run `./install.sh` again.

## What you see

Herdr 0.1.20's default look (`main`), drawn by these mods. The whole window is `chrome`, with no title bar and no status row, and nothing draws a separating line. Terminals have 6px and 18px padding.

- **Sidebar, 268px.** A 46px top row (Better Sidebar's `top` view): a field that reads just "Search" and opens the palette, and the fold button. Under it, Spaces and Agents as one full-width switch on a `background` track. Spaces' sort and New space sit at the right of the This computer row, which always shows; Agents' sort sits in a row above that list. Then the lists themselves, and Better Sidebar's 37px footer with Settings, Mod settings and Add machine. A space's mark is a 10px color square with 3px corners, centered in an 18px slot so the tree lines meet it. The sidebar button folds it to a 44px rail (76px on a Mac), where Better Sidebar draws numbered spaces.
- **Tab row, 46px.** Better Tabs, drawn like Herdr's `sheet-tabs`: 35px tabs on the row's bottom edge with 9px top corners and no border. The active tab takes the sheet's fill, in medium weight, with 9px curved feet on each side, so it reads as the top of its pane. Others are `muted` and fill with `hover` on hover. The Files, Changes, PRs and Issues buttons and Better Sidebar's 36px panel toggle are centered on the same bottom 35px.
- **The sheet.** A `background` sheet with 11px corners, 8px clear of the window's right and bottom edges, holding the active tab's panes with Herdr's `sheet-pane` headers (32px).
- **The panel** is a second card of the same kind: 368px, 8px right of the sheet, `background` with 11px corners, no divider. Its mods get `bare: true`, so they drop their own frame and follow the card's grid (`CARD` in each `views/ui.js`): control boxes (pills, fields, back buttons, icon buttons) 8px from the card's edge, text 18px in, a 40px header, and no lines inside the card.
- **One pill everywhere.** Every tab-like control is the toolbar's pill: 26px high, 6px corners, 12px text, no border, `selected` with `foreground` text when chosen, `muted` and `hover` otherwise. That covers the toolbar, the sidebar's Spaces and Agents, the panels' own tabs (Changes and Commits, Branch and Repo, Branch and All), Better Config's choices and Better Search's chips. A chosen row is `selected` too.
- **Settings > Look** offers Pane gaps (off, 4, 8 or 12) and Sidebar button (fold to rail or hide), from the layout's `options`.

- **The panel** is a stack showing one view at a time:

| Button | Mod | For |
| --- | --- | --- |
| Files | `better-files` | Browsing and reading files, and handing them to an agent |
| Changes | `better-changes` | What changed, staging, commits and diffs |
| PRs | `branch-pr` | What stands between the branch's PR and a merge |
| Issues | `max-issues` | The repo's shipd issues, or Linear issues where the repo opts in |

Better Config has no block: it's a dialog of every mod's settings, opened from the footer's Mod settings button. Better Search is a popup that finds any tab, agent, space, file, command or PR, opened by its key.

**Issues (`max-issues`) on a shipd repo:**
- A 42px header reads "shipd · <app>", with Open in shipd and refresh.
- Below it are five equal count tiles: Doing, Review, Blocked, Todo and Backlog. Each shows its count at 15px with a 10.5px label. Empty tiles are dim and the chosen one sits on `selected`.
- The list below shows the chosen status. Each row has a priority dot (urgent `ansi1`, high `ansi3`, medium `accent`), the full title wrapped, then the identifier in the code font, the priority in its colour, and `● <agent>` when an agent holds the issue.
- An open issue shows its title, status, priority and a Send to agent menu, then Done when (✓ or ○ per criterion with done/total), the description in Markdown, and comments.
- A repo shipd doesn't know shows the two `git config` lines that switch it to Linear.

On a Linear repo the panel is Branch Issue's Linear view, unchanged: the branch's issues, all issues, details, comments and worktrees.

## How it behaves

- **Picking a tracker.** Each repo picks one in its own `.git/config`, never committed. With nothing set, it's shipd, matched by `git remote get-url origin` through `GET /api/v1/apps/resolve?repo=`. A repo opts into Linear with `git config herdr.issues linear`, or by setting `git config herdr.linear-key op://…` alone; `herdr.issues shipd` keeps it on shipd either way. The key setting names the 1Password item with that workspace's key; it's read through `secret` into the helper's environment only, and without it the helper reads `LINEAR_API_KEY` from the login shell. A key value that isn't an `op://` reference is never used: the panel says to move it into 1Password. The panel re-reads this when the space or folder changes and on every refresh (60s), so a change shows within a minute.
- **shipd reads.** The token comes from `~/.claude/bin/secret shipd-agent-token "op://Personal/shipd agent claude/credential"` on Linux, the same helper on a connected Herdr machine, else `op read` on a Mac. Counts come from the app's `issue_counts`. Lists come from `GET /apps/<slug>/issues?status=<s>`, one request per status, because the unfiltered list stops at 200 and includes done issues. An open issue is `GET /issues/<identifier>`. A 401 drops the cached token.
- **Choosing a tile.** The panel opens on the first status with issues, unless the person picked one for that app (remembered per app slug).
- **Send to agent.** It lists the agents in the space, then Start for each installed agent from `knownAgents()`. A running agent gets the message through `hc send`. A new one starts with `tab.new` and the message as its first prompt, except `agy`, which gets `--prompt-interactive <message>`. The message names the issue, its URL, says to read it with `shipd_get_issue` and work from its Done when list, and says not to push or deploy unless asked.
- The panel never changes shipd issues.
- **Folding spaces.** In the Spaces list, the space row's right end, after the PR, holds the fold control: a chevron while the row is hovered, otherwise the tab count when the space is folded and nothing when it's open. The avatar and tree lines keep their places. A folded space shows only its row. Only a click folds a space. A space nobody has opened starts folded unless it's the shown space or its status is working, blocked or done. Once a space is open, whether by hand, by being shown or by an agent starting there, it stays open when you leave it. Each space's state is kept in `localStorage` (`spaces.folded`, id → bool). A blocked agent always opens its space. The chevron stops its press, so it never selects or drags the row.

## Built from

- `layouts/herdr-max.json`: Herdr 0.1.20's `main` (`cloned_from`), with Better Sidebar in place of `sheet-side` (top, lists and footer) and Better Tabs in place of `sheet-tabs`. Node ids are `main`'s, because the sheet mods find nodes by id. Its options keep Pane gaps and Sidebar button; Space marks and Helpers are `sheet-side`'s and would do nothing here. The toolbar buttons are `panel` actions with `container: "panel"`, `stack: "panel-body"`, and Better Tabs' `rememberPanels` keeps each space's panel. The Issues button's icon is `mods/max-issues/icons/issue.svg`.
- `mods/`: seven mods vendored from [munza/herdr-mods](https://github.com/munza/herdr-mods) at commit `35425e6` (2026-11-25): Better Files 1.7.0, Better Changes 2.7.0, Better Sidebar 3.10.0, Better Tabs 3.3.0, Better Config 0.4.0, Better Search 0.1.0 and Branch PR 2.6.0. Their briefs are in `recipes/`. Changed for herdr-max, each marked `herdr-max:` in the code: Better Sidebar's spaces view (folding, the color squares, the machine row's actions), lists (the switch), footer, panel toggle and its new `top` view; Better Tabs' tab bar and its two foot icons; and the `bare` prop in the `views/ui.js` of Better Files, Better Changes and Branch PR, with the house pill in the last two; Better Config's choices and Better Search's chips take the house pill too.
- `mods/max-issues`: Branch Issue 2.5.0 forked. `shipd/source.js` has the tracker choice, token and reads; `shipd/panel.js` has the shipd views and handoff; `main.js` routes per repo; `linear/reads.js` adds the per-repo key. The GitHub Issues mode is gone. `recipes/branch-issue.md` describes the Linear half.
- `helpers/branch-pr` and `helpers/max-issues`: upstream's Go helpers, no dependencies, built by `install.sh`.
- `keys/`: the mods' shortcuts. On a Mac: Cmd-Shift-E files, Cmd-Shift-B panel toggle, Cmd-Alt-, mod settings, Cmd-Alt-P search. On Linux they're Ctrl-Alt-E, -B, -, and -P, because Hyprland and most Linux desktops take Super.

## Watch out

- Herdr loads mod code through a symlink but not the icons, so `install.sh` copies. Edit the repo, then run `install.sh` again.
- The panel is 368px because the mods are drawn for that width. The tiles fit five across only at about 340px or more.
- Better Search's `$` issue search looks for `branch-issue`'s helper, which herdr-max doesn't ship, so `$` stays empty. `#` (PRs) works.
- Herdr hands a new agent's `task` over as a trailing argument. A CLI that refuses one needs an entry in `PROMPT_FLAG` in `mods/max-issues/shipd/panel.js`.
- The shipd token path assumes Max's `secret` helper and 1Password item. Change `TOKEN_REF` in `shipd/source.js` for another setup.
- Theme picks belong to a layout, so switching to herdr-max shows Herdr's default theme until one is picked for it.

## Done when

- `herdr-app check` passes for all eight mods, and the layout shows with all four panel buttons and their icons.
- Each button opens its panel; PRs shows real data or says what's missing about `gh`.
- In a shipd repo, Issues shows "shipd · <app>", the five tiles match the app's open counts in shipd, and a tile click lists that status.
- Opening an issue shows its Done when list, and Send to agent → a running agent delivers the message to it.
- In a repo with `git config herdr.issues linear`, the panel switches to the Linear view within a minute.
