"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "@/lib/permissions";
import type { UserRole } from "@/lib/database.types";
import { LayoutGrid, ListChecks, PlusSquare, Users, BarChart3, FileBarChart, History, MessageSquare, MessagesSquare, ShoppingBag, Bell, Settings, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = { LayoutGrid, ListChecks, PlusSquare, Users, BarChart3, FileBarChart, History, MessageSquare, MessagesSquare, ShoppingBag, Bell, Settings };

export function Sidebar({ role, companyName, chatUnread, mobileOpen, onClose }: {
  role: UserRole; companyName: string; chatUnread: number; mobileOpen: boolean; onClose: () => void;
}) {
  const pathname = usePathname();
  const items = NAV_ITEMS.filter((i) => i.roles.includes(role));
  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={onClose} />}
      <aside className={cn(
        "fixed z-50 flex h-full w-60 flex-col border-r border-border-subtle bg-surface transition-transform md:static md:translate-x-0",
        mobileOpen ? "translate-x-0" : "-translate-x-full")}>
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-accent font-mono text-sm font-bold text-accent-foreground">QC</div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold text-text-primary">{companyName}</p>
              <p className="text-[11px] text-text-muted">Workflow</p>
            </div>
          </div>
          <button className="text-text-muted md:hidden" onClick={onClose} aria-label="Close menu"><X className="h-4 w-4" /></button>
        </div>
        <nav className="scrollbar-thin flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {items.map((item) => {
            const Icon = ICONS[item.icon];
            const base = item.href.split("?")[0];
            const active = !item.href.includes("?") && (pathname === base || pathname.startsWith(base + "/"));
            return (
              <Link key={item.label} href={item.href} onClick={onClose} prefetch={false}
                className={cn("flex items-center gap-2.5 rounded-sm px-3 py-2 text-sm transition-colors",
                  active ? "-ml-px border-l-2 border-accent bg-accent-soft font-medium text-accent" : "text-text-secondary hover:bg-surface-2 hover:text-text-primary")}>
                <Icon className="h-4 w-4" />
                <span className="flex-1">{item.label}</span>
                {item.label === "Messages" && chatUnread > 0 && (
                  <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">{chatUnread > 99 ? "99+" : chatUnread}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
