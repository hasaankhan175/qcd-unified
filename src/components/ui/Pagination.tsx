"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PAGE_SIZE } from "@/lib/config";

export function Pagination({ total, page, pageSize = PAGE_SIZE, param = "page" }: { total: number; page: number; pageSize?: number; param?: string }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1 && page <= 1) return null;
  const go = (p: number) => {
    const next = new URLSearchParams(sp.toString());
    p <= 1 ? next.delete(param) : next.set(param, String(p));
    router.push(`${pathname}?${next.toString()}`);
  };
  return (
    <div className="no-print flex items-center justify-between pt-3 text-xs text-text-secondary">
      <span>Page {page} of {pages}</span>
      <div className="flex gap-1.5">
        <button disabled={page <= 1} onClick={() => go(page - 1)} className="flex items-center gap-1 rounded-sm border border-border-strong px-2.5 py-1.5 hover:bg-surface-2 disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /> Prev</button>
        <button disabled={page >= pages} onClick={() => go(page + 1)} className="flex items-center gap-1 rounded-sm border border-border-strong px-2.5 py-1.5 hover:bg-surface-2 disabled:opacity-40">Next <ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
}
