import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { WORK_SELECT, attachThumbnails } from "@/lib/data";
import { WorkDetailClient } from "@/components/work/WorkDetailClient";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import type { Revision, WorkAssignment, WorkComment, WorkFile, WorkRow } from "@/lib/database.types";

export default async function WorkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await getCurrentProfile();
  const supabase = await createServerSupabase();

  const { data: workData } = await supabase.from("work_orders").select(WORK_SELECT).eq("id", id).maybeSingle();
  if (!workData) notFound();   // RLS: employees get "not found" for deleted or other people's work

  const [files, comments, revisions, assignments, notes] = await Promise.all([
    supabase.from("work_files").select("*").eq("work_id", id).order("created_at"),
    supabase.from("work_comments").select("*").eq("work_id", id).order("created_at"),
    supabase.from("revisions").select("*").eq("work_id", id).order("revision_number"),
    supabase.from("work_assignments").select("*").eq("work_id", id).order("assigned_at"),
    supabase.from("work_internal_notes").select("notes").eq("work_id", id).maybeSingle(),
  ]);

  const w = workData as WorkRow;
  const ids = new Set<string>([w.assigned_by]);
  [w.current_assignee, w.parent_assignee, w.approved_by, w.deleted_by].forEach((x) => x && ids.add(x));
  ((files.data as WorkFile[]) ?? []).forEach((f) => ids.add(f.uploaded_by));
  ((comments.data as WorkComment[]) ?? []).forEach((c) => ids.add(c.user_id));
  ((revisions.data as Revision[]) ?? []).forEach((r) => { ids.add(r.requested_by); r.assigned_to && ids.add(r.assigned_to); });
  ((assignments.data as WorkAssignment[]) ?? []).forEach((a) => { ids.add(a.assigned_by); ids.add(a.assigned_to); });

  const { data: people } = await supabase.rpc("get_display_profiles", { p_ids: [...ids] });
  const names: Record<string, { display_name: string; role?: string }> = {};
  ((people as any[]) ?? []).forEach((p) => (names[p.id] = { display_name: p.display_name, role: p.role }));
  const [work] = await attachThumbnails([w]);

  // linked customer order (if this work came from the customer portal) + the chosen before/after preview
  const { data: co } = await supabase.from("customer_orders").select("id, order_no, status").eq("work_id", id).maybeSingle();
  let preview: { before: string | null; after: string | null } | null = null;
  if (co) {
    const { data: pv } = await supabase.from("work_previews").select("before_path, after_path").eq("work_id", id).maybeSingle();
    if (pv) {
      const paths = [pv.before_path, pv.after_path].filter(Boolean) as string[];
      const { data: urls } = await supabase.storage.from("customer-previews").createSignedUrls(paths, 3600);
      const m = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
      preview = { before: pv.before_path ? m.get(pv.before_path) ?? null : null, after: m.get(pv.after_path) ?? null };
    }
  }

  return (
    <>
      <LiveRefresh channel={`work:${id}`} sources={[
        { table: "work_orders", filter: `id=eq.${id}` }, { table: "work_files", filter: `work_id=eq.${id}` },
        { table: "work_comments", filter: `work_id=eq.${id}` }, { table: "revisions", filter: `work_id=eq.${id}` },
        { table: "work_assignments", filter: `work_id=eq.${id}` },
      ]} />
      <WorkDetailClient work={work} files={(files.data as WorkFile[]) ?? []} comments={(comments.data as WorkComment[]) ?? []}
        revisions={(revisions.data as Revision[]) ?? []} assignments={(assignments.data as WorkAssignment[]) ?? []}
        names={names} internalNotes={notes.data?.notes ?? null} me={me}
        customerOrder={(co as { id: string; order_no: string; status: string } | null) ?? null} preview={preview} />
    </>
  );
}
