"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LayoutGrid, List, ImageOff } from "lucide-react";
import type { WorkRow } from "@/lib/database.types";
import { formatDuration, cn } from "@/lib/utils";
import { StatusBadge } from "@/components/work/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";

/** An employee's approved work, as a grid or a list (the choice is remembered). */
export function WorkHistory({ rows }: { rows: WorkRow[] }) {
  const [view, setView] = useState<"grid" | "list">("list");
  useEffect(() => { try { const v = localStorage.getItem("qcd-history-view"); if (v === "grid" || v === "list") setView(v); } catch { /* ignore */ } }, []);
  const pick = (v: "grid" | "list") => { setView(v); try { localStorage.setItem("qcd-history-view", v); } catch { /* ignore */ } };
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Work history</h2>
        <div className="flex gap-1 rounded-sm border border-border-strong p-0.5">
          <button onClick={() => pick("list")} aria-label="List" className={cn("rounded-sm p-1.5", view === "list" ? "bg-accent text-accent-foreground" : "text-text-secondary")}><List className="h-3.5 w-3.5" /></button>
          <button onClick={() => pick("grid")} aria-label="Grid" className={cn("rounded-sm p-1.5", view === "grid" ? "bg-accent text-accent-foreground" : "text-text-secondary")}><LayoutGrid className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      {!rows.length ? <EmptyState title="No completed work yet." /> : view === "grid" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {rows.map((w) => (
            <Link key={w.id} href={`/work/${w.id}`} prefetch={false} className="overflow-hidden rounded-md border border-border-subtle bg-surface hover:border-border-strong">
              <div className="flex h-24 items-center justify-center bg-surface-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {w.thumbnail_url ? <img src={w.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="h-5 w-5 text-text-muted" />}
              </div>
              <div className="space-y-0.5 p-2.5 text-xs">
                <p className="font-mono font-semibold text-accent">{w.order_number}</p>
                <p className="truncate text-text-secondary">{w.design_name ?? w.work_type}</p>
                <p className="text-[10px] text-text-muted">{w.completed_at ? new Date(w.completed_at).toLocaleDateString() : ""} · {formatDuration(w.started_at ?? w.assigned_at, w.completed_at)} · {w.revision_count} rev</p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border-subtle bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border-subtle bg-surface-2 text-text-secondary"><tr>
              {["", "Order ID", "File name", "Date", "Completion time", "Revisions", "Status"].map((h) => <th key={h} className="px-3 py-2.5 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id} className="border-b border-border-subtle last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2">
                    <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-sm bg-surface-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {w.thumbnail_url ? <img src={w.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="h-3.5 w-3.5 text-text-muted" />}
                    </div>
                  </td>
                  <td className="px-3 py-2"><Link href={`/work/${w.id}`} prefetch={false} className="font-mono font-semibold text-accent hover:underline">{w.order_number}</Link></td>
                  <td className="px-3 py-2 text-text-secondary">{w.design_name ?? w.work_type}</td>
                  <td className="px-3 py-2 text-text-secondary">{w.completed_at ? new Date(w.completed_at).toLocaleDateString() : "—"}</td>
                  <td className="px-3 py-2 font-mono text-text-secondary">{formatDuration(w.started_at ?? w.assigned_at, w.completed_at)}</td>
                  <td className="px-3 py-2 font-mono">{w.revision_count}</td>
                  <td className="px-3 py-2"><StatusBadge status={w.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
