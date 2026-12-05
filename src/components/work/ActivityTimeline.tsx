import { format } from "date-fns";
import type { Revision, WorkAssignment, WorkOrder } from "@/lib/database.types";

type Names = Record<string, { display_name: string }>;

/** Chronological story of one work order, built from real timestamps. */
export function ActivityTimeline({ work, revisions, assignments, names }: { work: WorkOrder; revisions: Revision[]; assignments: WorkAssignment[]; names: Names }) {
  const n = (id: string | null) => (id && names[id]?.display_name) || "Someone";
  const ev: { t: string; label: string }[] = [];
  const sorted = [...assignments].sort((a, b) => a.assigned_at.localeCompare(b.assigned_at));
  sorted.forEach((a, i) => {
    ev.push({ t: a.assigned_at, label: `${n(a.assigned_by)} ${i === 0 ? "assigned this work to" : "reassigned it to"} ${n(a.assigned_to)}${a.reason ? ` (${a.reason})` : ""}` });
    if (a.accepted_at) ev.push({ t: a.accepted_at, label: `${n(a.assigned_to)} accepted the work` });
    if (a.started_at) ev.push({ t: a.started_at, label: `${n(a.assigned_to)} started working — source files unlocked` });
  });
  if (work.first_submitted_at) ev.push({ t: work.first_submitted_at, label: `${n(work.current_assignee)} submitted the work` });
  for (const r of revisions) {
    ev.push({ t: r.created_at, label: `${n(r.requested_by)} requested revision #${r.revision_number}: ${r.comment}` });
    if (r.started_at) ev.push({ t: r.started_at, label: `${n(r.assigned_to)} started revision #${r.revision_number}` });
    if (r.resolved_at) ev.push({ t: r.resolved_at, label: `${n(r.assigned_to)} resubmitted after revision #${r.revision_number}` });
  }
  if (work.completed_at) ev.push({ t: work.completed_at, label: `${n(work.approved_by)} approved — SUCCESS` });
  if (work.deleted_at) ev.push({ t: work.deleted_at, label: `${n(work.deleted_by)} deleted this work` });
  ev.sort((a, b) => a.t.localeCompare(b.t));
  return (
    <div>
      {ev.map((e, i) => (
        <div key={i} className="flex gap-3 pb-3 last:pb-0">
          <div className="flex flex-col items-center"><div className="mt-1 h-2 w-2 rounded-full bg-accent" />{i < ev.length - 1 && <div className="w-px flex-1 bg-border-strong" />}</div>
          <div className="flex-1">
            <p className="font-mono text-[10px] text-text-muted" suppressHydrationWarning>{format(new Date(e.t), "MMM d, h:mm a")}</p>
            <p className="text-xs text-text-primary">{e.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
