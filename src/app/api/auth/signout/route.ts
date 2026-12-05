import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

// Signs the user out, then shows the login page with an explanation (used for disabled accounts).
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabase();
  await supabase.auth.signOut();
  const reason = request.nextUrl.searchParams.get("reason") ?? "";
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = reason ? `?error=${encodeURIComponent(reason)}` : "";
  return NextResponse.redirect(url);
}
