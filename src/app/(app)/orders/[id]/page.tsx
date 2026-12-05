import { notFound, redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAdmin, isHead, isSales } from "@/lib/permissions";
import { OrderDetailClient } from "@/components/orders/OrderDetailClient";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import type { CustomerInvoice, CustomerOrder, CustomerOrderFile, WorkPreview, WorkStatus } from "@/lib/database.types";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await getCurrentProfile();
  if (!(isAdmin(me.role) || isHead(me.role) || isSales(me.role))) redirect("/dashboard");
  const supabase = await createServerSupabase();

  const { data } = await supabase.from("customer_orders").select("*, customer:customers(full_name, company, email, phone)").eq("id", id).maybeSingle();
  if (!data) notFound();                                   // RLS: a Head never sees the other department's orders
  const order = data as CustomerOrder;

  const [filesRes, workRes, previewRes, invRes, deptRes] = await Promise.all([
    supabase.from("customer_order_files").select("*").eq("order_id", id).order("created_at"),
    order.work_id ? supabase.from("work_orders").select("id, status, current_assignee, deleted_at").eq("id", order.work_id).maybeSingle() : Promise.resolve({ data: null }),
    order.work_id ? supabase.from("work_previews").select("*").eq("work_id", order.work_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("customer_invoices").select("*").eq("order_id", id).maybeSingle(),
    supabase.from("departments").select("id, code"),
  ]);
  const files = (filesRes.data as CustomerOrderFile[]) ?? [];
  const work = workRes.data as { id: string; status: WorkStatus; current_assignee: string | null; deleted_at: string | null } | null;
  const preview = previewRes.data as WorkPreview | null;

  const { data: assignee } = work?.current_assignee ? await supabase.rpc("get_display_profiles", { p_ids: [work.current_assignee] }) : { data: null };
  const [fileUrls, previewUrls] = await Promise.all([
    files.length ? supabase.storage.from("customer-uploads").createSignedUrls(files.map((f) => f.storage_path), 3600) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
    preview ? supabase.storage.from("customer-previews").createSignedUrls([preview.before_path, preview.after_path].filter(Boolean) as string[], 3600) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
  ]);
  const fileMap = new Map((fileUrls.data ?? []).map((s) => [s.path, s.signedUrl]));
  const prevMap = new Map((previewUrls.data ?? []).map((s) => [s.path, s.signedUrl]));
  const departmentId = (deptRes.data ?? []).find((d) => d.code === (order.service === "vector" ? "VECTOR" : "DIGITIZING"))?.id ?? "";

  return (
    <>
      <LiveRefresh channel={`order:${id}`} sources={[{ table: "customer_orders", filter: `id=eq.${id}` }, { table: "work_previews" }, { table: "customer_invoices", filter: `order_id=eq.${id}` }]} />
      <OrderDetailClient
        order={order} departmentId={departmentId} role={me.role}
        files={files.map((f) => ({ ...f, url: fileMap.get(f.storage_path) ?? null }))}
        work={work ? { id: work.id, status: work.status, assigneeName: (assignee as { display_name: string }[] | null)?.[0]?.display_name ?? null, deleted: !!work.deleted_at } : null}
        preview={preview ? { before: preview.before_path ? prevMap.get(preview.before_path) ?? null : null, after: prevMap.get(preview.after_path) ?? null } : null}
        invoice={(invRes.data as CustomerInvoice | null) ?? null}
      />
    </>
  );
}
