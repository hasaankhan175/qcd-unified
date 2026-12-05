// SERVER ONLY. Uses the service-role key, so never import this from a client component.
// Customers have no storage or work_files access of their own; every file they get passes through here,
// AFTER the caller has proven (through RLS) that the order belongs to them.
import { createServerSupabase, createServiceRoleClient } from "@/lib/supabase/server";
import type { WorkFile } from "@/lib/database.types";

/** The signed-in customer's id, read with their own session (RLS), or null. */
export async function getMyCustomerId(): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return null;
  const { data: c } = await supabase.from("customers").select("id").eq("auth_user_id", uid).eq("status", "active").maybeSingle();
  return c?.id ?? null;
}

/** Watermarked before/after JPEGs chosen by the artist, as short-lived links. */
export async function getPreviewUrls(workId: string): Promise<{ before: string | null; after: string | null } | null> {
  const admin = createServiceRoleClient();
  const { data: p } = await admin.from("work_previews").select("before_path, after_path").eq("work_id", workId).maybeSingle();
  if (!p) return null;
  const paths = [p.before_path, p.after_path].filter(Boolean) as string[];
  const { data } = await admin.storage.from("customer-previews").createSignedUrls(paths, 3600);
  const map = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return { before: p.before_path ? map.get(p.before_path) ?? null : null, after: map.get(p.after_path) ?? null };
}

/**
 * The files the customer receives: the CURRENT delivery only.
 * After a customer-requested revision, only files from the latest revision onward count (older versions are dropped).
 * Within that set the newest upload of each file name wins.
 */
export async function getDeliverables(workId: string): Promise<WorkFile[]> {
  const admin = createServiceRoleClient();
  const [{ data: files }, { data: revs }] = await Promise.all([
    admin.from("work_files").select("*").eq("work_id", workId).in("file_category", ["submitted", "revision", "final"]).order("created_at", { ascending: false }),
    admin.from("revisions").select("created_at").eq("work_id", workId).order("created_at", { ascending: false }).limit(1),
  ]);
  const lastRevision = revs?.[0]?.created_at as string | undefined;
  const pool = ((files as WorkFile[]) ?? []).filter((f) =>
    lastRevision ? f.file_category !== "submitted" && f.created_at >= lastRevision : f.file_category !== "revision");
  const seen = new Set<string>();
  return pool.filter((f) => (seen.has(f.file_name) ? false : (seen.add(f.file_name), true)));
}
