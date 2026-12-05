import { ArrowRight } from "lucide-react";
import { format } from "date-fns";
import type { WorkAssignment, WorkOrder } from "@/lib/database.types";

type Names = Record<string, { display_name: string; role?: string }>;

/** The complete chain: who received the work → who passed it on → who actually did it. */
export function AssignmentChain({ work, assignments, names }: { work: WorkOrder; assignments: WorkAssignment[]; names: Names }) {
  const n = (id: string) => names[id]?.display_name ?? "Someone";
  const sorted = [...assignments].sort((a, b) => a.assigned_at.localeCompare(b.assigned_at));
  if (!sorted.length) return null;
  const nodes: { id: string; tag?: string }[] = [{ id: sorted[0].assigned_by, tag: "Assigned by" }];
  for (const a of sorted) if (nodes[nodes.length - 1].id !== a.assigned_to) nodes.push({ id: a.assigned_to });
  if (work.self_handled && nodes.length > 1) nodes[nodes.length - 1].tag = "Taken personally by";
  else nodes[nodes.length - 1].tag = "Working";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        {nodes.map((x, i) => (
          <span key={`${x.id}-${i}`} className="flex items-center gap-1.5">
            {i > 0 && <ArrowRight className="h-3.5 w-3.5 text-accent" />}
            <span className="rounded-sm border border-border-strong bg-surface-2 px-2.5 py-1 text-xs">
              {x.tag && <span className="mr-1 text-[10px] uppercase text-text-muted">{x.tag}</span>}<span className="font-medium">{n(x.id)}</span>
            </span>
          </span>
        ))}
      </div>
      {work.self_handled && <p className="mt-2 text-[11px] text-status-warning">The Head personally handled this work.</p>}
      <div className="mt-3 space-y-1 text-[11px] text-text-muted">
        {sorted.map((a) => (
          <p key={a.id} suppressHydrationWarning>
            {format(new Date(a.assigned_at), "MMM d, h:mm a")} — {n(a.assigned_by)} → {n(a.assigned_to)}{a.reason ? ` · ${a.reason}` : ""}{a.ended_at ? " (ended)" : ""}
          </p>
        ))}
      </div>
    </div>
  );
}
