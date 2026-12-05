"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Download, FileIcon, ImageOff, Lock, Trash2, RotateCcw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile, Revision, RevisionReason, WorkAssignment, WorkComment, WorkFile, WorkPriority, WorkRow } from "@/lib/database.types";
import { StatusBadge } from "@/components/work/StatusBadge";
import { PriorityBadge } from "@/components/work/PriorityBadge";
import { ActivityTimeline } from "@/components/work/ActivityTimeline";
import { AssignmentChain } from "@/components/work/AssignmentChain";
import { FileUploader } from "@/components/work/FileUploader";
import { CustomerPreviewPanel } from "@/components/work/CustomerPreviewPanel";
import { RevisionModal } from "@/components/work/RevisionModal";
import { AssignToEmployeeModal } from "@/components/work/AssignToEmployeeModal";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { REASON_LABELS } from "@/lib/labels";
import { computeTimes, deadlineLabel, formatDuration, formatMinutes, friendlyError, isFinished, isOverdue } from "@/lib/utils";
import { isAdmin, isHead } from "@/lib/permissions";
import { inputCls } from "@/lib/ui";

type Names = Record<string, { display_name: string; role?: string }>;
type Confirm = null | "approve" | "cancel" | "hold" | "delete" | "archive" | "submit-missing";

export function WorkDetailClient({ work, files, comments, revisions, assignments, names, internalNotes, me, customerOrder = null, preview = null }: {
  work: WorkRow; files: WorkFile[]; comments: WorkComment[]; revisions: Revision[]; assignments: WorkAssignment[];
  names: Names; internalNotes: string | null; me: Profile;
  customerOrder?: { id: string; order_no: string; status: string } | null; preview?: { before: string | null; after: string | null } | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState<null | "decision" | "reassign">(null);
  const [comment, setComment] = useState("");
  const [extraCategory, setExtraCategory] = useState<"source" | "reference" | "final">("source");

  const admin = isAdmin(me.role), head = isHead(me.role);
  const isAssignee = work.current_assignee === me.id;
  const canManage = admin || (head && me.department_id === work.department_id);
  const canReview = canManage && (admin || !isAssignee);
  const worker = !canManage;   // artist / digitizer: sees only order name, order no, files and time
  const deleted = !!work.deleted_at;
  const finished = isFinished(work.status);
  const n = (id: string | null) => (id && names[id]?.display_name) || "Unassigned";
  const unresolved = revisions.find((r) => !r.resolved_at) ?? null;
  const times = computeTimes(work, revisions);
  const overdue = isOverdue(work);

  const deliverables = files.filter((f) => ["submitted", "revision", "final"].includes(f.file_category));
  const norm = (t: string) => (t.toUpperCase() === "JPEG" ? "JPG" : t.toUpperCase());
  const haveTypes = new Set(deliverables.map((f) => norm(f.file_type)));
  const missing = work.required_file_types.filter((t) => !haveTypes.has(norm(t)));

  async function run(label: string, fn: () => PromiseLike<{ error: any }>, ok?: string) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { toast.error(friendlyError(error)); return false; }
    if (ok) toast.success(ok);
    router.refresh();
    return true;
  }
  const rpc = (name: string, args: Record<string, unknown>) => () => supabase.rpc(name, args);
  const id = { p_work_id: work.id };

  async function download(f: WorkFile) {
    const { data, error } = await supabase.storage.from("work-files").createSignedUrl(f.storage_path, 300);
    if (error || !data) return toast.error("You do not have permission to download this file.");
    supabase.rpc("log_file_download", { p_file_id: f.id }).then(() => {});
    window.open(data.signedUrl, "_blank", "noopener");
  }
  async function postComment() {
    const text = comment.trim(); if (!text) return;
    setComment("");
    const { error } = await supabase.from("work_comments").insert({ work_id: work.id, user_id: me.id, comment: text });
    error ? toast.error(friendlyError(error)) : router.refresh();
  }
  async function requestRevision(reason: RevisionReason, text: string) {
    const { error } = await supabase.rpc("request_revision", { p_work_id: work.id, p_reason: reason, p_comment: text });
    if (error) return friendlyError(error);
    toast.success("Revision requested."); router.refresh(); return null;
  }
  async function assignTo(assignee: string, reason: string) {
    const { error } = await supabase.rpc("assign_work_to", { p_work_id: work.id, p_assignee: assignee, p_reason: reason || null });
    if (error) return friendlyError(error);
    toast.success("Work assigned."); router.refresh(); return null;
  }
  function submit() { missing.length ? setConfirm("submit-missing") : void run("submit", rpc("submit_work", id), "Submitted for review."); }

  const startable = isAssignee && !deleted && ["assigned", "accepted"].includes(work.status);
  const decision = isAssignee && head && work.status === "assigned" && !work.self_handled && !deleted;
  const sourceLocked = isAssignee && !canManage && !work.started_at;
  const byCategory = (c: string) => files.filter((f) => f.file_category === c);

  return (
    <div className="space-y-5">
      {deleted && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-status-critical/40 bg-status-critical/10 px-4 py-3 text-xs text-status-critical">
          <span className="flex items-center gap-2"><Trash2 className="h-4 w-4" /> This work was deleted by {n(work.deleted_by)} and is hidden from employees.</span>
          {admin && <Button size="sm" onClick={() => run("restore", rpc("restore_work", id), "Work restored.")} loading={busy}><RotateCcw className="h-3.5 w-3.5" /> Restore</Button>}
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {work.thumbnail_url ? <img src={work.thumbnail_url} alt="" className="h-full w-full object-cover" /> : <ImageOff className="h-5 w-5 text-text-muted" />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-semibold text-text-primary">{work.order_number}</h1>
              <StatusBadge status={work.status} />{!worker && <PriorityBadge priority={work.priority} />}
              {worker && work.revision_count > 0 && ["revision_requested", "in_progress"].includes(work.status) && <span className="rounded-sm bg-status-high px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-white">Revision</span>}
            </div>
            <p className="mt-1 text-xs text-text-secondary">{worker ? work.design_name ?? work.work_type : [work.design_name, work.work_type, work.client_reference, work.department?.name].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        {!deleted && (
          <div className="flex flex-wrap gap-2">
            {isAssignee && work.status === "assigned" && !decision && <Button loading={busy} onClick={() => run("accept", rpc("accept_work", id), "Work accepted.")}>Accept work</Button>}
            {startable && !decision && <Button variant="primary" loading={busy} onClick={() => run("start", rpc("start_working", id), "Started — source files are unlocked.")}>START WORKING</Button>}
            {isAssignee && work.status === "revision_requested" && <Button variant="primary" loading={busy} onClick={() => run("rev", rpc("start_revision", id), "Revision started.")}>START REVISION</Button>}
            {isAssignee && work.status === "in_progress" && <Button variant="primary" loading={busy} onClick={submit}>{unresolved ? "RESUBMIT" : "SUBMIT WORK"}</Button>}
            {canReview && ["submitted", "resubmitted"].includes(work.status) && <Button loading={busy} onClick={() => run("review", rpc("start_review", id), "Review started.")}>Start review</Button>}
            {canReview && ["submitted", "under_review", "resubmitted"].includes(work.status) && (
              <>
                <Button variant="danger" onClick={() => setRevisionOpen(true)}>GIVE REVISION</Button>
                <Button variant="primary" onClick={() => setConfirm("approve")}>SUCCESS</Button>
              </>
            )}
          </div>
        )}
      </div>

      {decision && (
        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={() => run("take", rpc("head_take_personally", id), "You took this work.")} disabled={busy}
            className="rounded-md border-2 border-accent bg-accent-soft p-5 text-left hover:bg-accent/20 disabled:opacity-60">
            <p className="text-base font-bold text-accent">I WILL DO THIS MYSELF</p>
            <p className="mt-1 text-xs text-text-secondary">Recorded as “Assigned by Admin → Taken by Head”. Admin can see you handled it personally.</p>
          </button>
          <button onClick={() => setAssignOpen("decision")} disabled={busy}
            className="rounded-md border-2 border-border-strong bg-surface p-5 text-left hover:border-accent disabled:opacity-60">
            <p className="text-base font-bold text-text-primary">ASSIGN TO EMPLOYEE</p>
            <p className="mt-1 text-xs text-text-secondary">Pick someone using the workload assistant. Recorded as “Admin → Head → Employee”.</p>
          </button>
        </div>
      )}

      {canManage && !deleted && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border-subtle bg-surface p-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Manage</span>
          {!finished && (
            <select value={work.priority} onChange={(e) => run("prio", rpc("set_work_priority", { ...id, p_priority: e.target.value as WorkPriority }), "Priority updated.")} aria-label="Priority" className={`${inputCls} w-auto`}>
              <option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
            </select>
          )}
          {["assigned", "accepted", "in_progress", "revision_requested", "on_hold"].includes(work.status) && <Button size="sm" onClick={() => setAssignOpen("reassign")}>Reassign</Button>}
          {work.status === "on_hold" ? <Button size="sm" onClick={() => run("resume", rpc("set_work_status", { ...id, p_action: "resume" }), "Work resumed.")}>Resume</Button>
            : !finished && <Button size="sm" onClick={() => setConfirm("hold")}>Put on hold</Button>}
          {!finished && <Button size="sm" variant="danger" onClick={() => setConfirm("cancel")}>Cancel work</Button>}
          {admin && ["success", "cancelled"].includes(work.status) && <Button size="sm" onClick={() => setConfirm("archive")}>Archive</Button>}
          <Button size="sm" variant="danger" className="ml-auto" onClick={() => setConfirm("delete")}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
        </div>
      )}

      {unresolved && (isAssignee || canManage) && (
        <div className="rounded-md border border-status-high/40 bg-status-high/10 p-4 text-xs">
          <p className="font-semibold text-status-high">Revision #{unresolved.revision_number} · {REASON_LABELS[unresolved.reason]}</p>
          <p className="mt-1 text-text-primary">{unresolved.comment}</p>
          {!worker && <p className="mt-1 text-[11px] text-text-muted">Requested by {n(unresolved.requested_by)}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {worker ? (
            <Section title="Order">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
                <Info label="Order no" value={work.order_number} mono />
                <Info label="Order name" value={work.design_name ?? work.work_type} />
                <Info label="Assigned at" value={format(new Date(work.assigned_at), "MMM d, h:mm a")} />
              </dl>
              {work.notes && <p className="mt-3 whitespace-pre-wrap rounded-sm bg-surface-2 p-2.5 text-xs text-text-secondary">{work.notes}</p>}
            </Section>
          ) : (
          <Section title="Work information">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
              <Info label="Order ID" value={work.order_number} mono />
              <Info label="Client" value={work.client_reference ?? "—"} />
              <Info label="Work type" value={work.work_type} />
              <Info label="Assigned by" value={n(work.assigned_by)} />
              <Info label="Currently with" value={n(work.current_assignee)} />
              {work.parent_assignee && <Info label="Delegated by" value={n(work.parent_assignee)} />}
              <Info label="Assigned at" value={format(new Date(work.assigned_at), "MMM d, h:mm a")} />
              <Info label="Deadline" value={deadlineLabel(work.deadline, work.status)} danger={overdue} />
              <Info label="Revisions" value={String(work.revision_count)} />
              {work.approved_by && <Info label="Approved by" value={`${n(work.approved_by)}${work.final_version ? ` · v${work.final_version}` : ""}`} />}
            </dl>
            {work.notes && <p className="mt-3 whitespace-pre-wrap rounded-sm bg-surface-2 p-2.5 text-xs text-text-secondary">{work.notes}</p>}
            {internalNotes && <p className="mt-2 whitespace-pre-wrap rounded-sm border border-status-warning/30 bg-status-warning/5 p-2.5 text-xs text-text-secondary"><span className="font-medium text-status-warning">Internal: </span>{internalNotes}</p>}
          </Section>
          )}

          <Section title="Time tracking">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Metric label={work.started_at ? "Waited" : "Waiting"} value={work.started_at ? formatMinutes(times.waiting) : formatDuration(work.assigned_at)} />
              <Metric label="Active working" value={work.started_at ? (work.first_submitted_at ? formatMinutes(times.active) : formatDuration(work.started_at)) : "—"} accent={work.status === "in_progress"} />
              <Metric label="Review time" value={times.review == null ? "—" : formatMinutes(times.review)} />
              <Metric label="Revision time" value={times.revision == null ? "—" : formatMinutes(times.revision)} />
              <Metric label={work.completed_at ? "Total" : "Elapsed"} value={formatMinutes(times.total)} />
            </div>
          </Section>

          {!worker && <Section title="Assignment chain"><AssignmentChain work={work} assignments={assignments} names={names} /></Section>}

          {customerOrder && !deleted && (canManage || (me.role === "vector_artist" && isAssignee && !!work.started_at)) && (
            <CustomerPreviewPanel workId={work.id} orderNo={customerOrder.order_no} orderStatus={customerOrder.status} workStatus={work.status}
              files={files} preview={preview} canPick canSend={canManage} />
          )}

          <Section title="Files">
            {sourceLocked && (
              <div className="mb-3 flex items-center gap-2 rounded-sm border border-accent/30 bg-accent-soft px-3 py-2.5 text-xs text-accent"><Lock className="h-4 w-4" /> Source files are locked. Click <b>START WORKING</b> to unlock the downloads.</div>
            )}
            {work.required_file_types.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-text-muted">Required deliverables:</span>
                {work.required_file_types.map((t) => (
                  <span key={t} className={`rounded-sm border px-1.5 py-0.5 font-mono ${haveTypes.has(norm(t)) ? "border-status-success/40 text-status-success" : "border-border-strong text-text-muted"}`}>{haveTypes.has(norm(t)) ? "✓ " : ""}{t}</span>
                ))}
              </div>
            )}
            <div className="space-y-3">
              {(["source", "working", "submitted", "revision", "final", "reference"] as const).map((cat) => {
                const list = byCategory(cat);
                if (!list.length && !(cat === "source" && sourceLocked)) return null;
                return (
                  <div key={cat}>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted">{cat === "revision" ? "revisions" : cat}</p>
                    {!list.length ? <p className="text-[11px] text-text-muted">Locked until you start working.</p> : (
                      <div className="space-y-1">
                        {list.map((f) => (
                          <button key={f.id} onClick={() => download(f)} className="flex w-full items-center justify-between gap-2 rounded-sm bg-surface-2 px-3 py-2 text-left text-xs hover:bg-surface-hover">
                            <span className="flex min-w-0 items-center gap-2"><FileIcon className="h-3.5 w-3.5 shrink-0 text-text-muted" /><span className="truncate">{f.file_name}</span><span className="font-mono text-[10px] text-text-muted">v{f.version}</span></span>
                            <span className="flex shrink-0 items-center gap-3 text-[10px] text-text-muted">
                              <span className="hidden sm:inline">{n(f.uploaded_by)} · {format(new Date(f.created_at), "MMM d, h:mm a")}{f.file_size ? ` · ${(f.file_size / 1048576).toFixed(1)} MB` : ""}</span>
                              <Download className="h-3.5 w-3.5 text-accent" />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {!files.length && !sourceLocked && <p className="text-xs text-text-muted">No files yet.</p>}
            </div>
            {isAssignee && !canManage && !deleted && work.status === "in_progress" && (
              <div className="mt-4">
                <p className="mb-1.5 text-xs font-medium">{unresolved ? "Upload revised files" : "Upload completed work"}</p>
                <FileUploader workId={work.id} category={unresolved ? "revision" : "submitted"} uploadedBy={me.id} requiredTypes={work.required_file_types} onDone={() => router.refresh()} />
              </div>
            )}
            {canManage && !deleted && !finished && (
              <div className="mt-4">
                <div className="mb-1.5 flex items-center gap-2 text-xs font-medium">Add files as
                  <select value={extraCategory} onChange={(e) => setExtraCategory(e.target.value as any)} className={`${inputCls} w-auto`}><option value="source">Source</option><option value="reference">Reference</option><option value="final">Final</option></select>
                </div>
                <FileUploader workId={work.id} category={extraCategory} uploadedBy={me.id} requiredTypes={work.required_file_types} hasThumbnail={!!work.thumbnail_path} onDone={() => router.refresh()} />
              </div>
            )}
          </Section>

          {!worker && revisions.length > 0 && (
            <Section title={`Revision history — total revisions: ${revisions.length}`}>
              <div className="space-y-2">
                {[...revisions].sort((a, b) => a.revision_number - b.revision_number).map((r) => (
                  <div key={r.id} className="rounded-sm border border-border-subtle bg-surface-2 p-3 text-xs">
                    <p className="font-semibold">Revision #{r.revision_number} <span className="font-normal text-text-muted">· {REASON_LABELS[r.reason]}</span></p>
                    <p className="mt-1 text-text-primary">{r.comment}</p>
                    <p className="mt-1.5 text-[11px] text-text-muted" suppressHydrationWarning>
                      Requested by {n(r.requested_by)} · {format(new Date(r.created_at), "MMM d, h:mm a")}
                      {r.resolved_at ? ` · Submitted ${format(new Date(r.resolved_at), "MMM d, h:mm a")}` : " · Waiting for resubmission"}
                    </p>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {!worker && <Section title="Comments">
            <div className="space-y-2">
              {comments.map((c) => (
                <div key={c.id} className="rounded-sm bg-surface-2 p-2.5 text-xs">
                  <p className="font-medium">{n(c.user_id)} <span className="font-normal text-text-muted" suppressHydrationWarning>· {format(new Date(c.created_at), "MMM d, h:mm a")}</span></p>
                  <p className="mt-0.5 whitespace-pre-wrap text-text-secondary">{c.comment}</p>
                </div>
              ))}
              {!comments.length && <p className="text-xs text-text-muted">No comments yet.</p>}
            </div>
            {!deleted && (
              <div className="mt-2 flex gap-2">
                <input value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => e.key === "Enter" && postComment()} placeholder="Add a comment…" className={inputCls} />
                <Button size="sm" onClick={postComment}>Post</Button>
              </div>
            )}
          </Section>}
        </div>

        {!worker && <div><Section title="Timeline"><ActivityTimeline work={work} revisions={revisions} assignments={assignments} names={names} /></Section></div>}
      </div>

      {revisionOpen && <RevisionModal orderNumber={work.order_number} onClose={() => setRevisionOpen(false)} onSubmit={requestRevision} />}
      {assignOpen && (
        <AssignToEmployeeModal departmentId={work.department_id} onlyEmployees={!admin} excludeId={work.current_assignee}
          title={assignOpen === "decision" ? "Assign to employee" : "Reassign work"} onClose={() => setAssignOpen(null)} onConfirm={assignTo} />
      )}
      <ConfirmationModal open={confirm === "approve"} title="Approve work?" confirmLabel="Approve Success" loading={busy}
        description={`Are you sure you want to mark order ${work.order_number} as successful?`}
        onClose={() => setConfirm(null)} onConfirm={async () => { await run("approve", rpc("approve_work", id), "Work approved."); setConfirm(null); }} />
      <ConfirmationModal open={confirm === "cancel"} title="Cancel work?" confirmLabel="Cancel work" danger loading={busy}
        description={`Order ${work.order_number} will be marked as cancelled. It stays in history.`}
        onClose={() => setConfirm(null)} onConfirm={async () => { await run("cancel", rpc("set_work_status", { ...id, p_action: "cancel" }), "Work cancelled."); setConfirm(null); }} />
      <ConfirmationModal open={confirm === "hold"} title="Put work on hold?" confirmLabel="Put on hold" loading={busy}
        description="Work is paused. You can resume it at any time." onClose={() => setConfirm(null)}
        onConfirm={async () => { await run("hold", rpc("set_work_status", { ...id, p_action: "hold" }), "Work on hold."); setConfirm(null); }} />
      <ConfirmationModal open={confirm === "archive"} title="Archive work?" confirmLabel="Archive" loading={busy}
        description="Archived work stays in reports and history." onClose={() => setConfirm(null)}
        onConfirm={async () => { await run("archive", rpc("set_work_status", { ...id, p_action: "archive" }), "Work archived."); setConfirm(null); }} />
      <ConfirmationModal open={confirm === "delete"} title="Delete work?" confirmLabel="Delete work" danger loading={busy}
        description={<>Order <b>{work.order_number}</b> will disappear from {n(work.current_assignee)}&apos;s queue immediately and be hidden from all employees. Admin can restore it later.</>}
        onClose={() => setConfirm(null)}
        onConfirm={async () => { const ok = await run("delete", rpc("delete_work", id), "Work deleted."); setConfirm(null); if (ok) router.push("/work"); }} />
      <ConfirmationModal open={confirm === "submit-missing"} title="Submit with missing formats?" confirmLabel="Submit anyway" loading={busy}
        description={`These required formats have not been uploaded: ${missing.join(", ")}. Submit anyway?`} onClose={() => setConfirm(null)}
        onConfirm={async () => { await run("submit", rpc("submit_work", id), "Submitted for review."); setConfirm(null); }} />
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-md border border-border-subtle bg-surface p-4"><h2 className="mb-3 text-sm font-semibold text-text-primary">{title}</h2>{children}</div>
);
const Info = ({ label, value, danger, mono }: { label: string; value: string; danger?: boolean; mono?: boolean }) => (
  <div><dt className="text-[10px] uppercase tracking-wide text-text-muted">{label}</dt><dd className={`font-medium ${mono ? "font-mono" : ""} ${danger ? "text-status-critical" : "text-text-primary"}`} suppressHydrationWarning>{value}</dd></div>
);
const Metric = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
  <div className="rounded-sm bg-surface-2 p-2.5"><p className="text-[10px] uppercase tracking-wide text-text-muted">{label}</p><p className={`mt-0.5 font-mono text-sm font-semibold ${accent ? "text-accent" : ""}`} suppressHydrationWarning>{value}</p></div>
);
