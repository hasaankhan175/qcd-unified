"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, List, ListChecks, X } from "lucide-react";
import type { Department, WorkRow } from "@/lib/database.types";
import { WorkTable } from "@/components/work/WorkTable";
import { WorkCard } from "@/components/work/WorkCard";
import { STATUS_LABELS } from "@/components/work/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { cn } from "@/lib/utils";
import { inputCls } from "@/lib/ui";

interface Person { id: string; display_name: string }
const QUEUES = [["", "All"], ["new", "New"], ["progress", "In Progress"], ["revision", "Revision"], ["submitted", "Submitted"], ["done", "Completed"]] as const;

export function WorkListClient({ rows, total, page, isEmployee, isAdmin, departments, people, managers, queueCounts }: {
  rows: WorkRow[]; total: number; page: number; isEmployee: boolean; isAdmin: boolean;
  departments: Department[]; people: Person[]; managers: Person[]; queueCounts?: Record<string, number>;
}) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  const [view, setView] = useState<"grid" | "flat">(isEmployee ? "grid" : "flat");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [workType, setWorkType] = useState(sp.get("workType") ?? "");
  const [moreOpen, setMoreOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { try { const v = localStorage.getItem("qcd-work-view"); if (v === "grid" || v === "flat") setView(v); } catch { /* ignore */ } }, []);
  const setViewSaved = (v: "grid" | "flat") => { setView(v); try { localStorage.setItem("qcd-work-view", v); } catch { /* ignore */ } };

  function setParams(patch: Record<string, string>, debounce = false) {
    const apply = () => {
      const next = new URLSearchParams(sp.toString());
      next.delete("assign"); next.delete("page");
      for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
      router.push(`${pathname}?${next.toString()}`);
    };
    if (timer.current) clearTimeout(timer.current);
    debounce ? (timer.current = setTimeout(apply, 350)) : apply();
  }
  const get = (k: string) => sp.get(k) ?? "";
  const activeFilters = ["status", "priority", "department", "assignee", "assignedBy", "workType", "from", "to", "deadline", "revisions", "deleted", "q"].filter((k) => get(k));
  const sel = (k: string, opts: [string, string][], label: string) => (
    <select value={get(k)} onChange={(e) => setParams({ [k]: e.target.value })} aria-label={label} className={cn(inputCls, "w-auto")}>
      <option value="">{label}</option>
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <div className="space-y-3">
      {isEmployee && (
        <div className="scrollbar-thin flex gap-1.5 overflow-x-auto">
          {QUEUES.map(([key, label]) => (
            <button key={key} onClick={() => setParams({ queue: key })}
              className={cn("whitespace-nowrap rounded-sm border px-3 py-1.5 text-xs", get("queue") === key ? "border-accent bg-accent-soft font-medium text-accent" : "border-border-strong text-text-secondary hover:bg-surface-2")}>
              {label}{key && queueCounts ? <span className="ml-1.5 font-mono">{queueCounts[key] ?? 0}</span> : null}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => { setQ(e.target.value); setParams({ q: e.target.value }, true); }} placeholder="Search Order ID, file name, client…" aria-label="Search work" className={cn(inputCls, "w-64")} />
        {!isEmployee && sel("status", Object.entries(STATUS_LABELS), "All statuses")}
        {sel("priority", [["critical", "Critical"], ["high", "High"], ["normal", "Normal"], ["low", "Low"]], "All priorities")}
        {sel("sort", [["newest", "Newest first"], ["oldest", "Oldest first"], ["priority", "Priority"], ["deadline", "Deadline"]], "Sort")}
        {!isEmployee && <button onClick={() => setMoreOpen((o) => !o)} className="rounded-sm border border-border-strong px-3 py-2 text-xs text-text-secondary hover:bg-surface-2">{moreOpen ? "Fewer filters" : "More filters"}</button>}
        {activeFilters.length > 0 && <button onClick={() => { setQ(""); setWorkType(""); router.push(pathname); }} className="flex items-center gap-1 text-xs text-accent"><X className="h-3 w-3" /> Clear filters</button>}
        <div className="ml-auto flex items-center gap-1 rounded-sm border border-border-strong p-0.5">
          <button onClick={() => setViewSaved("flat")} aria-label="Table view" className={cn("rounded-sm p-1.5", view === "flat" ? "bg-accent text-accent-foreground" : "text-text-secondary")}><List className="h-3.5 w-3.5" /></button>
          <button onClick={() => setViewSaved("grid")} aria-label="Grid view" className={cn("rounded-sm p-1.5", view === "grid" ? "bg-accent text-accent-foreground" : "text-text-secondary")}><LayoutGrid className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      {moreOpen && !isEmployee && (
        <div className="grid grid-cols-2 gap-2 rounded-md border border-border-subtle bg-surface p-3 sm:grid-cols-3 lg:grid-cols-4">
          {isAdmin && sel("department", departments.map((d) => [d.id, d.name]), "Any department")}
          {sel("assignee", people.map((p) => [p.id, p.display_name]), "Any employee")}
          {sel("assignedBy", managers.map((p) => [p.id, p.display_name]), "Assigned by anyone")}
          {sel("deadline", [["overdue", "Overdue"], ["soon", "Due within 24h"], ["none", "No deadline"]], "Any deadline")}
          {sel("revisions", [["has", "Has revisions"], ["none", "No revisions"]], "Any revision count")}
          <input value={workType} onChange={(e) => { setWorkType(e.target.value); setParams({ workType: e.target.value }, true); }} placeholder="Work type" aria-label="Work type" className={inputCls} />
          <label className="flex items-center gap-2 text-[11px] text-text-muted">From <input type="date" value={get("from")} onChange={(e) => setParams({ from: e.target.value })} className={inputCls} /></label>
          <label className="flex items-center gap-2 text-[11px] text-text-muted">To <input type="date" value={get("to")} onChange={(e) => setParams({ to: e.target.value })} className={inputCls} /></label>
          <label className="flex items-center gap-2 text-[11px] text-text-secondary"><input type="checkbox" checked={get("deleted") === "1"} onChange={(e) => setParams({ deleted: e.target.checked ? "1" : "" })} /> Show deleted work</label>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title={isEmployee ? "No work in this list." : "No work orders match your filters."} hint={activeFilters.length ? "Try clearing some filters." : undefined} />
      ) : view === "flat" ? (
        <WorkTable rows={rows} variant="history" showAssignee={!isEmployee} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {rows.map((w) => <WorkCard key={w.id} work={w} showAssignee={!isEmployee} showAction={isEmployee} />)}
        </div>
      )}
      <Pagination total={total} page={page} />
    </div>
  );
}
