"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { PresenceProvider } from "@/components/layout/PresenceProvider";
import { AutoRefresh } from "@/components/layout/AutoRefresh";
import { ToastProvider } from "@/components/ui/Toast";
import { ChatProvider, useChat } from "@/components/chat/ChatProvider";
import { ChatPanel } from "@/components/chat/ChatPanel";
import type { Profile } from "@/lib/database.types";

function Frame({ profile, companyName, children }: { profile: Profile; companyName: string; children: React.ReactNode }) {
  const [mobile, setMobile] = useState(false);
  const { unreadTotal } = useChat();
  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      <Sidebar role={profile.role} companyName={companyName} chatUnread={unreadTotal} mobileOpen={mobile} onClose={() => setMobile(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header profile={profile} onMenu={() => setMobile(true)} />
        <main className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-4 md:p-5">{children}</main>
      </div>
      <ChatPanel />
      <AutoRefresh />
    </div>
  );
}

export function AppShell({ profile, companyName, children }: { profile: Profile; companyName: string; children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <PresenceProvider profileId={profile.id}>
          <ChatProvider me={profile}>
            <Frame profile={profile} companyName={companyName}>{children}</Frame>
          </ChatProvider>
        </PresenceProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
