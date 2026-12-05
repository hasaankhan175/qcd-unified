"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { FileUploader } from "@/components/work/FileUploader";
import { WorkloadPicker } from "@/components/work/WorkloadPicker";
import type { Department, Profile, WorkPriority } from "@/lib/database.types";
import { isAdmin } from "@/lib/permissions";
import { cn, friendlyError } from "@/lib/utils";
import { inputCls } from "@/lib/ui";

const ALL_TYPES = ["JPG", "JPEG", "PNG", "PDF", "AI", "EPS", "SVG", "CDR", "DST", "PES", "EMB", "EXP", "JEF"];

export function AssignWorkModal({ profile, departments, onClose }: { profile: Profile; departments: Department[]; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const admin = isAdmin(profile.role);
  const [step, setStep] = useState<"form" | "files">("form");
  const [workId, setWorkId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workTypes, setWorkTypes] = useState<string[]>([]);

  const [departmentId, setDepartmentId] = useState(admin ? departments[0]?.id ?? "" : profile.department_id ?? "");
  const [orderNumber, setOrderNumber] = useState("");
  const [designName, setDesignName] = useState("");
  const [client, setClient] = useState("");
  const [workType, setWorkType] = useState("");
  const [priority, setPriority] = useState<WorkPriority>("normal");
  const [deadline, setDeadline] = useState("");
  const [notes, setNotes] = useState("");
  const [internal, setInternal] = useState("");
  const [required, setRequired] = useState<string[]>(["AI", "JPG", "PDF", "EPS", "SVG"]);
  const [assignee, setAssignee] = useState("");

  useEffect(() => {
    supabase.from("app_settings").select("key,value").in("key", ["work_types", "default_required_files"]).then(({ data }) => {
      for (const r of data ?? []) {
        if (r.key === "work_types") setWorkTypes(r.value as string[]);
        if (r.key === "default_required_files") setRequired(r.value as string[]);
      }
    });
  }, [supabase]);
  useEffect(() => setAssignee(""), [departmentId]);

  async function create() {
    setError(null);
    if (!orderNumber.trim()) return setError("Order ID is required.");
    if (!workType.trim()) return setError("Work type is required.");
    if (!assignee) return setError("Choose who this work is assigned to.");
    setBusy(true);
    const { data, error: err } = await supabase.rpc("create_work_order", {
      p_department_id: departmentId, p_work_type: workType, p_priority: priority, p_order_number: orderNumber,
      p_design_name: designName, p_client_reference: client, p_notes: notes, p_internal_comments: internal,
      p_deadline: deadline ? new Date(deadline).toISOString() : null, p_required_file_types: required, p_assignee: assignee,
    });
    setBusy(false);
    if (err) return setError(friendlyError(err));
    setWorkId(data as string); setStep("files");
  }
  const finish = () => { toast.success(`Order ${orderNumber} assigned.`); router.refresh(); onClose(); };

  return (
    <Modal title={step === "form" ? "Assign Work" : `Attach files — Order ${orderNumber}`} onClose={step === "files" ? finish : onClose} maxWidth="max-w-2xl">
      {step === "form" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Order ID *"><input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="e.g. ORD-10452" className={inputCls} autoFocus /></Field>
            <Field label="Design / File name"><input value={designName} onChange={(e) => setDesignName(e.target.value)} placeholder="e.g. eagle-logo.ai" className={inputCls} /></Field>
            <Field label="Client name / reference"><input value={client} onChange={(e) => setClient(e.target.value)} className={inputCls} /></Field>
            <Field label="Work type *">
              <input list="work-types" value={workType} onChange={(e) => setWorkType(e.target.value)} placeholder="Choose or type" className={inputCls} />
              <datalist id="work-types">{workTypes.map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
            {admin && (
              <Field label="Department">
                <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={inputCls}>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
              </Field>
            )}
            <Field label="Priority">
              <select value={priority} onChange={(e) => setPriority(e.target.value as WorkPriority)} className={inputCls}>
                <option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
              </select>
            </Field>
            <Field label="Deadline (optional)"><input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputCls} /></Field>
          </div>
          <Field label="Notes (visible to the assignee)"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputCls} /></Field>
          <Field label="Internal comments (Admin / Heads only)"><textarea value={internal} onChange={(e) => setInternal(e.target.value)} rows={2} className={inputCls} /></Field>
          <Field label="Required file types">
            <div className="flex flex-wrap gap-1.5">
              {ALL_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => setRequired((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))}
                  className={cn("rounded-sm border px-2 py-1 font-mono text-[11px]", required.includes(t) ? "border-accent bg-accent-soft text-accent" : "border-border-strong text-text-secondary")}>{t}</button>
              ))}
            </div>
          </Field>
          <Field label={admin ? "Assign to (Head or employee)" : "Assign to employee"}>
            {departmentId ? <WorkloadPicker departmentId={departmentId} onlyEmployees={!admin} value={assignee} onChange={setAssignee} /> : <p className="text-xs text-text-muted">Select a department first.</p>}
          </Field>
          {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={create}>Create &amp; continue</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-text-secondary">Order created and the assignee has been notified. Attach the source files now — they stay locked for the assignee until they click <b>Start Working</b>. You can also add files later from the work page.</p>
          {workId && <FileUploader workId={workId} category="source" uploadedBy={profile.id} requiredTypes={required} />}
          <div className="flex justify-end"><Button variant="primary" onClick={finish}>Done</Button></div>
        </div>
      )}
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="mb-1 block text-xs font-medium text-text-secondary">{label}</label>{children}</div>;
}
