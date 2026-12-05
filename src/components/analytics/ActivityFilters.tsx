"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { inputCls } from "@/lib/ui";
import { cn } from "@/lib/utils";

export function ActivityFilters({ people, actions }: { people: { id: string; display_name: string }[]; actions: [string, string][] }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const push = (patch: Record<string, string>, debounce = false) => {
    const go = () => { const n = new URLSearchParams(sp.toString()); n.delete("page"); for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k); router.push(`${pathname}?${n.toString()}`); };
    if (timer.current) clearTimeout(timer.current);
    debounce ? (timer.current = setTimeout(go, 350)) : go();
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={sp.get("user") ?? ""} onChange={(e) => push({ user: e.target.value })} aria-label="User" className={cn(inputCls, "w-auto")}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select>
      <select value={sp.get("action") ?? ""} onChange={(e) => push({ action: e.target.value })} aria-label="Action" className={cn(inputCls, "w-auto")}><option value="">All actions</option>{actions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <input value={q} onChange={(e) => { setQ(e.target.value); push({ q: e.target.value }, true); }} placeholder="Order ID" aria-label="Order ID" className={cn(inputCls, "w-36")} />
      <input type="date" value={sp.get("from") ?? ""} onChange={(e) => push({ from: e.target.value })} aria-label="From" className={cn(inputCls, "w-auto")} />
      <input type="date" value={sp.get("to") ?? ""} onChange={(e) => push({ to: e.target.value })} aria-label="To" className={cn(inputCls, "w-auto")} />
    </div>
  );
}
