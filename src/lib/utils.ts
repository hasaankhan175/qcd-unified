import type { WorkOrder, Revision, WorkStatus } from "@/lib/database.types";

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function initials(name: string) {
  return name.split(" ").filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
}

/** 135 -> "2h 15m" ; 0.4 -> "<1m" */
export function formatMinutes(min: number | null | undefined): string {
  if (min == null || Number.isNaN(min)) return "—";
  const total = Math.round(min);
  if (total < 1) return "<1m";
  const d = Math.floor(total / 1440), h = Math.floor((total % 1440) / 60), m = total % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
export const minutesBetween = (a: string | null, b: string | null = null) =>
  a ? Math.max(0, ((b ? new Date(b) : new Date()).getTime() - new Date(a).getTime()) / 60000) : null;
export const formatDuration = (a: string | null, b: string | null = null) => formatMinutes(minutesBetween(a, b));

/** "Waiting for 5h 12m" / "Worked for 2h 37m" / "In review for 20m" */
export function elapsedLabel(w: Pick<WorkOrder, "status" | "assigned_at" | "started_at" | "submitted_at" | "revision_requested_at" | "completed_at">): string {
  switch (w.status) {
    case "assigned": case "accepted": return `Waiting for ${formatDuration(w.assigned_at)}`;
    case "in_progress": return `Worked for ${formatDuration(w.started_at)}`;
    case "submitted": case "resubmitted": case "under_review": return `In review for ${formatDuration(w.submitted_at)}`;
    case "revision_requested": return `Revision waiting ${formatDuration(w.revision_requested_at)}`;
    case "success": return `Took ${formatDuration(w.started_at ?? w.assigned_at, w.completed_at)}`;
    default: return formatDuration(w.assigned_at);
  }
}

const FINISHED: WorkStatus[] = ["success", "cancelled", "archived"];
export const isFinished = (s: WorkStatus) => FINISHED.includes(s);
export function isOverdue(w: Pick<WorkOrder, "deadline" | "status">) {
  return !!w.deadline && !isFinished(w.status) && new Date(w.deadline).getTime() < Date.now();
}
export function deadlineLabel(deadline: string | null, status?: WorkStatus): string {
  if (!deadline) return "No deadline";
  if (status && isFinished(status)) return new Date(deadline).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  const diff = new Date(deadline).getTime() - Date.now();
  const mins = Math.abs(diff) / 60000;
  if (diff < 0) return `Overdue by ${formatMinutes(mins)}`;
  if (mins < 24 * 60) return `Due in ${formatMinutes(mins)}`;
  if (mins < 48 * 60) return "Due tomorrow";
  return `Due in ${Math.round(mins / 1440)} days`;
}

export type LoadLevel = "available" | "low" | "medium" | "high" | "overloaded";
export const workloadLevel = (active: number): LoadLevel =>
  active === 0 ? "available" : active <= 2 ? "low" : active <= 5 ? "medium" : active <= 9 ? "high" : "overloaded";
export const LOAD_LABELS: Record<LoadLevel, string> = {
  available: "Available", low: "Low Load", medium: "Medium Load", high: "High Load", overloaded: "Overloaded",
};
export const LOAD_COLORS: Record<LoadLevel, string> = {
  available: "text-status-success", low: "text-status-success", medium: "text-status-warning",
  high: "text-status-high", overloaded: "text-status-critical",
};

/** Time breakdown for one work order, from real workflow timestamps. */
export function computeTimes(w: WorkOrder, revisions: Revision[]) {
  const end = w.completed_at ?? null;
  const waiting = minutesBetween(w.assigned_at, w.started_at);
  const firstSubmit = w.first_submitted_at ?? w.submitted_at;
  const active = w.started_at ? minutesBetween(w.started_at, firstSubmit ?? end) : null;
  const sorted = [...revisions].sort((a, b) => a.revision_number - b.revision_number);
  let revisionTime = 0, reviewTime = 0, cursor = firstSubmit;
  for (const r of sorted) {
    if (cursor) reviewTime += minutesBetween(cursor, r.created_at) ?? 0;
    revisionTime += minutesBetween(r.created_at, r.resolved_at) ?? 0;
    cursor = r.resolved_at;
  }
  if (cursor && end) reviewTime += minutesBetween(cursor, end) ?? 0;
  else if (cursor && !end && ["submitted", "under_review", "resubmitted"].includes(w.status)) reviewTime += minutesBetween(cursor) ?? 0;
  const total = minutesBetween(w.assigned_at, end);
  return { waiting, active, review: firstSubmit ? reviewTime : null, revision: sorted.length ? revisionTime : null, total };
}

// ---------- safe input handling ----------
/** Storage keys cannot contain spaces/unicode; the original name is kept in the database. */
export const safeFileName = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120) || "file";
/** Strip characters that would break PostgREST filter syntax. */
export const cleanSearch = (q: string) => q.replace(/[%,()*\\"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
/** Only show messages we wrote on purpose; hide raw database errors. */
export function friendlyError(err: any, fallback = "Something went wrong. Please try again."): string {
  const msg: string = err?.message ?? "";
  if (err?.code === "P0001" && msg) return msg;          // our own RAISE EXCEPTION messages
  if (/row-level security|permission denied/i.test(msg)) return "You do not have permission to do that.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Network problem. Check your connection and try again.";
  return fallback;
}

// ---------- CSV (Excel-compatible: UTF-8 BOM + CRLF) ----------
export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
}
export function downloadCSV(name: string, rows: Record<string, unknown>[]) {
  const blob = new Blob(["\uFEFF" + toCSV(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name.endsWith(".csv") ? name : `${name}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

/** Start of a calendar day (YYYY-MM-DD) in a timezone, as an ISO instant. */
export function zonedDayStartISO(ymd: string, tz: string): string {
  const base = new Date(`${ymd}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(base);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUTC = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return new Date(base.getTime() - (asUTC - base.getTime())).toISOString();
}
export const nextDayYMD = (ymd: string) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
