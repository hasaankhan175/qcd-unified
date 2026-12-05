"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, MessageCircle, Package, PlusCircle, Receipt } from "lucide-react";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { ToastProvider } from "@/components/ui/Toast";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import { AutoRefresh } from "@/components/layout/AutoRefresh";
import { cn } from "@/lib/utils";

const NAV = [
  { label: "My Orders", href: "/portal", icon: Package, exact: true },
  { label: "New Order", href: "/portal/new", icon: PlusCircle },
  { label: "Invoices", href: "/portal/invoices", icon: Receipt },
  { label: "Messages", href: "/portal/messages", icon: MessageCircle },
];

export function CustomerShell({ customerId, name, unreadMessages, children }: {
  customerId: string; name: string; unreadMessages: number; children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <ThemeProvider>
      <ToastProvider>
        <div className="min-h-screen bg-canvas">
          <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
              <Link href="/portal" className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-sm bg-accent font-mono text-sm font-bold text-accent-foreground">QC</span>
                <span className="text-sm font-semibold text-text-primary">Quality Care Digitizing</span>
              </Link>
              <nav className="scrollbar-thin flex items-center gap-1 overflow-x-auto">
                {NAV.map((i) => {
                  const active = i.exact ? pathname === i.href : pathname.startsWith(i.href);
                  return (
                    <Link key={i.href} href={i.href} prefetch={false}
                      className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-sm px-3 py-1.5 text-xs transition-colors",
                        active ? "bg-accent-soft font-medium text-accent" : "text-text-secondary hover:bg-surface-2 hover:text-text-primary")}>
                      <i.icon className="h-3.5 w-3.5" /> {i.label}
                      {i.label === "Messages" && unreadMessages > 0 && (
                        <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">{unreadMessages}</span>
                      )}
                    </Link>
                  );
                })}
              </nav>
              <div className="flex items-center gap-3 text-xs text-text-secondary">
                <span className="hidden max-w-40 truncate sm:inline">{name}</span>
                <a href="/api/auth/signout" className="flex items-center gap-1 rounded-sm border border-border-strong px-2.5 py-1.5 hover:bg-surface-2"><LogOut className="h-3.5 w-3.5" /> Sign out</a>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
        </div>
        <LiveRefresh channel={`customer:${customerId}`} sources={[
          { table: "customer_orders", filter: `customer_id=eq.${customerId}` },
          { table: "customer_messages", filter: `customer_id=eq.${customerId}` },
          { table: "customer_invoices", filter: `customer_id=eq.${customerId}` },
          { table: "customer_notifications", filter: `customer_id=eq.${customerId}` },
        ]} />
        <AutoRefresh />
      </ToastProvider>
    </ThemeProvider>
  );
}
