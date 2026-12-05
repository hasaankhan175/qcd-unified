import { redirect } from "next/navigation";
import { format } from "date-fns";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { COMPANY_TZ } from "@/lib/config";
import { isAdmin } from "@/lib/permissions";
import { cleanSearch, zonedDayStartISO, nextDayYMD } from "@/lib/utils";
import { ACTION_LABELS } from "@/lib/labels";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActivityFilters } from "@/components/analytics/ActivityFilters";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import { History } from "lucide-react";
import type { AuditLog } from "@/lib/database.types";

const SIZE = 50;
type SP = { user?: string; action?: string; q?: string; from?: string; to?: string; page?: string };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const me = await getCurrentProfile();
  if (!isAdmin(me.role)) redirect("/dashboard");
  const supabase = await createServerSupabase();
  const page = Math.max(1, Number(sp.page) || 1);

  let q = supabase.from("audit_logs").select("*, user:profiles!audit_logs_user_id_fkey(display_name)", { count: "estimated" });
  if (sp.user) q = q.eq("user_id", sp.user);
  if (sp.action) q = q.eq("action", sp.action);
  const term = cleanSearch(sp.q ?? "");
  if (term) q = q.ilike("metadata->>order_number", `%${term}%`);
  if (sp.from) q = q.gte("created_at", zonedDayStartISO(sp.from, COMPANY_TZ));
  if (sp.to) q = q.lt("created_at", zonedDayStartISO(nextDayYMD(sp.to), COMPANY_TZ));
  const [{ data, count }, people] = await Promise.all([
    q.order("created_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE - 1),
    supabase.from("profiles").select("id,display_name").order("display_name").limit(500),
  ]);
  const logs = (data as AuditLog[]) ?? [];
  const byDay = new Map<string, AuditLog[]>();
  logs.forEach((l) => { const d = new Date(l.created_at).toLocaleDateString("en-CA", { timeZone: COMPANY_TZ }); byDay.set(d, [...(byDay.get(d) ?? []), l]); });

  return (
    <div className="space-y-4">
      <LiveRefresh channel="activity" sources={[{ table: "work_orders" }]} />
      <div><h1 className="text-lg font-semibold">Activity &amp; audit log</h1><p className="text-xs text-text-secondary">Who did what, when — with device information where available.</p></div>
      <ActivityFilters people={(people.data as any[]) ?? []} actions={Object.entries(ACTION_LABELS)} />
      {!logs.length ? <EmptyState icon={History} title="No activity found." /> : [...byDay].map(([day, list]) => (
        <div key={day}>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">{day}</p>
          <div className="overflow-x-auto rounded-md border border-border-subtle bg-surface">
            <table className="w-full text-left text-xs"><tbody>
              {list.map((l) => (
                <tr key={l.id} className="border-b border-border-subtle align-top last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-text-muted" suppressHydrationWarning>{format(new Date(l.created_at), "h:mm:ss a")}</td>
                  <td className="px-3 py-2 font-medium">{l.user?.display_name ?? "System"}</td>
                  <td className="px-3 py-2">{ACTION_LABELS[l.action] ?? l.action}{l.metadata?.file_name ? ` — ${l.metadata.file_name}` : ""}
                    {l.previous_value && l.new_value && <span className="ml-1 text-text-muted">({JSON.stringify(l.previous_value)} → {JSON.stringify(l.new_value)})</span>}</td>
                  <td className="px-3 py-2 font-mono text-accent">{l.metadata?.order_number ?? ""}</td>
                  <td className="hidden max-w-56 truncate px-3 py-2 text-[10px] text-text-muted lg:table-cell" title={l.user_agent ?? ""}>{l.ip_address ?? ""}{l.user_agent ? ` · ${l.user_agent.slice(0, 40)}` : ""}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        </div>
      ))}
      <Pagination total={count ?? logs.length} page={page} pageSize={SIZE} />
    </div>
  );
}
