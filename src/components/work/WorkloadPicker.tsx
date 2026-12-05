"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { COMPANY_TZ } from "@/lib/config";
import { useOnline } from "@/components/layout/PresenceProvider";
import { Avatar } from "@/components/ui/Avatar";
import { ROLE_LABELS } from "@/lib/permissions";
import { LOAD_COLORS, LOAD_LABELS, cn, formatMinutes, workloadLevel } from "@/lib/utils";
import { inputCls } from "@/lib/ui";
import type { WorkloadRow } from "@/lib/database.types";

type SortKey = "least" | "most" | "today" | "avg" | "availability";

/**
 * Workload assistant: shows every candidate's load so work is shared fairly, and SUGGESTS (never auto-assigns)
 * the best person. The Head/Admin always makes the final choice.
 */
export function WorkloadPicker({ departmentId, onlyEmployees, value, onChange, excludeId }: {
  departmentId: string; onlyEmployees?: boolean; value: string; onChange: (id: string) => void; excludeId?: string | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const online = useOnline();
  const [rows, setRows] = useState<WorkloadRow[] | null>(null);
  const [sort, setSort] = useState<SortKey>("least");

  useEffect(() => {
    let live = true;
    setRows(null);
    supabase.rpc("get_department_workload", { p_department: departmentId, p_tz: COMPANY_TZ }).then(({ data }) => {
      if (!live) return;
      setRows(((data as any[]) ?? []).map((r) => ({ ...r, active: Number(r.active), pending_review: Number(r.pending_review), completed_today: Number(r.completed_today), avg_minutes: r.avg_minutes == null ? null : Number(r.avg_minutes) })));
    });
    return () => { live = false; };
  }, [supabase, departmentId]);

  const candidates = useMemo(
    () => (rows ?? []).filter((r) => r.id !== excludeId && (!onlyEmployees || r.role === "vector_artist" || r.role === "digitizer")), [rows, excludeId, onlyEmployees]);

  const suggested = useMemo(() => {
    if (!candidates.length) return null;
    return [...candidates].sort((a, b) =>
      a.active - b.active || Number(online.has(b.id)) - Number(online.has(a.id)) || (a.avg_minutes ?? 1e9) - (b.avg_minutes ?? 1e9))[0];
  }, [candidates, online]);

  const sorted = useMemo(() => {
    const c = [...candidates];
    switch (sort) {
      case "most": return c.sort((a, b) => b.active - a.active);
      case "today": return c.sort((a, b) => b.completed_today - a.completed_today);
      case "avg": return c.sort((a, b) => (a.avg_minutes ?? 1e9) - (b.avg_minutes ?? 1e9));
      case "availability": return c.sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)) || a.active - b.active);
      default: return c.sort((a, b) => a.active - b.active);
    }
  }, [candidates, sort, online]);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-text-muted">{candidates.length} available people</span>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort employees" className={cn(inputCls, "w-auto")}>
          <option value="least">Least active work</option>
          <option value="most">Most active work</option>
          <option value="today">Today&apos;s completed work</option>
          <option value="avg">Average completion time</option>
          <option value="availability">Current availability</option>
        </select>
      </div>
      <div className="scrollbar-thin max-h-56 space-y-1 overflow-y-auto rounded-sm border border-border-strong p-1.5">
        {rows === null && <p className="p-3 text-center text-xs text-text-muted">Loading workload…</p>}
        {rows && !sorted.length && <p className="p-3 text-center text-xs text-text-muted">No employees found in this department.</p>}
        {sorted.map((r) => {
          const level = workloadLevel(r.active);
          const isOnline = online.has(r.id);
          return (
            <button key={r.id} type="button" onClick={() => onChange(r.id)}
              className={cn("flex w-full items-center justify-between gap-3 rounded-sm border px-2.5 py-2 text-left", value === r.id ? "border-accent bg-accent-soft" : "border-transparent hover:bg-surface-2")}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="relative"><Avatar name={r.display_name} src={r.avatar_url} size={28} /><span className={cn("absolute bottom-0 right-0 h-2 w-2 rounded-full border border-surface", isOnline ? "bg-status-success" : "bg-text-muted")} /></span>
                <span className="min-w-0 text-xs">
                  <span className="flex items-center gap-1.5 font-medium">{r.display_name}
                    {r.id === suggested?.id && <span className="rounded-sm bg-accent px-1 py-0.5 text-[9px] font-bold text-accent-foreground">SUGGESTED</span>}
                  </span>
                  <span className="text-[10px] text-text-muted">{ROLE_LABELS[r.role]} · <span className={isOnline ? "text-status-success" : ""}>{isOnline ? "Online" : "Offline"}</span></span>
                </span>
              </span>
              <span className="shrink-0 text-right font-mono text-[10px] text-text-secondary">
                <span className={cn("block font-sans text-[11px] font-semibold", LOAD_COLORS[level])}>{LOAD_LABELS[level]}</span>
                Active {r.active} · Review {r.pending_review} · Today {r.completed_today} · Avg {formatMinutes(r.avg_minutes)}
              </span>
            </button>
          );
        })}
      </div>
      {suggested && (
        <p className="mt-1.5 text-[11px] text-text-muted">
          Recommended: <span className="text-text-secondary">{suggested.display_name}</span> — currently has the lowest active workload ({suggested.active}). You still make the final decision.
        </p>
      )}
    </div>
  );
}
