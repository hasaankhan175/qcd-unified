"use client";

import Link from "next/link";
import { format } from "date-fns";
import { ImageOff, Trash2 } from "lucide-react";
import type { WorkRow } from "@/lib/database.types";
import { StatusBadge } from "@/components/work/StatusBadge";
import { PriorityBadge } from "@/components/work/PriorityBadge";
import { deadlineLabel, elapsedLabel, formatDuration, isOverdue } from "@/lib/utils";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListChecks } from "lucide-react";

const dt = (iso: string | null) => (iso ? format(new Date(iso), "MMM d, h:mm a") : "—");

function Thumb({ w }: { w: WorkRow }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-surface-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {w.thumbnail_url ? <img src={w.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="h-4 w-4 text-text-muted" />}
    </div>
  );
}

/** variant "live": monitoring view. variant "history": the full All Work table. */
export function WorkTable({ rows, variant = "live", showAssignee = true, emptyTitle = "No active work right now." }: {
  rows: WorkRow[]; variant?: "live" | "history"; showAssignee?: boolean; emptyTitle?: string;
}) {
  if (!rows.length) return <EmptyState icon={ListChecks} title={emptyTitle} />;
  const live = variant === "live";
  return (
    <div className="overflow-x-auto rounded-md border border-border-subtle bg-surface">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border-subtle bg-surface-2 text-text-secondary">
          <tr>
            <th className="px-3 py-2.5 font-medium">Order ID</th>
            {live ? (
              <>
                {showAssignee && <th className="px-3 py-2.5 font-medium">Assigned To</th>}
                <th className="px-3 py-2.5 font-medium">Department</th>
                <th className="px-3 py-2.5 font-medium">Assigned At</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Time Elapsed</th>
                <th className="px-3 py-2.5 font-medium">Priority</th>
                <th className="px-3 py-2.5 font-medium">Deadline</th>
              </>
            ) : (
              <>
                <th className="px-3 py-2.5 font-medium">Department</th>
                {showAssignee && <th className="px-3 py-2.5 font-medium">Assigned To</th>}
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Priority</th>
                <th className="px-3 py-2.5 font-medium">Assigned At</th>
                <th className="px-3 py-2.5 font-medium">Started At</th>
                <th className="px-3 py-2.5 font-medium">Completed At</th>
                <th className="px-3 py-2.5 text-right font-medium">Revisions</th>
                <th className="px-3 py-2.5 font-medium">Total Time</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((w) => {
            const overdue = isOverdue(w);
            return (
              <tr key={w.id} className="border-b border-border-subtle last:border-0 hover:bg-surface-2">
                <td className="px-3 py-2">
                  <Link href={`/work/${w.id}`} className="flex items-center gap-2.5">
                    <Thumb w={w} />
                    <span className="min-w-0">
                      <span className="block font-mono text-sm font-semibold text-accent hover:underline">{w.order_number}</span>
                      <span className="block max-w-48 truncate text-[11px] text-text-muted">{w.design_name ?? w.work_type}{w.client_reference ? ` · ${w.client_reference}` : ""}</span>
                    </span>
                    {w.deleted_at && <span className="flex items-center gap-1 rounded-sm bg-status-critical/10 px-1.5 py-0.5 text-[10px] text-status-critical"><Trash2 className="h-3 w-3" /> Deleted</span>}
                  </Link>
                </td>
                {live ? (
                  <>
                    {showAssignee && <td className="px-3 py-2 text-text-primary">{w.assignee?.display_name ?? "—"}</td>}
                    <td className="px-3 py-2 text-text-secondary">{w.department?.name.replace(" Department", "") ?? "—"}</td>
                    <td className="px-3 py-2 text-text-secondary" suppressHydrationWarning>{dt(w.assigned_at)}</td>
                    <td className="px-3 py-2"><StatusBadge status={w.status} /></td>
                    <td className="px-3 py-2 font-mono text-text-secondary" suppressHydrationWarning>{elapsedLabel(w)}</td>
                    <td className="px-3 py-2"><PriorityBadge priority={w.priority} /></td>
                    <td className={`px-3 py-2 ${overdue ? "font-medium text-status-critical" : "text-text-muted"}`} suppressHydrationWarning>{deadlineLabel(w.deadline, w.status)}</td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-2 text-text-secondary">{w.department?.name.replace(" Department", "") ?? "—"}</td>
                    {showAssignee && <td className="px-3 py-2 text-text-primary">{w.assignee?.display_name ?? "—"}</td>}
                    <td className="px-3 py-2"><StatusBadge status={w.status} /></td>
                    <td className="px-3 py-2"><PriorityBadge priority={w.priority} /></td>
                    <td className="px-3 py-2 text-text-secondary" suppressHydrationWarning>{dt(w.assigned_at)}</td>
                    <td className="px-3 py-2 text-text-secondary" suppressHydrationWarning>{dt(w.started_at)}</td>
                    <td className="px-3 py-2 text-text-secondary" suppressHydrationWarning>{dt(w.completed_at)}</td>
                    <td className="px-3 py-2 text-right font-mono">{w.revision_count}</td>
                    <td className="px-3 py-2 font-mono text-text-secondary" suppressHydrationWarning>{w.status === "success" ? formatDuration(w.assigned_at, w.completed_at) : "—"}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
