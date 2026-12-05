"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AUTO_REFRESH_SECONDS } from "@/lib/config";

/**
 * Re-fetches the current page's data every N seconds (default 20) WITHOUT a full page reload,
 * so open forms, modals, chat drafts and scroll positions are never lost.
 * It pauses while the tab is hidden and catches up as soon as the tab is visible again.
 */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    if (!AUTO_REFRESH_SECONDS || AUTO_REFRESH_SECONDS < 5) return;
    let last = Date.now();
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      last = Date.now();
      router.refresh();
    };
    const id = setInterval(tick, AUTO_REFRESH_SECONDS * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last > AUTO_REFRESH_SECONDS * 1000) tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [router]);
  return null;
}
