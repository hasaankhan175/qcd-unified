"use client";

import { usePathname } from "next/navigation";
import { MessageSquare, X } from "lucide-react";
import { useChat } from "@/components/chat/ChatProvider";
import { ChatView } from "@/components/chat/ChatView";

/** Floating bottom-right chat. Full screen on phones. Hidden on /messages (the full page is there). */
export function ChatPanel() {
  const { panelOpen, setPanelOpen, unreadTotal } = useChat();
  const pathname = usePathname();
  if (pathname === "/messages") return null;
  return (
    <div data-chat className="fixed z-50 md:bottom-5 md:right-5">
      {panelOpen ? (
        <div className="fixed inset-0 flex flex-col overflow-hidden bg-surface md:static md:h-[580px] md:w-[400px] md:rounded-md md:border md:border-border-strong md:shadow-2xl">
          <button onClick={() => setPanelOpen(false)} aria-label="Close chat" className="absolute right-2 top-2.5 z-10 rounded-sm p-1 text-text-muted hover:text-text-primary"><X className="h-4 w-4" /></button>
          <ChatView variant="panel" />
        </div>
      ) : (
        <button onClick={() => setPanelOpen(true)} aria-label="Open chat"
          className="fixed bottom-5 right-5 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg hover:bg-accent-hover">
          <MessageSquare className="h-5 w-5" />
          {unreadTotal > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-status-critical px-1 text-[10px] font-bold text-white">{unreadTotal > 99 ? "99+" : unreadTotal}</span>}
        </button>
      )}
    </div>
  );
}
