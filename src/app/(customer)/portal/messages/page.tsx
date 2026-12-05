import { getCurrentCustomer } from "@/lib/customer";
import { createServerSupabase } from "@/lib/supabase/server";
import { ChatThread } from "@/components/customer/ChatThread";
import type { CustomerMessage } from "@/lib/database.types";

export default async function CustomerMessagesPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  const customer = await getCurrentCustomer();
  const supabase = await createServerSupabase();
  const [{ data: msgs }, ctx] = await Promise.all([
    supabase.from("customer_messages").select("*").eq("customer_id", customer.id).order("created_at", { ascending: true }).limit(300),
    order && /^[0-9a-f-]{36}$/i.test(order)
      ? supabase.from("customer_orders").select("id, order_no").eq("id", order).eq("customer_id", customer.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  return (
    <div className="space-y-4">
      <div><h1 className="text-lg font-semibold">Messages</h1><p className="text-xs text-text-secondary">Chat with our sales team. Mention your Order ID if you need a change to an order.</p></div>
      <ChatThread viewer="customer" customerId={customer.id} messages={(msgs as CustomerMessage[]) ?? []} contextOrder={ctx.data as { id: string; order_no: string } | null} />
    </div>
  );
}
