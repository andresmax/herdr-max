// The shipd side of the panel: this repo's open issues by status, one issue's details,
// and handing it to an agent. Mixed into the view like the Linear methods.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, agents, hc, run, shared, setShared, exec, appHome, readTextFile, layoutOptions } from "herdr";
import { folderName, slug } from "../linear/model.js";
import { resolveApp, shipdApi, shipdHandoff, statusLabel, STATUSES, SHIPD_WEB } from "./source.js";
import {
  Busy, IconButton, Markdown, Message, PanelHeader, SmallButton,
  MenuButton, StateDot, TEXT, codeFont, halfTone, withAlpha,
} from "../views/ui.js";

const PRIORITY = (t) => ({ urgent: t.ansi1, high: t.ansi3, medium: t.accent, low: t.dim });
const STATUS_COLOR = (t) => ({
  in_progress: t.ansi3, review: t.ansi5, blocked: t.ansi1, todo: t.ansi6, backlog: t.dim, done: t.ansi2,
});
const NEW_AGENT = "new:";
const WORKTREE_AGENT = "wt:";
const DEFAULT_WORKTREE_ROOT = "~/.herdr/worktrees";
// Agents whose first prompt must come through a flag rather than a trailing argument.
const PROMPT_FLAG = { agy: "--prompt-interactive" };
const SHORT = { in_progress: "Doing", review: "Review", blocked: "Blocked", todo: "Todo", backlog: "Backlog" };
const PRIORITY_LABEL = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };

function publishIssueCount(spaceId, count) {
  if (!spaceId) return;
  const all = shared("herdr-max.counts") ?? {};
  const cur = all[spaceId] ?? {};
  if (cur.issues === count) return;
  setShared("herdr-max.counts", { ...all, [spaceId]: { ...cur, issues: count } });
}

function age(at) {
  if (!at) return "";
  const s = Math.max(0, (Date.now() - Date.parse(at)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

export const shipdMethods = {
  // The status being shown: this app's saved pick, else the first status with issues in it.
  shipdStatus() {
    const counts = this.shipd?.app?.issue_counts ?? {};
    const saved = localStorage.getItem(`shipd-status:${this.shipd?.app?.slug}`);
    if (saved && STATUSES.some(([st]) => st === saved)) return saved;
    return STATUSES.find(([st]) => counts[st] > 0)?.[0] ?? "todo";
  },

  pickShipdStatus(status, cx) {
    localStorage.setItem(`shipd-status:${this.shipd?.app?.slug}`, status);
    cx.notify();
  },

  // Reads the app and its issues for `sp`. A newer read or a space change drops an older answer.
  refreshShipd(cx, sp, key) {
    const keep = this.shipd?.key === key ? this.shipd : null;
    const request = { key, loading: true, refreshed: Date.now(), app: keep?.app, repo: keep?.repo, issues: keep?.issues };
    this.shipd = request;
    if (!keep) {
      this.shipdIssue = null;
      this.shipdOpening = null;
    }
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (!sp?.folder) throw new Error("No active checkout.");
        const { app, repo } = await resolveApp(sp);
        let issues = [];
        if (app)
          issues = (await Promise.all(STATUSES.map(([st]) =>
            shipdApi(`/apps/${app.slug}/issues?status=${st}`).then((r) => r.issues ?? [])))).flat();
        Object.assign(request, { app, repo, issues, error: null });
        const counts = app?.issue_counts ?? {};
        const open = (counts.in_progress ?? 0) + (counts.review ?? 0) + (counts.blocked ?? 0) + (counts.todo ?? 0);
        publishIssueCount(sp?.id, app ? open : 0);
        if (this.shipdIssue && app) this.openShipdIssue(this.shipdIssue.identifier, cx, true);
      } catch (e) {
        request.error = e.message || String(e);
      } finally {
        request.loading = false;
        if (this.shipd === request) cx.notify();
      }
    });
  },

  openShipdIssue(identifier, cx, quiet = false) {
    const token = (this.shipdDetailToken = (this.shipdDetailToken ?? 0) + 1);
    if (!quiet) {
      this.shipdOpening = identifier;
      this.shipdIssue = null;
    }
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const issue = await shipdApi(`/issues/${encodeURIComponent(identifier)}`);
        if (token !== this.shipdDetailToken) return;
        this.shipdIssue = issue;
        this.shipdError = null;
      } catch (e) {
        if (token !== this.shipdDetailToken) return;
        this.shipdError = e.message || String(e);
      } finally {
        if (token === this.shipdDetailToken) this.shipdOpening = null;
        cx.notify();
      }
    });
  },

  closeShipdIssue(cx) {
    this.shipdDetailToken = (this.shipdDetailToken ?? 0) + 1;
    this.shipdIssue = null;
    this.shipdOpening = null;
    this.shipdError = null;
    cx.notify();
  },

  // ── Agents ────────────────────────────────────────────────────────────────

  shipdAgentChoices() {
    const sp = this.shipdSpace;
    const running = agents().filter((a) => a.space === sp?.id);
    // Whoever has claimed it in shipd, if they're running here, goes first.
    const claimant = this.shipdIssue?.active_session?.actor;
    running.sort((a, b) => (claimant && (b.tab_name ?? "").includes(claimant)) - (claimant && (a.tab_name ?? "").includes(claimant)));
    return running;
  },

  async shipdWorktreeRoot(sp) {
    const raw = await readTextFile(`${appHome()}/settings.json`);
    const cfg = raw === null ? {} : JSON.parse(raw);
    const dir = cfg?.worktrees?.directory ?? this.settings?.worktrees?.root ?? DEFAULT_WORKTREE_ROOT;
    const user = await this.homeOf(sp);
    let path = String(dir || DEFAULT_WORKTREE_ROOT).replace(/\\/g, "/");
    if (path === "~" || path.startsWith("~/"))
      path = user.replace(/\\/g, "/").replace(/\/$/, "") + path.slice(1);
    return path.replace(/\/+$/, "") || "/";
  },

  sendShipd(address, cx) {
    const issue = this.shipdIssue;
    const sp = this.shipdSpace;
    if (!issue || this.shipdSending) return;
    const message = shipdHandoff(issue);
    if (address.startsWith(WORKTREE_AGENT)) {
      const fresh = (this.newAgents ?? []).find((a) => `${WORKTREE_AGENT}${a.key}` === address);
      if (!fresh || !sp?.folder) return;
      this.shipdSending = true;
      this.shipdError = null;
      this.shipdNotice = `Creating worktree for ${issue.identifier}…`;
      cx.notify();
      cx.spawn(async (cx) => {
        const opts = { cwd: sp.folder, on: sp.machine };
        try {
          const baseSlug = slug(`${issue.identifier}-${issue.title}`).slice(0, 56) || slug(issue.identifier);
          let branch = baseSlug;
          for (let i = 2; i < 20; i++) {
            const exists = await exec("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], opts);
            if (exists.code === 1) break;
            branch = `${baseSlug}-${i}`;
          }
          const headRef = await exec("git", ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], opts);
          const start = headRef.code === 0 && headRef.stdout.trim() ? headRef.stdout.trim() : "HEAD";
          const root = await this.shipdWorktreeRoot(sp);
          const path = `${root}/${folderName(sp.folder)}/${slug(branch)}`;
          const added = await exec("git", ["worktree", "add", "-b", branch, "--", path, start], opts);
          if (added.code !== 0)
            throw new Error(added.stderr?.trim() || added.stdout?.trim() || "Could not create worktree.");
          await exec("git", ["config", `branch.${branch}.herdr-issue`, issue.identifier], opts);
          const flag = PROMPT_FLAG[String(fresh.run[0] ?? "").split("/").pop()];
          const argv = flag ? [...fresh.run, flag, message] : [...fresh.run, message];
          run("space.new", { folder: path, machine: sp.machine ?? "", tab: issue.identifier, argv });
          this.shipdNotice = `Created worktree ${branch} with ${fresh.name}.`;
        } catch (e) {
          this.shipdError = e.message || String(e);
          this.shipdNotice = null;
        } finally {
          this.shipdSending = false;
          cx.notify();
        }
      });
      return;
    }
    if (address.startsWith(NEW_AGENT)) {
      const fresh = (this.newAgents ?? []).find((a) => `${NEW_AGENT}${a.key}` === address);
      if (!fresh) return;
      // Herdr hands `task` over as a trailing argument; a CLI that refuses one gets its own flag.
      const flag = PROMPT_FLAG[String(fresh.run[0] ?? "").split("/").pop()];
      run("tab.new", flag
        ? { space: sp?.id, folder: sp?.folder, argv: [...fresh.run, flag, message] }
        : { space: sp?.id, folder: sp?.folder, argv: fresh.run, task: message });
      this.shipdNotice = `Started ${fresh.name} with ${issue.identifier}.`;
      cx.notify();
      return;
    }
    const agent = agents().find((a) => a.address === address);
    if (!agent) return;
    this.shipdSending = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", agent.address, message]);
        if (r.code !== 0) throw new Error(r.stderr || "Agent delivery failed");
        this.shipdNotice = `Sent ${issue.identifier} to ${agent.tab_name || agent.title || "the agent"}.`;
      } catch (e) {
        this.shipdError = e.message || String(e);
      } finally {
        this.shipdSending = false;
        cx.notify();
      }
    });
  },

  shipdAgentButton() {
    const running = this.shipdAgentChoices();
    const fresh = this.newAgents ?? [];
    if (!(running.length + fresh.length))
      return SmallButton({ id: "shipd-send", label: "Send to agent (no agent)", disabled: true, onClick: () => {} });
    return this.chooser({
      id: "shipd-send",
      accessibilityLabel: "Send to agent: choose an agent",
      width: 260,
      trigger: MenuButton({ id: "shipd-send-trigger", label: this.shipdSending ? "Working…" : "Send to agent" }),
      choices: [
        ...running.map((a) => ({ id: a.address, label: a.tab_name || a.title || a.address, detail: a.status })),
        ...fresh.map((a, i) => ({ id: `${NEW_AGENT}${a.key}`, label: `Start ${a.name}`, divided: i === 0 && running.length > 0 })),
        ...fresh.map((a, i) => ({
          id: `${WORKTREE_AGENT}${a.key}`,
          label: `New worktree · ${a.name}`,
          detail: "Fresh branch + space",
          divided: i === 0,
        })),
      ],
      onChoose: (address, cx) => this.sendShipd(address, cx),
    });
  },

  // ── Drawing ───────────────────────────────────────────────────────────────

  shipdHeader(title, { back = false } = {}) {
    const s = this.shipd ?? {};
    const app = s.app;
    return PanelHeader()
      .when(back, (el) => el.child(IconButton({ id: "shipd-back", icon: "chevron-left", label: "Back to issues", onClick: (cx) => this.closeShipdIssue(cx) }).ml(-10)))
      .child(div().flex_1().min_w(0).truncate().font_medium()
        // herdr-max: Mission control sets the title small, in caps, in the terminal font.
        .when(layoutOptions().look === "mission", (el) => el.font_family(codeFont()).text_size(10.5).text_color(theme().muted))
        .child(title))
      .when(Boolean(app), (el) => el.child(IconButton({
        id: "shipd-web",
        icon: "external",
        label: "Open in shipd",
        onClick: (cx) => cx.open_url(back && this.shipdIssue ? this.shipdIssue.url : `${SHIPD_WEB}/apps/${app.slug}`),
      })))
      .child(IconButton({
        id: "shipd-refresh",
        icon: "refresh",
        label: "Refresh issues",
        spinning: Boolean(s.loading),
        disabled: Boolean(s.loading),
        onClick: (cx) => this.refreshNow(cx),
      }));
  },

  shipdMessages(root) {
    if (this.shipdError) root.child(Message(this.shipdError, true).id("shipd-error"));
    if (this.shipdNotice) root.child(Message(this.shipdNotice).id("shipd-notice"));
  },

  renderShipd(root) {
    const s = this.shipd;
    if (this.shipdOpening) {
      root.child(this.shipdHeader(this.shipdOpening, { back: true }));
      return root.child(Busy(`Loading ${this.shipdOpening}…`));
    }
    if (this.shipdIssue) return this.renderShipdIssue(root, this.shipdIssue);
    // herdr-max: Mission control titles it "ISSUES / <app>".
    const mc = layoutOptions().look === "mission";
    root.child(this.shipdHeader(mc ? (s?.app ? `ISSUES / ${s.app.name.toUpperCase()}` : "ISSUES") : s?.app ? `shipd · ${s.app.name}` : "Issues"));
    this.shipdMessages(root);
    if (!s || (s.loading && !s.issues && !s.error)) return root.child(Busy("Loading shipd issues…"));
    if (s.error) return root.child(Message(s.error, true).id("shipd-list-error"));
    if (!s.app) {
      const t = theme();
      return root.child(v_flex().id("shipd-unknown").p(14).gap(10).text_size(TEXT.small).text_color(t.muted)
        .child(div().whitespace_normal().child(s.repo
          ? "shipd has no app for this repo's origin."
          : "This folder has no origin remote."))
        .child(div().whitespace_normal().child("A client repo on Linear opts in with:"))
        .child(div().p(8).rounded(6).bg(t.raised).font_family(codeFont()).text_size(TEXT.caption)
          .child("git config herdr.issues linear\ngit config herdr.linear-key op://…")));
    }
    return root.child(this.shipdList(s.issues ?? []));
  },

  // Count tiles: framed telemetry counters with subtle native borders and top status rails.
  shipdTiles(counts, current) {
    const t = theme();
    const tones = STATUS_COLOR(t);
    // herdr-max: Mission control drops the rails and the tile fill; caps labels in the terminal font.
    const mc = layoutOptions().look === "mission";
    return h_flex().id("shipd-tiles").flex_none().gap(5).px(8).py(6)
      .children(STATUSES.map(([status]) => {
        const n = counts[status] ?? 0;
        const on = status === current;
        const accent = tones[status] ?? t.accent;
        return v_flex()
          .id(`shipd-tile-${status}`)
          .flex_1()
          .min_w(0)
          .overflow_hidden()
          .items_center()
          .pb(6)
          .rounded(8)
          .bg(on ? t.selected : mc ? "#00000000" : withAlpha(t.canvas, "99"))
          .when(mc, (el) => el.pt(8))
          .cursor_pointer()
          .when(!on, (el) => el.hover((st) => st.bg(t.hover)))
          .on_click((_e, cx) => this.pickShipdStatus(status, cx))
          .when(!mc, (el) => el.child(div().w_full().h(2).mb(5).bg(accent).opacity(on || n ? 0.95 : 0.3)))
          .child(
            div()
              .font_family(codeFont())
              .text_size(mc ? 17 : 15)
              .when(!mc, (el) => el.font_semibold())
              .text_color(n || on ? t.foreground : t.dim)
              .child(String(n)),
          )
          .child(div().text_size(mc ? 9 : 10).truncate().text_color(n || on ? t.muted : t.dim)
            .when(mc, (el) => el.font_family(codeFont()))
            .child(mc ? SHORT[status].toUpperCase() : SHORT[status]));
      }));
  },

  shipdList(issues) {
    const t = theme();
    const counts = this.shipd?.app?.issue_counts ?? {};
    const status = this.shipdStatus();
    const prio = PRIORITY(t);
    const shown = issues.filter((issue) => issue.status === status);
    const list = v_flex().id(`shipd-list-${status}`).flex_1().min_h(0).overflow_y_scrollbar().px(8).py(4).gap(4);
    if (!shown.length) list.child(Message(`Nothing in ${statusLabel(status)}.`));
    list.children(shown.map((issue) => {
      const session = issue.active_session;
      const label = PRIORITY_LABEL[issue.priority];
      return h_flex()
        .id(`shipd-issue-${issue.identifier}`)
        .flex_none()
        .items_start()
        .gap(8)
        .px(10)
        .py(8)
        .rounded(8)
        .bg(withAlpha(t.canvas, "48"))
        .border_1()
        .border_color(t.border)
        .cursor_pointer()
        .hover((st) => st.bg(t.hover).border_color(withAlpha(t.accent, "44")))
        .on_click((_e, cx) => this.openShipdIssue(issue.identifier, cx))
        .child(div().mt(5).child(StateDot(prio[issue.priority] ?? halfTone(t.dim), 7)))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().whitespace_normal().child(issue.title))
          .child(h_flex().gap(8).items_center().text_size(TEXT.caption)
            .child(div().flex_none().font_family(codeFont()).text_color(t.dim).child(issue.identifier))
            .when(Boolean(label), (el) => el.child(div().flex_none().text_color(prio[issue.priority]).child(label)))
            .when(Boolean(session), (el) =>
              el.child(
                div()
                  .min_w(0)
                  .truncate()
                  .px(6)
                  .py(1)
                  .rounded(5)
                  .bg(withAlpha(t.working, "1e"))
                  .border_1()
                  .border_color(withAlpha(t.working, "48"))
                  .text_size(10)
                  .text_color(t.working)
                  .child(`● ${session.actor}`),
              ),
            )));
    }));
    return v_flex().flex_1().min_h(0).child(this.shipdTiles(counts, status)).child(list);
  },

  renderShipdIssue(root, issue) {
    const t = theme();
    root.child(this.shipdHeader(issue.identifier, { back: true }));
    this.shipdMessages(root);
    const session = issue.active_session;
    const about = v_flex().id("shipd-about").flex_none().px(14).py(10).gap(8).border_b(1).border_color(t.border)
      .child(div().text_size(TEXT.body).font_medium().whitespace_normal().child(issue.title))
      .child(h_flex().gap(8).items_center().text_size(TEXT.small).text_color(t.muted)
        .child(StateDot(STATUS_COLOR(t)[issue.status], 8))
        .child(div().child(statusLabel(issue.status)))
        .when(Boolean(issue.priority), (el) => el.child(div().text_color(PRIORITY(t)[issue.priority] ?? t.muted).child(issue.priority)))
        .when(Boolean(session), (el) => el.child(div().text_color(t.working).child(`● ${session.actor}${session.current_step ? ` · ${session.current_step}` : ""}`)))
        .child(div().flex_1())
        .child(this.shipdAgentButton()));
    root.child(about);

    const body = v_flex().id(`shipd-body-${issue.identifier}`).flex_1().min_h(0).overflow_y_scrollbar().px(14).py(10).gap(14);
    const criteria = issue.criteria ?? [];
    if (criteria.length) {
      const done = criteria.filter((c) => c.done).length;
      body.child(v_flex().gap(6)
        .child(div().text_size(TEXT.caption).text_color(t.muted).font_medium().child(`Done when · ${done}/${criteria.length}`))
        .children(criteria.map((c) => h_flex().id(`shipd-criterion-${c.id}`).gap(8).items_start().text_size(TEXT.small)
          .child(div().flex_none().w(14).text_color(c.done ? t.ansi2 : t.dim).child(c.done ? "✓" : "○"))
          .child(div().flex_1().min_w(0).whitespace_normal().text_color(c.done ? t.muted : t.foreground).child(c.body)))));
    }
    if (issue.description?.trim())
      body.child(v_flex().gap(6)
        .child(div().text_size(TEXT.caption).text_color(t.muted).font_medium().child("Description"))
        .child(Markdown(`shipd-description-${issue.identifier}`, issue.description)));
    const comments = issue.comments ?? [];
    if (comments.length)
      body.child(v_flex().gap(10)
        .child(div().text_size(TEXT.caption).text_color(t.muted).font_medium().child(`Comments · ${comments.length}`))
        .children(comments.map((c) => v_flex().id(`shipd-comment-${c.id}`).gap(4).pt(8).border_t(1).border_color(t.border)
          .child(h_flex().gap(6).text_size(TEXT.caption).text_color(t.dim)
            .child(div().font_medium().text_color(t.muted).child(`@${c.actor}`))
            .child(div().child(age(c.created_at))))
          .child(Markdown(`shipd-comment-body-${c.id}`, c.body ?? "")))));
    if (!criteria.length && !issue.description?.trim() && !comments.length)
      body.child(Message("No details yet."));
    return root.child(body);
  },
};
