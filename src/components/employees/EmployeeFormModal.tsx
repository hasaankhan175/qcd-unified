"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import type { Department, Profile, UserRole } from "@/lib/database.types";
import { safeFileName } from "@/lib/utils";
import { inputCls } from "@/lib/ui";

const randomPassword = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("") + "!7";
};

/** Create (no `employee`) or edit an employee. */
export function EmployeeFormModal({ employee, onClose }: { employee?: Profile; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const edit = !!employee;
  const [depts, setDepts] = useState<Department[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ username: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [avatar, setAvatar] = useState<File | null>(null);

  const [f, setF] = useState({
    fullName: employee?.full_name ?? "", displayName: employee?.display_name ?? "", username: "", password: edit ? "" : randomPassword(),
    role: (employee?.role ?? "vector_artist") as UserRole, departmentId: employee?.department_id ?? "", employeeId: employee?.employee_id ?? "",
    email: employee?.email ?? "", phone: employee?.phone ?? "", joiningDate: employee?.joining_date ?? "",
  });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    supabase.from("departments").select("*").eq("active", true).then(({ data }) => {
      const list = (data as Department[]) ?? [];
      setDepts(list);
      if (!edit && list.length) setF((p) => ({ ...p, departmentId: list.find((d) => d.code === "VECTOR")?.id ?? list[0].id }));
    });
  }, [supabase, edit]);

  // keep the department consistent with the role (Vector roles → Vector, Digitizing roles → Digitizing)
  function changeRole(role: UserRole) {
    const code = role === "head_vector" || role === "vector_artist" ? "VECTOR" : role === "admin" || role === "salesperson" ? null : "DIGITIZING";
    setF((p) => ({ ...p, role, departmentId: code ? depts.find((d) => d.code === code)?.id ?? p.departmentId : "" }));
  }

  async function uploadAvatar(profileId: string) {
    if (!avatar) return;
    const path = `${profileId}/${Date.now()}-${safeFileName(avatar.name)}`;
    const up = await supabase.storage.from("avatars").upload(path, avatar, { upsert: true });
    if (up.error) { toast.error("Employee saved, but the profile picture could not be uploaded."); return; }
    const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    await fetch("/api/employees/update", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profileId, avatarUrl: url }) });
  }

  async function save() {
    setError(null); setBusy(true);
    const body = { ...f, profileId: employee?.id, temporaryPassword: f.password, joiningDate: f.joiningDate || null };
    const res = await fetch(edit ? "/api/employees/update" : "/api/employees/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setBusy(false); return setError(json.error ?? "Could not save. Please try again."); }
    await uploadAvatar(edit ? employee!.id : json.profileId);
    setBusy(false); router.refresh();
    if (edit) { toast.success("Employee updated."); onClose(); } else setDone({ username: json.username, password: json.temporaryPassword });
  }

  if (done) {
    return (
      <Modal title="Employee created successfully" onClose={onClose} maxWidth="max-w-sm">
        <div className="space-y-3">
          <p className="text-xs text-text-secondary">Share these credentials securely. The employee must set a new password at first login.</p>
          <div className="space-y-1.5 rounded-sm bg-surface-2 p-3 font-mono text-xs">
            <p><span className="text-text-muted">Username: </span>{done.username}</p>
            <p><span className="text-text-muted">Temporary password: </span>{done.password}</p>
          </div>
          <Button className="w-full" onClick={() => { navigator.clipboard.writeText(`Username: ${done.username}\nTemporary password: ${done.password}`); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy credentials
          </Button>
          <Button variant="primary" className="w-full" onClick={onClose}>Done</Button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={edit ? `Edit ${employee!.display_name}` : "Create employee"} onClose={onClose} maxWidth="max-w-xl">
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <F label="Full name *"><input value={f.fullName} onChange={(e) => set("fullName", e.target.value)} className={inputCls} /></F>
          <F label="Display name * (shown everywhere)"><input value={f.displayName} onChange={(e) => set("displayName", e.target.value)} className={inputCls} /></F>
          {!edit && <>
            <F label="Username * (login only)"><input value={f.username} onChange={(e) => set("username", e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))} className={inputCls} placeholder="vector_artist_01" /></F>
            <F label="Temporary password *">
              <div className="flex gap-1.5"><input value={f.password} onChange={(e) => set("password", e.target.value)} className={inputCls} /><Button size="sm" onClick={() => set("password", randomPassword())}>New</Button></div>
            </F>
          </>}
          <F label="Role *">
            <select value={f.role} onChange={(e) => changeRole(e.target.value as UserRole)} className={inputCls}>
              <option value="vector_artist">Vector Artist</option><option value="digitizer">Digitizer</option>
              <option value="head_vector">Head of Vector</option><option value="head_digitizing">Head of Digitizing</option><option value="admin">Admin</option><option value="salesperson">Sales</option>
            </select>
          </F>
          <F label="Department">
            <select value={f.departmentId} onChange={(e) => set("departmentId", e.target.value)} disabled={f.role === "admin" || f.role === "salesperson"} className={inputCls}>
              {(f.role === "admin" || f.role === "salesperson") && <option value="">—</option>}
              {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </F>
          <F label="Employee ID"><input value={f.employeeId} onChange={(e) => set("employeeId", e.target.value)} className={inputCls} /></F>
          <F label="Joining date"><input type="date" value={f.joiningDate} onChange={(e) => set("joiningDate", e.target.value)} className={inputCls} /></F>
          <F label="Email"><input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className={inputCls} /></F>
          <F label="Phone"><input value={f.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} /></F>
        </div>
        <F label="Profile picture"><input type="file" accept="image/*" onChange={(e) => setAvatar(e.target.files?.[0] ?? null)} className="text-xs" /></F>
        {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={save}>{edit ? "Save changes" : "Create employee"}</Button>
        </div>
      </div>
    </Modal>
  );
}
const F = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><label className="mb-1 block text-xs font-medium text-text-secondary">{label}</label>{children}</div>
);
