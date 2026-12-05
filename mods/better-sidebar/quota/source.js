// Live quota & burn readers for Claude (OAuth usage API) and Codex (local session JSONL).
// Tokens are read strictly in memory and never logged or persisted.
import { exec, home, readTextFile } from "herdr";

const CACHE_KEY = "herdr-max.quota.v1";
const FIVE_H_MS = 5 * 3600_000;
const SEVEN_D_MS = 7 * 86400_000;

const CODEX_SCRIPT = `
import glob, json, os
files = sorted(glob.glob(os.path.expanduser("~/.codex/sessions/*/*/*/*.jsonl")), key=os.path.getmtime, reverse=True)[:6]
out = None
for path in files:
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - 262144))
            chunk = f.read().decode("utf-8", errors="ignore")
        for line in reversed(chunk.splitlines()):
            if "rate_limits" not in line:
                continue
            o = json.loads(line)
            rl = (o.get("payload") or {}).get("rate_limits") or o.get("rate_limits")
            if isinstance(rl, dict) and (rl.get("primary") or rl.get("secondary")):
                out = rl
                break
        if out:
            break
    except Exception:
        pass
print(json.dumps(out))
`;

function clamp(n, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, n));
}

function planLabel(sub, tier) {
  const t = String(tier ?? "").toLowerCase();
  const s = String(sub ?? "").toLowerCase();
  const mult = /(\d+x)/.exec(t)?.[1];
  if (s === "max") return mult ? `Max ${mult}` : "Max";
  if (s === "pro") return "Pro";
  if (s) return s[0].toUpperCase() + s.slice(1);
  return "";
}

function normWindow(pct, resetsAtMs, windowMs, now = Date.now()) {
  if (typeof pct !== "number" || Number.isNaN(pct)) return null;
  const expired = typeof resetsAtMs === "number" && resetsAtMs > 0 && resetsAtMs <= now;
  return {
    pct: expired ? 0 : clamp(Math.round(pct)),
    resetsAt: typeof resetsAtMs === "number" && resetsAtMs > 0 ? resetsAtMs : null,
    windowMs,
  };
}

export function pacePercent(win, now = Date.now()) {
  if (!win?.resetsAt || !win?.windowMs) return null;
  const remaining = win.resetsAt - now;
  if (remaining <= 0) return null;
  const elapsed = win.windowMs - remaining;
  return clamp(Math.round((elapsed / win.windowMs) * 100));
}

export function formatReset(resetsAt, now = Date.now()) {
  if (!resetsAt) return "";
  const sec = Math.floor((resetsAt - now) / 1000);
  if (sec <= 0) return "reset";
  const mins = Math.ceil(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 24) return remM ? `${hrs}h ${remM}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  return remH ? `${days}d ${remH}h` : `${days}d`;
}

export function headlinePercent(provider) {
  if (!provider) return null;
  const vals = [provider.fiveHour?.pct, provider.sevenDay?.pct].filter((v) => typeof v === "number");
  return vals.length ? Math.max(...vals) : null;
}

export function loadCachedQuota() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedQuota(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {}
}

async function readClaudeQuota() {
  try {
    const raw = await readTextFile(`${home()}/.claude/.credentials.json`);
    if (!raw) return null;
    const creds = JSON.parse(raw);
    const oauth = creds?.claudeAiOauth;
    if (!oauth?.accessToken) return null;
    const res = await fetch("https://api.anthropic.com/api/oauth/usage", {
      headers: {
        Authorization: `Bearer ${oauth.accessToken}`,
        "anthropic-beta": "oauth-2025-04-20",
        "User-Agent": "herdr-max/1.0",
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data) return null;
    const now = Date.now();
    const fiveHour = data.five_hour
      ? normWindow(data.five_hour.utilization, Date.parse(data.five_hour.resets_at), FIVE_H_MS, now)
      : null;
    const sevenDay = data.seven_day
      ? normWindow(data.seven_day.utilization, Date.parse(data.seven_day.resets_at), SEVEN_D_MS, now)
      : null;
    if (!fiveHour && !sevenDay) return null;
    return {
      key: "claude",
      short: "C",
      name: "Claude",
      plan: planLabel(oauth.subscriptionType, oauth.rateLimitTier),
      fiveHour,
      sevenDay,
    };
  } catch {
    return null;
  }
}

async function readCodexQuota() {
  try {
    const res = await exec("python3", ["-c", CODEX_SCRIPT]);
    if (res.code !== 0 || !res.stdout?.trim()) return null;
    const rl = JSON.parse(res.stdout.trim());
    if (!rl) return null;
    const now = Date.now();
    const primary = rl.primary
      ? normWindow(
          rl.primary.used_percent,
          rl.primary.resets_at ? rl.primary.resets_at * 1000 : null,
          (rl.primary.window_minutes ?? 300) * 60_000,
          now,
        )
      : null;
    const secondary = rl.secondary
      ? normWindow(
          rl.secondary.used_percent,
          rl.secondary.resets_at ? rl.secondary.resets_at * 1000 : null,
          (rl.secondary.window_minutes ?? 10080) * 60_000,
          now,
        )
      : null;
    if (!primary && !secondary) return null;
    return {
      key: "codex",
      short: "X",
      name: "Codex",
      plan: planLabel(rl.plan_type, ""),
      fiveHour: primary,
      sevenDay: secondary,
    };
  } catch {
    return null;
  }
}

export async function readAllQuotas() {
  const [claude, codex] = await Promise.all([readClaudeQuota(), readCodexQuota()]);
  return {
    updatedAt: Date.now(),
    claude,
    codex,
  };
}
