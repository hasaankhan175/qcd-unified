"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export interface LiveSource { table: string; filter?: string }

/**
 * Instant updates: when a watched table changes, re-fetch this page's data (debounced).
 * Filters are scoped per role (employee: own rows, head: own department) so a busy company
 * does not fan every change out to every browser.
 */
export function LiveRefresh({ sources, channel }: { sources: LiveSource[]; channel: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = JSON.stringify(sources);
  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 900);
    };
    let ch = supabase.channel(`live:${channel}`);
    for (const s of JSON.parse(key) as LiveSource[]) {
      ch = ch.on("postgres_changes", { event: "*", schema: "public", table: s.table, ...(s.filter ? { filter: s.filter } : {}) }, refresh);
    }
    ch.subscribe();
    return () => { if (timer.current) clearTimeout(timer.current); supabase.removeChannel(ch); };
  }, [key, channel, router]);
  return null;
}
