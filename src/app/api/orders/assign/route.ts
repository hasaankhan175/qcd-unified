import { NextResponse } from "next/server";
import { createServerSupabase, createServiceRoleClient } from "@/lib/supabase/server";
import { safeFileName } from "@/lib/utils";

// Admin / Head assigns a customer order. The database function (run AS the caller) checks permissions and creates the
// production work order. This route then copies the customer's uploaded files into the work order as SOURCE files
// (storage copy across buckets needs the service role).
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const orderId = String(b.orderId ?? ""), assigneeId = String(b.assigneeId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(orderId) || !/^[0-9a-f-]{36}$/i.test(assigneeId)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("id").eq("auth_user_id", uid).maybeSingle();
  if (!profile) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const { data: workId, error } = await supabase.rpc("assign_customer_order", { p_order: orderId, p_assignee: assigneeId });
  if (error || !workId) return NextResponse.json({ error: error?.message ?? "Could not assign the order." }, { status: 400 });

  // copy the customer's files -> work-files/{work}/source/...
  const admin = createServiceRoleClient();
  const { data: files } = await admin.from("customer_order_files").select("*").eq("order_id", orderId);
  let failed = 0;
  for (const [i, f] of (files ?? []).entries()) {
    const dest = `${workId}/source/${Date.now()}-${i}-${safeFileName(f.file_name)}`;
    const cp = await admin.storage.from("customer-uploads").copy(f.storage_path, dest, { destinationBucket: "work-files" });
    if (cp.error) { failed++; continue; }
    const ext = (f.file_name.split(".").pop() || "").toUpperCase();
    const ins = await admin.from("work_files").insert({
      work_id: workId, uploaded_by: profile.id, file_name: f.file_name, storage_path: dest, file_type: ext || "FILE",
      file_category: "source", is_required: false, file_size: f.file_size,
    });
    if (ins.error) failed++;
  }
  return NextResponse.json({ workId, copied: (files?.length ?? 0) - failed, failed });
}
