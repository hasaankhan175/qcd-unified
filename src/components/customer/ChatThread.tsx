"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { cn, friendlyError } from "@/lib/utils";
import { inputCls } from "@/lib/ui";
import type { CustomerMessage } from "@/lib/database.types";

/** Messenger-style thread between ONE customer and the Sales / Admin team. Used by both sides. */
export function ChatThread({ viewer, customerId, messages, contextOrder }: {
  viewer: "customer" | "staff"; customerId: string; messages: CustomerMessage[]; contextOrder?: { id: string; order_no: string } | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  useEffect(() => {
    // viewing the thread marks the other side's messages as read
    supabase.rpc("mark_customer_thread_read", viewer === "staff" ? { p_customer: customerId } : {}).then(() => {});
  }, [supabase, viewer, customerId, messages.length]);

  async function send() {
    const body = text.trim(); if (!body || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("send_customer_message", { p_customer: viewer === "staff" ? customerId : null, p_body: body, p_order: contextOrder?.id ?? null });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    setText(""); router.refresh();
  }

  return (
    <div className="flex h-[70vh] min-h-[420px] flex-col overflow-hidden rounded-md border border-border-subtle bg-surface">
      <div className="scrollbar-thin flex-1 space-y-2 overflow-y-auto p-4">
        {!messages.length && <p className="py-10 text-center text-xs text-text-muted">{viewer === "customer" ? "Say hello — our sales team will reply here." : "No messages yet."}</p>}
        {messages.map((m) => {
          const mine = viewer === "customer" ? m.sender_kind === "customer" : m.sender_kind === "staff";
          const who = viewer === "customer" ? (mine ? "You" : "Quality Care Team") : (mine ? `${m.sender_name ?? "You"}` : m.sender_name ?? "Customer");
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-lg px-3.5 py-2 text-xs", mine ? "bg-accent text-accent-foreground" : "bg-surface-2 text-text-primary")}>
                <p className={cn("mb-0.5 text-[10px] font-medium", mine ? "text-accent-foreground/70" : "text-text-muted")}>{who}</p>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={cn("mt-1 text-right text-[10px]", mine ? "text-accent-foreground/60" : "text-text-muted")} suppressHydrationWarning>{format(new Date(m.created_at), "MMM d, h:mm a")}</p>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <div className="border-t border-border-subtle p-3">
        {contextOrder && <p className="mb-2 text-[11px] text-text-muted">About order <span className="font-mono text-text-secondary">{contextOrder.order_no}</span></p>}
        <div className="flex gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={4000} placeholder="Type a message…" className={cn(inputCls, "resize-none")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <Button variant="primary" loading={busy} onClick={send} aria-label="Send"><Send className="h-4 w-4" /></Button>
        </div>
      </div>
    </div>
  );
}
