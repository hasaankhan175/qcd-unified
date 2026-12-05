import { getCurrentCustomer } from "@/lib/customer";
import { createServerSupabase } from "@/lib/supabase/server";
import { CustomerShell } from "@/components/customer/CustomerShell";

export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  const customer = await getCurrentCustomer();
  const supabase = await createServerSupabase();
  const { count } = await supabase.from("customer_messages").select("id", { count: "exact", head: true })
    .eq("customer_id", customer.id).eq("sender_kind", "staff").is("read_by_customer_at", null);
  return <CustomerShell customerId={customer.id} name={customer.full_name} unreadMessages={count ?? 0}>{children}</CustomerShell>;
}
