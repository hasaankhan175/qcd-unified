"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { inputCls } from "@/lib/ui";
import { cn } from "@/lib/utils";

export const PRESETS: [string, string][] = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["last_7", "Last 7 days"], ["last_30", "Last 30 days"],
  ["this_month", "This month"], ["last_month", "Last month"], ["custom", "Custom range"],
];

/** URL-driven date filter: every chart and number on the page follows the selected period. */
export function RangePicker({ defaultPreset, showGranularity }: { defaultPreset: string; showGranularity?: boolean }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  const preset = sp.get("range") ?? defaultPreset;
  const push = (patch: Record<string, string>) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k);
    router.push(`${pathname}?${n.toString()}`);
  };
  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <select value={preset} onChange={(e) => push({ range: e.target.value })} aria-label="Date range" className={cn(inputCls, "w-auto")}>
        {PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {preset === "custom" && (
        <>
          <input type="date" value={sp.get("from") ?? ""} onChange={(e) => push({ from: e.target.value })} aria-label="From" className={cn(inputCls, "w-auto")} />
          <span className="text-xs text-text-muted">→</span>
          <input type="date" value={sp.get("to") ?? ""} onChange={(e) => push({ to: e.target.value })} aria-label="To" className={cn(inputCls, "w-auto")} />
        </>
      )}
      {showGranularity && (
        <div className="flex rounded-sm border border-border-strong p-0.5 text-xs">
          {[["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"]].map(([v, l]) => (
            <button key={v} onClick={() => push({ gran: v })} className={cn("rounded-sm px-2.5 py-1", (sp.get("gran") ?? "day") === v ? "bg-accent text-accent-foreground" : "text-text-secondary")}>{l}</button>
          ))}
        </div>
      )}
    </div>
  );
}
