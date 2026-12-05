"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastItem = { id: number; kind: "success" | "error"; text: string };
const Ctx = createContext<{ success: (t: string) => void; error: (t: string) => void }>({ success() {}, error() {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((kind: ToastItem["kind"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((p) => [...p.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((p) => p.filter((i) => i.id !== id)), kind === "error" ? 6000 : 3500);
  }, []);
  const api = useMemo(() => ({ success: (t: string) => push("success", t), error: (t: string) => push("error", t) }), [push]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-5 z-[80] flex w-80 max-w-[calc(100vw-2.5rem)] flex-col gap-2">
        {items.map((i) => (
          <div key={i.id} role="status" className={cn(
            "pointer-events-auto flex items-start gap-2 rounded-md border bg-surface px-3 py-2.5 text-xs shadow-xl",
            i.kind === "error" ? "border-status-critical/40" : "border-status-success/40")}>
            {i.kind === "error" ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-critical" /> : <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success" />}
            <span className="flex-1 text-text-primary">{i.text}</span>
            <button aria-label="Dismiss" onClick={() => setItems((p) => p.filter((x) => x.id !== i.id))}><X className="h-3 w-3 text-text-muted" /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);
