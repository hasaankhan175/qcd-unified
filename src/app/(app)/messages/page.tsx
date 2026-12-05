"use client";

import { ChatView } from "@/components/chat/ChatView";

export default function MessagesPage() {
  return <div className="h-[calc(100vh-7.5rem)] min-h-[420px]"><ChatView variant="page" /></div>;
}
