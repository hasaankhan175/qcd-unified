"use client";

import type { WorkloadRow } from "@/lib/database.types";
import { useOnline } from "@/components/layout/PresenceProvider";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";

const COLUMNS = [
  { key: "available", label: "AVAILABLE", test: (n: number) => n <= 2, color: "text-status-success" },
  { key: "medium", label: "MEDIUM", test: (n: number) => n >= 3 && n <= 5, color: "text-status-warning" },
  { key: "high", label: "HIGH", test: (n: number) => n >= 6 && n <= 9, color: "text-status-high" },
  { key: "overloaded", label: "OVERLOADED", test: (n: number) => n >= 10, color: "text-status-critical" },
] as const;

/** Workload board: who can take the next job. */
export function WorkloadBoard({ rows, title = "Workload board" }: { rows: WorkloadRow[]; title?: string }) {
  const online = useOnline();
  const people = rows.filter((r) => r.role === "vector_artist" || r.role === "digitizer");
  return (
    <div className="rounded-md border border-border-subtle bg-surface">
      <div className="border-b border-border-subtle px-4 py-3"><h3 className="text-sm font-semibold">{title}</h3></div>
      {!people.length ? <p className="p-6 text-center text-xs text-text-muted">No employees found.</p> : (
        <div className="grid grid-cols-2 gap-px bg-border-subtle lg:grid-cols-4">
          {COLUMNS.map((col) => {
            const list = people.filter((r) => col.test(r.active));
            return (
              <div key={col.key} className="bg-surface p-3">
                <p className={cn("mb-2 text-[10px] font-bold tracking-wider", col.color)}>{col.label} <span className="font-mono text-text-muted">({list.length})</span></p>
                <div className="space-y-1.5">
                  {list.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", online.has(r.id) ? "bg-status-success" : "bg-text-muted")} />
                        <Avatar name={r.display_name} src={r.avatar_url} size={20} />
                        <span className="truncate">{r.display_name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-text-secondary">{r.active} active</span>
                    </div>
                  ))}
                  {!list.length && <p className="text-[11px] text-text-muted">—</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
