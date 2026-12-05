"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Department } from "@/lib/database.types";
import { EmployeeFormModal } from "@/components/employees/EmployeeFormModal";
import { inputCls } from "@/lib/ui";
import { cn } from "@/lib/utils";

export function EmployeesToolbar({ departments, canCreate, isAdmin }: { departments: Department[]; canCreate: boolean; isAdmin: boolean }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const push = (patch: Record<string, string>, debounce = false) => {
    const go = () => { const n = new URLSearchParams(sp.toString()); n.delete("page"); for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k); router.push(`${pathname}?${n.toString()}`); };
    if (timer.current) clearTimeout(timer.current);
    debounce ? (timer.current = setTimeout(go, 350)) : go();
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input value={q} onChange={(e) => { setQ(e.target.value); push({ q: e.target.value }, true); }} placeholder="Search employees…" aria-label="Search employees" className={cn(inputCls, "w-56")} />
      <select value={sp.get("role") ?? ""} onChange={(e) => push({ role: e.target.value })} aria-label="Role" className={cn(inputCls, "w-auto")}>
        <option value="">All roles</option><option value="head_vector">Head of Vector</option><option value="head_digitizing">Head of Digitizing</option>
        <option value="vector_artist">Vector Artist</option><option value="digitizer">Digitizer</option>{isAdmin && <option value="admin">Admin</option>}
      </select>
      {isAdmin && (
        <select value={sp.get("dept") ?? ""} onChange={(e) => push({ dept: e.target.value })} aria-label="Department" className={cn(inputCls, "w-auto")}>
          <option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      )}
      <select value={sp.get("status") ?? ""} onChange={(e) => push({ status: e.target.value })} aria-label="Status" className={cn(inputCls, "w-auto")}>
        <option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option>
      </select>
      {canCreate && <button onClick={() => setOpen(true)} className="ml-auto rounded-sm bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover">+ Add Employee</button>}
      {open && <EmployeeFormModal onClose={() => setOpen(false)} />}
    </div>
  );
}
