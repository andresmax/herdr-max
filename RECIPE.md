# herdr-max

A [Herdr](https://herdr.dev) layout for directing agents. Every space and agent is on the left, the session you're working in is in the middle, and a panel on the right switches between Files, Changes, PRs and Todo. Todo follows the repo you're in: it's that repo's to-do list, a Markdown file that never leaves the machine.

![herdr-max](preview.png)

This file is the brief another agent can rebuild herdr-max from with an empty folder. To install it from this repo instead, follow **Installing it** at the end.

## What you see

Built on Herdr 0.1.20's sheet layout (`main`), styled as a calm, borderless high-tech workspace. The whole window is `chrome`, with no title bar and no status row. Terminals have 14px vertical and 24px horizontal padding (`[14, 24]`).

- **Theme & colors.** Ships a warm default theme in `themes/herdr-max.json` (`#141310` chrome, `#1b1a16` cards, `#efe7d6` foreground, `#d8a85a` accent). On Omarchy machines, `install.sh` points the installed layout at `omarchy`, so all surfaces, space marks, tree rails, and accents follow `omarchy theme set` live.
- **Sidebar, 268px.** Better Sidebar's `top` view (46px: recessed `canvas` search well with shortcut chip and the sidebar fold/hide button), then a recessed `canvas` `Spaces` / `Agents` switcher above Better Sidebar's spaces and agents, and a 37px footer with Settings, Mod settings, the agent pill (`READY` / `LIVE` / `ATTN`), Claude and Codex quota gauges, and Add machine. A space's mark, set by Space marks, is either a 15×15px rounded (`4px`) keycap holding the space's first letter or a plain 10×10px square with 3px corners, centered in an 18px slot and colored from the active theme's ANSI palette (`ansi1`–`ansi6`). Tree rails under a space are one solid color, `ansi3` mixed 27% into `chrome`. A space row carries its branch as a muted pill (18px tall, 5px corners, max 150px) and its PR as a pill tinted in the PR's status color with a 10px icon. Working agents spin a hairline arc (`spinner.svg`), `blocked` pulses softly, and `done` shows `✦`. Folding to the 44px rail (76px on a Mac) draws matching 18×18px numbered keycaps and hides the fleet pill.
- **Tab row, 46px.** Better Tabs, drawn like Herdr's `sheet-tabs`: 35px tabs on the row's bottom edge with 11px top corners and no border. The active tab takes the sheet's fill, in medium weight, with 9px curved feet on each side, so it reads as the top of its pane. Others are `muted` and fill with `hover` on hover. The pure-type `Files`, `Changes`, `PRs` and `Todo` buttons (icons appear only in the overflow dropdown) sit inside a recessed `canvas` well with live per-space count chips, centered in the 46px row beside Better Sidebar's 36px panel toggle.
- **The sheet.** A `background` sheet with 13px corners, 8px clear of the window's right and bottom edges, holding the active tab's panes with Herdr's `sheet-pane` headers (32px).
- **The panel** is a second card of the same kind: 368px, 8px right of the sheet, `background` with 13px corners, no divider. Its mods get `bare: true`, so they drop their own frame and follow the card's grid (`CARD` in each `views/ui.js`): control boxes (pills, fields, back buttons, icon buttons) 8px from the card's edge, text 18px in, a 40px header, and no lines inside the card.
- **One borderless pill everywhere.** Every tab-like control is borderless: `selected` with `foreground` text when chosen, `muted` and `hover` otherwise. That covers the toolbar, the sidebar's Spaces and Agents, the panels' own tabs (Changes and Commits, Branch and Repo, Branch and All), Better Config's choices, Better Search's chips, count badges, and chosen rows.
- **Settings > Look** offers four of the layout's `options`: Look (Atelier or Mission control, below), Space marks (Letter, the default, or Color), Pane gaps (off, 4, 8 or 12: the space between split panes and between the terminal and the panel, keeping 13px pane corners) and Sidebar button (fold to rail or hide).
- **Look: Atelier or Mission control** (Settings > Look). A layout option can't change the theme, so Better Sidebar's `views/look.js` switches it once when the choice changes: `themes/mission-control.json` for Mission control, and back to the theme Atelier had (`omarchy` or `herdr-max`). Mission control also draws plain 10px color squares for spaces, agent states as caps words in the terminal font (WORKING, IDLE, and BLOCKED on an amber chip), the machine row and Todo header in caps, a 34px strip under the terminals counting working and blocked agents (`telemetry-strip`, shown by the option), and an alert at the foot of the panel naming the first blocked agent (`blocked-alert`, shown only while one is blocked, by `views/telemetry.js`). A click on either goes to that agent.
- **Shell icon:** `install.sh` adds a `shell` entry to `programs.json` pointing at `mods/better-sidebar/icons/terminal.svg`, so tabs, pane headers and the sidebar show a small terminal window for shells. An icon you already set for shells stays. Where the icon already names the program (a shell, Claude Code), the sidebar and tabs drop the program's name.

- **The panel** is a stack showing one view at a time:

| Button | Mod | For |
| --- | --- | --- |
| Files | `better-files` | Browsing and reading files, and handing them to an agent |
| Changes | `better-changes` | What changed, staging, commits and diffs |
| PRs | `branch-pr` | What stands between the branch's PR and a merge |
| Todo | `max-todo` | The repo's to-do list, from a local Markdown file |

Better Config has no block: it's a dialog of every mod's settings, opened from the footer's Mod settings button. Better Search is a popup that finds any tab, agent, space, file, command or PR, opened by its key.

**Todo (`max-todo`):**
- A 40px bare header reads "Todo", then the repo's folder name in `dim` (the file's path is its tooltip), and an edit button that opens the file in `$VISUAL` or `$EDITOR` in a new tab.
- Under it, a 32px add box: "Add a todo · end with fri, tomorrow, dec 12…".
- Then the list in groups, each with a count, leaving out any that are empty: Overdue (an `ansi1` dot), Today (`ansi3`), Upcoming (by date), No date (in file order) and Done (folded until opened, with a Clear button when open).
- Each row has a 15px rounded check box (`ansi1` border when overdue, `ansi2` fill with a check when done), the text wrapped with the first line of its notes under it in `dim`, then `→ <key>` in the code font if it became an issue, the due day (Today, Tomorrow, a weekday within the week, else "Dec 20") in `ansi1` when overdue, `ansi3` today and `dim` otherwise, and a `⋯` menu. Done rows are `dim` and struck through.
- A click on the text opens the todo on its own, with a back arrow in the header: a check box and a 34px text field; for an open todo, Due with Today, Tomorrow, Next week and No date (the current one highlighted, plus its date if it's another); Notes, a text box that grows from 4 to 18 rows; a `Hand it on` menu with the send, start, worktree and issue choices; and Delete. A done todo shows "Done <day>" in place of Due.
- The menu, also on right-click: Open; Due today, Due tomorrow, Due next week, No due date; Send to each agent in the space; Start each installed agent; `New worktree · <Agent>`; Make it an issue; Delete.

## How it behaves

- **The todo file.** `git rev-parse --git-common-dir` finds the main checkout, so every worktree of a repo shows the same list, at `<main checkout>/TODO.md`. If the repo commits a `TODO.md` of its own (`git ls-files --error-unmatch`), the list is `TODO.local.md` instead. As soon as the file exists, the panel adds `/TODO.md` (or `/TODO.local.md`) to `<git common dir>/info/exclude`, once; `.gitignore` is never touched. Outside Git, the list is `TODO.md` in the space's folder.
- **The format.** A todo is a Markdown checklist line, `- [ ] text`, with `due:YYYY-MM-DD`, `done:YYYY-MM-DD` and a trailing `→ KEY` as optional tokens. A todo's notes are the lines under it indented deeper than it that aren't todos themselves, with blank lines between them; the panel writes them two spaces deeper than the todo. Every other line (headings, loose text, blank lines) is kept as written. Dates are local calendar days, compared as strings.
- **Adding.** The add box reads a due date from the last one to three words only: `today`, `tomorrow`, a weekday (today counts, so `mon` on a Monday is today), `next week` (next Monday), `dec 12` or `12 dec` (next year once the day has passed), `in 3d`, `in 2 weeks`, `+3d`, an ISO date, or `due:` anywhere. "Call mon about the fri release" keeps its words and gets no date.
- **Editing an open todo.** Its text and notes save on Enter (text only) or when a press lands anywhere outside the field (`on_mouse_down_out` blurs it, and the blur saves). Esc in a field puts the saved text back; Esc elsewhere, or the back arrow, returns to the list and saves what was typed. A change made to the file meanwhile shows in a field you aren't typing in. If the todo's line disappears from the file, the panel goes back to the list and says so.
- **Writing.** Writes go one at a time. Each change reads the file again, rewrites only its own line, found by its text nearest to where it was (deleting or clearing also takes its notes), and writes with `writeTextFile`'s expected-text check, retrying up to three times if someone else wrote meanwhile. A line that's gone changes nothing and the panel says so. In a space on another machine it writes through the shell there. The panel re-reads the file every 1.5s while shown and every 10s while hidden, for the count chip.
- **Handing a todo on.** A running agent gets the todo through `hc send`. `Start <Agent>` opens a tab in the space with the todo as its first prompt (`agy` uses `--prompt-interactive <message>`). `New worktree · <Agent>` creates a unique `todo-<slug>` branch from `origin/HEAD` (or `HEAD`) under `<worktrees.directory>/<repo>/<branch>`, opens it as a new space with `space.new`, and starts the agent there. Each message gives the todo, its due date and the file's path, and asks the agent to check the line off with `done:` when it's finished.
- **Make it an issue.** Starts Claude Code in a new tab with `/issue <todo>`, and asks it to check the line off and append ` → <issue key>` once the issue is filed. The `/issue` skill decides where the issue goes; the panel talks to no tracker itself.
- **The agent pill.** A click on the footer's pill (`READY` / `LIVE` / `ATTN` / `N ATTN · M LIVE`) focuses the next blocked or working agent, blocked first, cycling on each click; with none active it runs `agent.next`. A right-click opens the Fleet Popover, an upward popover listing all active agents grouped by Needs you → Done → Working → Ready, each with its space keycap, space name, live status glyph, one-click focus jump, and a Cycle next button.
- **Quota gauges.** Two small gauges in the footer, C for Claude and X for Codex, each fill a 3px bar with the higher of the 5-hour and 7-day use, turning to a warning color from 85%. A click opens Quota & Burn: each provider's plan, its 5-hour and 7-day windows with reset times, and a refresh button. They refresh on start and every 180s while the window is visible, and the last reading is cached in `localStorage` so they draw at once. A provider that isn't signed in has no gauge.
- **Ask aside.** Select text in any terminal and press Ctrl-Alt-A (Cmd-Alt-A on a Mac). The same agent that runs in that pane (Claude Code when it's a shell) starts in a new pane to its right, in the same folder, with the selection pasted into its prompt and not sent: press Enter to ask. A Claude Code pane is forked: the new pane starts with `claude --resume <session> --fork-session`, so it has the whole original conversation and the original is left alone. Other agents start fresh. Under the selection, every prompt gets one line pointing back: `(Selected from Herdr terminal t7 in ~/Code/x. For more of where it came from: hc read t7 --lines 200)`, which any agent inside Herdr can run. When Herdr reports no selection, which happens with a mouse selection in a Claude Code pane, it uses the clipboard, where the selection landed; with an empty clipboard, a toast says to select text first.
- **Toolbar count chips.** `better-changes`, `branch-pr`, and `max-todo` publish per-space counts into `shared("herdr-max.counts")` when their data refreshes (`max-todo` counts open todos); `better-tabs` renders quiet borderless count chips inside the `Changes`, `PRs`, and `Todo` buttons when non-zero.
- **Folding spaces.** In the Spaces list, the space row's right end, after the PR, holds the fold control: a chevron while the row is hovered, otherwise the tab count when the space is folded and nothing when it's open. The avatar and tree lines keep their places. A folded space shows only its row. Only a click folds a space. A space nobody has opened starts folded unless it's the shown space or its status is working, blocked or done. Once a space is open, whether by hand, by being shown or by an agent starting there, it stays open when you leave it. Each space's state is kept in `localStorage` (`spaces.folded`, id → bool). A blocked agent always opens its space. The chevron stops its press, so it never selects or drags the row.
- **Ordering machines.** Dragging a machine header onto another moves that machine's whole section to the target's place, with an accent line showing where it will land, and the dragged header dims while it moves. A click without a drag still folds the section. The order is kept in `localStorage` (`machines.order`, a list of machine names, with `""` for this computer). Machines missing from it follow in the usual order: this computer, then by name.

## Built from

- `layouts/herdr-max.json`: Herdr 0.1.20's `main` (`cloned_from`), with Better Sidebar in place of `sheet-side`'s top row (`view: "top"`), lists, and footer, and Better Tabs in place of `sheet-tabs`. Defaults to `"theme": "herdr-max"`, `13px` sheet/panel corners, and `[14, 24]` terminal padding. Node ids are `main`'s, because the sheet mods find nodes by id. Its options are Look, Space marks, Pane gaps (each adds a `panel-gap` with `size.px`) and Sidebar button; `main`'s Helpers option is gone. The toolbar buttons are `panel` actions with `container: "panel"`, `stack: "panel-body"`, and Better Tabs' `rememberPanels` keeps each space's panel. The Todo button's icon is `mods/max-todo/icons/todo.svg`.
- `themes/herdr-max.json`: built-in warm Atelier fallback palette (`install.sh` switches the installed layout to `"omarchy"` when `~/.config/herdr-app/themes/omarchy.json` exists).
- `mods/`: seven mods vendored from [munza/herdr-mods](https://github.com/munza/herdr-mods) at commit `35425e6` (2026-11-25): Better Files 1.7.0, Better Changes 2.7.0, Better Sidebar 3.10.0, Better Tabs 3.3.0, Better Config 0.4.0, Better Search 0.1.0 and Branch PR 2.6.0. Their briefs are in `recipes/`. Changed for herdr-max: Better Sidebar's unified top search bar (`views/top.js`), spaces view (folding, ANSI-derived rounded monogram keycaps), warm tree rails, branch and PR pills, `spinner.svg` hairline working spinner / pulsing `blocked` / `✦` `done` glyphs, recessed `Spaces`/`Agents` switcher, footer agent pill with Fleet Popover, quota gauges (`quota/source.js`), Ask aside (`views/ask-aside.js`, run from the panel toggle's command loop, because Herdr only delivers a mod's key command to a copy on screen), and panel toggle; Better Tabs' 11px-corner sheet tab bar, pure-type recessed toolbar with live `herdr-max.counts` chips, and two foot icons; `better-changes` and `branch-pr` publishing per-space counts; and the `bare` prop and borderless house pill across Better Files, Better Changes, Branch PR, Better Config, and Better Search.
- `mods/max-todo`: herdr-max's own. `todo.js` is the file format and dates, pure, with its tests in `tests/max-todo.test.mjs` (`node --test tests/`); `main.js` is the panel; `ui.js` and `menus.js` are Branch Issue 2.5.0's design kit and chooser.
- `helpers/branch-pr`: upstream's Go helper, no dependencies, built by `install.sh`.
- `keys/`: the mods' shortcuts. On a Mac: Cmd-Shift-E files, Cmd-Shift-B panel toggle, Cmd-Alt-, mod settings, Cmd-Alt-P search, and Cmd-Alt-A Ask aside (in the `terminal` section). On Linux they're Ctrl-Alt-E, -B, -, -P and -A, because Hyprland and most Linux desktops take Super.

## Watch out

- Herdr loads mod code through a symlink but not the icons, so `install.sh` copies. Edit the repo, then run `install.sh` again.
- The panel is 368px because the mods are drawn for that width.
- Better Search's `$` issue search looks for `branch-issue`'s helper, which herdr-max doesn't ship, so `$` stays empty. `#` (PRs) works.
- Herdr hands a new agent's `task` over as a trailing argument. A CLI that refuses one needs an entry in `PROMPT_FLAG` in `mods/max-todo/main.js`.
- Make it an issue needs Claude Code with an `/issue` skill. Without one, Claude gets an unknown command; the todo stays as it was.
- The quota gauges depend on files Claude Code and Codex write (`~/.claude/.credentials.json`, `~/.codex/sessions`). On a Mac, Claude Code keeps its login in the Keychain instead, so the Claude gauge stays hidden there.
- Theme picks in Settings override the layout and persist per machine. Fresh installs auto-use `omarchy` on Omarchy machines or `themes/herdr-max.json` elsewhere.

- Ask aside writes the selection plus its pointer line to the clipboard (`wl-copy`, `xclip` or `pbcopy`) and runs `terminal.paste` in the new pane, because a paste is the only input that doesn't press Enter; it replaces what the clipboard held. To fork, it finds the Claude session in the source pane: `hc get <terminal>` gives the pane's process, `ps` gives its descendants, and Claude Code's `~/.claude/sessions/<pid>.json` maps a running Claude process to its `sessionId`. With no match (a pane on another machine, an older Claude Code), it starts a fresh Claude. An agent reports itself about a second before its prompt box takes input, so it waits for the new pane's screen to hold still for 900ms, pastes, then counts the selection's first 16 characters, Claude Code's `[Pasted text` and the pointer on the screen, and pastes again if none of those counts went up, up to four tries. It counts rather than searches because a fork shows the old conversation, which may already hold the selected text.

## Done when

- `herdr-app check` passes for all eight mods, and the layout shows with the recessed search row, `Spaces`/`Agents` switcher, pure-type `Files · Changes · PRs · Todo` toolbar, and the bottom-left Fleet Telemetry pill.
- On Omarchy, `herdr-max` pulls colors from `omarchy.json` (and follows `omarchy theme set`); elsewhere it uses `themes/herdr-max.json`.
- Spaces render as letter keycaps colored from the active theme's ANSI palette, and as plain squares after Settings > Look > Space marks > Color.
- With two agents working, each click on the footer pill focuses the next one; a right-click opens the Fleet Popover. Signed into Claude Code on Linux, the C gauge shows and its popover lists the 5-hour and 7-day windows.
- Each toolbar button opens its panel and displays live count chips when the active space has uncommitted changes, open PRs, or open todos.
- In a Git repo, adding "Draft the pricing page fri" to Todo creates `TODO.md` at the main checkout's root with `- [ ] Draft the pricing page due:<Friday>`, the row shows under Upcoming as "Fri", and `git status` doesn't list the file.
- Checking it off adds `done:<today>` to that line only; every other line of the file is unchanged. A line added to the file by hand shows in the panel within two seconds.
- In a repo that commits its own `TODO.md`, the panel's empty list says it will use `TODO.local.md`.
- Clicking a todo opens it; changing its text, then clicking outside the field, rewrites that line in the file, and notes typed there land indented under it. The back arrow returns to the list.
- `Send to <agent>` delivers the todo to a running agent, `Start <Agent>` opens a tab with it, and `New worktree · <Agent>` creates a `todo-<slug>` branch and space and starts the agent there.
- `node --test tests/` passes.
- Selecting a line in a shell and pressing Ctrl-Alt-A opens Claude Code in a pane to the right with that line in its prompt, once, unsent. From a Claude pane, a selection opens a forked Claude pane that shows the original conversation, with the selection and the `hc read` pointer in its prompt.

## Installing it

Asked to add this repo (`https://github.com/andresmax/herdr-max`) to a Herdr install:

1. Read `~/.config/herdr-app/AGENTS.md` first. Herdr rewrites it on every start, and it's the truth for this Herdr version.
2. Tell the person what the mods run before installing anything:
   - Git on each space's machine.
   - `gh` (Branch PR and Better Sidebar's PR status).
   - `hc` (handing work to agents).
   - Todo: reads and writes `TODO.md` in each repo's main checkout, and adds one line to that repo's `.git/info/exclude`.
   - The footer's quota gauges, every 3 minutes while the window shows: they read the Claude Code login in `~/.claude/.credentials.json` and send its token to `api.anthropic.com/api/oauth/usage` (Anthropic's own endpoint, the one Claude Code uses), and run `python3` over the newest files in `~/.codex/sessions` for Codex's limits. Nothing leaves the machine except that one request.

   Branch PR can merge, comment and resolve threads when the person clicks to. Better Changes can stage and commit. Nothing writes on its own.
3. Clone the repo anywhere and run `./install.sh`. It needs `rsync`, `python3` and Go 1.23+. It:
   - copies `layouts/herdr-max.json`, `themes/herdr-max.json`, and the eight folders in `mods/` into the app home (`$HERDR_APP_HOME`, else `~/.config/herdr-app`), keeping any `settings` already in an installed `mod.json`;
   - if `$home/themes/omarchy.json` exists, sets the installed layout's `"theme"` to `"omarchy"` so it pulls colors live from Omarchy (otherwise keeps the bundled `"herdr-max"` default theme);
   - builds `helpers/branch-pr` to `mods/branch-pr/bin/herdr-pr`, for the machine it runs on;
   - adds the shortcuts from `keys/macos.json` or `keys/linux.json` to `keys.json`, leaving any key the person already uses alone and saying which ones it skipped;
   - runs `herdr-app check` on every mod.
4. Switch to it with `herdr-app do layout.switch '{"name":"herdr-max"}'`. The person's other layouts stay; `ctrl-shift-l` cycles back.
5. Check it against **Done when** below.

If the mods were already installed from munza/herdr-mods under the same names, `install.sh` replaces their code with these copies. That's intended: herdr-max pins them. Never overwrite an unrelated mod that happens to share a name.

To update, `git pull` and run `./install.sh` again.
