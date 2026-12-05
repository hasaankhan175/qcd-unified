import { cache } from "react";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import type { Profile } from "@/lib/database.types";

/** The logged-in user's profile. Cached per request, so layout + page cost ONE lookup. */
export const getCurrentProfile = cache(async (): Promise<Profile> => {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("*").eq("auth_user_id", uid).maybeSingle();
  if (!profile) {
    // a customer who opened an employee page goes to their own portal; anyone else is signed out
    const { data: customer } = await supabase.from("customers").select("id").eq("auth_user_id", uid).maybeSingle();
    redirect(customer ? "/portal" : "/api/auth/signout?reason=no_profile");
  }
  if (profile.status !== "active") redirect("/api/auth/signout?reason=disabled");
  return profile as Profile;
});
