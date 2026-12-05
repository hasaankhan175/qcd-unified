"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/** Clears the "new" highlight a few seconds after the customer has looked at their updates. */
export function MarkNotificationsRead({ hasUnread }: { hasUnread: boolean }) {
  useEffect(() => {
    if (!hasUnread) return;
    const t = setTimeout(() => { createClient().rpc("mark_customer_notifications_read").then(() => {}); }, 4000);
    return () => clearTimeout(t);
  }, [hasUnread]);
  return null;
}
