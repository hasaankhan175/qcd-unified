import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function AnalyticsCard({ label, value, icon: Icon, accent, danger, sublabel, href }: {
  label: string; value: string | number; icon?: LucideIcon; accent?: boolean; danger?: boolean; sublabel?: string; href?: string;
}) {
  const body = (
    <div className={cn("h-full rounded-md border border-border-subtle bg-surface p-4", href && "transition-colors hover:border-border-strong")}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-text-secondary">{label}</p>
        {Icon && <Icon className={cn("h-3.5 w-3.5", accent ? "text-accent" : danger ? "text-status-critical" : "text-text-muted")} />}
      </div>
      <p className={cn("mt-2 font-mono text-2xl font-semibold", accent ? "text-accent" : danger ? "text-status-critical" : "text-text-primary")}>{value}</p>
      {sublabel && <p className="mt-1 text-[11px] text-text-muted">{sublabel}</p>}
    </div>
  );
  return href ? <Link href={href} prefetch={false}>{body}</Link> : body;
}
