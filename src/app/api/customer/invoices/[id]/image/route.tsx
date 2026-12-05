import { ImageResponse } from "next/og";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatMoney, SERVICE_LABELS, SPEED_LABELS } from "@/lib/customer-labels";
import type { OrderService, OrderSpeed } from "@/lib/database.types";

// The invoice as a PNG picture, generated from the database record (never from anything the browser sends).
// RLS decides who may read the invoice: the customer who owns it (once issued) and Sales/Admin.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const supabase = await createServerSupabase();
  const { data: inv } = await supabase.from("customer_invoices")
    .select("*, order:customer_orders(order_no, order_name, service, speed), customer:customers(full_name, company, email)")
    .eq("id", id).maybeSingle();
  if (!inv || !inv.issued_at) return new Response("Not found", { status: 404 });

  const order = inv.order as { order_no: string; order_name: string; service: OrderService; speed: OrderSpeed } | null;
  const customer = inv.customer as { full_name: string; company: string | null; email: string } | null;
  const issued = new Date(inv.issued_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  const download = new URL(req.url).searchParams.get("download") === "1";

  const ink = "#14161a", muted = "#6b7280", line = "#e5e7eb", gold = "#c98a00";
  const row = (label: string, value: string, bold = false) => (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "26px 0", borderBottom: `2px solid ${line}`, fontSize: 34 }}>
      <span style={{ color: muted }}>{label}</span>
      <span style={{ color: ink, fontWeight: bold ? 700 : 500, maxWidth: 640, textAlign: "right" }}>{value}</span>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", padding: "90px 100px", fontFamily: "sans-serif", color: ink }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", width: 84, height: 84, background: gold, color: "#14110a", fontSize: 42, fontWeight: 800, alignItems: "center", justifyContent: "center", borderRadius: 10 }}>QC</div>
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 24 }}>
              <span style={{ fontSize: 38, fontWeight: 700 }}>Quality Care Digitizing</span>
              <span style={{ fontSize: 24, color: muted }}>Vector art &amp; embroidery digitizing</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <span style={{ fontSize: 64, fontWeight: 800, letterSpacing: 4 }}>INVOICE</span>
            <span style={{ fontSize: 30, color: muted }}>{inv.invoice_no}</span>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 90 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 22, color: muted, letterSpacing: 3 }}>BILLED TO</span>
            <span style={{ fontSize: 36, fontWeight: 700, marginTop: 10 }}>{customer?.full_name ?? ""}</span>
            {customer?.company ? <span style={{ fontSize: 28, color: muted, marginTop: 4 }}>{customer.company}</span> : null}
            <span style={{ fontSize: 28, color: muted, marginTop: 4 }}>{customer?.email ?? ""}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <span style={{ fontSize: 22, color: muted, letterSpacing: 3 }}>ISSUED</span>
            <span style={{ fontSize: 36, fontWeight: 700, marginTop: 10 }}>{issued}</span>
            <span style={{ display: "flex", marginTop: 14, padding: "8px 22px", background: "#dcfce7", color: "#166534", fontSize: 26, fontWeight: 700, borderRadius: 8 }}>ORDER COMPLETED</span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 90, borderTop: `3px solid ${ink}` }}>
          {row("Order ID", order?.order_no ?? "—", true)}
          {row("Order name", order?.order_name ?? "—")}
          {row("Service", order ? SERVICE_LABELS[order.service] : "—")}
          {row("Order type", order ? SPEED_LABELS[order.speed] : "—")}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 60, padding: "40px 44px", background: "#fdf6e3", borderRadius: 14 }}>
          <span style={{ fontSize: 38, fontWeight: 700 }}>Total</span>
          <span style={{ fontSize: 68, fontWeight: 800 }}>{formatMoney(inv.amount, inv.currency)}</span>
        </div>

        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: muted, borderTop: `2px solid ${line}`, paddingTop: 30 }}>
          <span>Thank you for your business.</span>
          <span>{inv.invoice_no} · {order?.order_no ?? ""}</span>
        </div>
      </div>
    ),
    {
      width: 1240, height: 1754,
      headers: {
        "Cache-Control": "private, max-age=300",
        ...(download ? { "Content-Disposition": `attachment; filename="${inv.invoice_no}.png"` } : {}),
      },
    },
  );
}
