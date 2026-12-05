import { cache } from "react";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import type { Customer } from "@/lib/database.types";

/** The signed-in customer. Cached per request (layout + page share one lookup). Employees are sent to their own app. */
export const getCurrentCustomer = cache(async (): Promise<Customer> => {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect("/login");
  const { data: customer } = await supabase.from("customers").select("*").eq("auth_user_id", uid).maybeSingle();
  if (!customer) redirect("/dashboard");
  if (customer.status !== "active") redirect("/api/auth/signout?reason=disabled");
  return customer as Customer;
});
