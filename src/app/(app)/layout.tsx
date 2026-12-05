import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (profile.must_change_password) redirect("/first-login");
  const supabase = await createServerSupabase();
  const { data } = await supabase.from("app_settings").select("value").eq("key", "company_name").maybeSingle();
  return <AppShell profile={profile} companyName={(data?.value as string) || "Quality Care"}>{children}</AppShell>;
}
