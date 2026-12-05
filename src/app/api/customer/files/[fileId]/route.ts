import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getDeliverables, getMyCustomerId } from "@/lib/customer-files";

// Final files. Allowed ONLY for the owner of a COMPLETED (customer-approved) order, and only for the current delivery.
export async function GET(_req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const customerId = await getMyCustomerId();
  if (!customerId) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const admin = createServiceRoleClient();
  const { data: file } = await admin.from("work_files").select("*").eq("id", fileId).maybeSingle();
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: order } = await admin.from("customer_orders").select("id, customer_id, status").eq("work_id", file.work_id).maybeSingle();
  if (!order || order.customer_id !== customerId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (order.status !== "completed") return NextResponse.json({ error: "Approve your preview to unlock the files." }, { status: 403 });
  const deliverable = await getDeliverables(file.work_id);
  if (!deliverable.some((d) => d.id === file.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data, error } = await admin.storage.from("work-files").createSignedUrl(file.storage_path, 120, { download: file.file_name });
  if (error || !data) return NextResponse.json({ error: "Could not prepare the download." }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
