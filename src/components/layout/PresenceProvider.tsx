"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const Ctx = createContext<Set<string>>(new Set());

/** Tracks who is online right now (Supabase Realtime presence) — used for the "Offline" indicator. */
export function PresenceProvider({ profileId, children }: { profileId: string; children: React.ReactNode }) {
  const [online, setOnline] = useState<Set<string>>(new Set());
  useEffect(() => {
    const supabase = createClient();
    const ch = supabase.channel("presence:company", { config: { presence: { key: profileId } } });
    ch.on("presence", { event: "sync" }, () => {
      const next = new Set(Object.keys(ch.presenceState()));
      setOnline((prev) => (prev.size === next.size && [...next].every((x) => prev.has(x)) ? prev : next));
    }).subscribe(async (status) => {
      if (status === "SUBSCRIBED") await ch.track({ at: Date.now() });
    });
    return () => { supabase.removeChannel(ch); };
  }, [profileId]);
  return <Ctx.Provider value={online}>{children}</Ctx.Provider>;
}
export const useOnline = () => useContext(Ctx);
