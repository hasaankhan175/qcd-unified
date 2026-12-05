"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Department, Profile } from "@/lib/database.types";
import { useTheme } from "@/components/layout/ThemeProvider";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { ROLE_LABELS, isAdmin } from "@/lib/permissions";
import { DEFAULT_SOUNDS, loadSounds, saveSounds, type SoundSettings } from "@/lib/sound";
import { friendlyError, safeFileName } from "@/lib/utils";
import { inputCls } from "@/lib/ui";

export default function SettingsPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const { theme, toggle } = useTheme();
  const [me, setMe] = useState<Profile | null>(null);
  const [sounds, setSounds] = useState<SoundSettings>(DEFAULT_SOUNDS);
  const [perm, setPerm] = useState<string>("unsupported");
  const [pw, setPw] = useState({ a: "", b: "" });
  const [depts, setDepts] = useState<Department[]>([]);
  const [newDept, setNewDept] = useState({ name: "", code: "" });
  const [company, setCompany] = useState("");
  const [types, setTypes] = useState("");
  const [required, setRequired] = useState("");

  useEffect(() => {
    setSounds(loadSounds());
    if (typeof Notification !== "undefined") setPerm(Notification.permission);
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("profiles").select("*").eq("auth_user_id", user.id).maybeSingle();
      setMe(data as Profile);
      const [d, s] = await Promise.all([supabase.from("departments").select("*").order("name"), supabase.from("app_settings").select("key,value")]);
      setDepts((d.data as Department[]) ?? []);
      for (const r of s.data ?? []) {
        if (r.key === "company_name") setCompany(r.value as string);
        if (r.key === "work_types") setTypes((r.value as string[]).join("\n"));
        if (r.key === "default_required_files") setRequired((r.value as string[]).join(", "));
      }
    })();
  }, [supabase]);

  const upd = (n: Partial<SoundSettings>) => { const m = { ...sounds, ...n }; setSounds(m); saveSounds(m); };

  async function changePassword() {
    if (pw.a.length < 8) return toast.error("Password must be at least 8 characters.");
    if (pw.a !== pw.b) return toast.error("Passwords do not match.");
    const { error } = await supabase.auth.updateUser({ password: pw.a });
    if (error) return toast.error("Could not update the password. Try a different one.");
    setPw({ a: "", b: "" }); toast.success("Password updated.");
  }
  async function uploadAvatar(file: File) {
    if (!me) return;
    const path = `${me.id}/${Date.now()}-${safeFileName(file.name)}`;
    const up = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (up.error) return toast.error("Picture upload failed. Please try again.");
    const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.rpc("set_my_avatar", { p_url: url });
    if (error) return toast.error(friendlyError(error));
    setMe({ ...me, avatar_url: url }); toast.success("Profile picture updated."); router.refresh();
  }
  async function saveSetting(key: string, value: unknown) {
    const { error } = await supabase.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() });
    error ? toast.error(friendlyError(error)) : (toast.success("Saved."), router.refresh());
  }
  async function addDept() {
    if (!newDept.name.trim() || !newDept.code.trim()) return;
    const { data, error } = await supabase.from("departments").insert({ name: newDept.name.trim(), code: newDept.code.trim().toUpperCase() }).select().single();
    if (error) return toast.error("Could not add the department (name and code must be unique).");
    setDepts((p) => [...p, data as Department]); setNewDept({ name: "", code: "" });
  }
  async function toggleDept(d: Department) {
    const { error } = await supabase.from("departments").update({ active: !d.active }).eq("id", d.id);
    if (!error) setDepts((p) => p.map((x) => (x.id === d.id ? { ...x, active: !d.active } : x)));
  }

  if (!me) return <div className="h-40 animate-pulse rounded-md bg-surface-2" />;
  const admin = isAdmin(me.role);
  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-lg font-semibold">Settings</h1>

      <Card title="Profile">
        <div className="flex items-center gap-4">
          <Avatar name={me.display_name} src={me.avatar_url} size={56} />
          <div className="grid flex-1 grid-cols-2 gap-3 text-xs">
            <Info k="Display name" v={me.display_name} /><Info k="Role" v={ROLE_LABELS[me.role]} /><Info k="Username" v={me.username} /><Info k="Employee ID" v={me.employee_id ?? "—"} />
          </div>
        </div>
        <label className="mt-3 inline-block cursor-pointer text-xs text-accent hover:underline">Change profile picture
          <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])} /></label>
      </Card>

      <Card title="Appearance">
        <Row label="Theme" hint="Saved on this device."><Button onClick={toggle}>{theme === "dark" ? "Switch to light" : "Switch to dark"}</Button></Row>
      </Card>

      <Card title="Notification sounds">
        <Toggle label="Notification sounds" on={sounds.master} set={(v) => upd({ master: v })} />
        <Toggle label="Work assignment sound (two beeps)" on={sounds.assignment} set={(v) => upd({ assignment: v })} />
        <Toggle label="Chat sound" on={sounds.chat} set={(v) => upd({ chat: v })} />
        <Toggle label="Revision sound" on={sounds.revision} set={(v) => upd({ revision: v })} />
        {perm !== "unsupported" && (
          <Row label="Desktop alerts" hint={perm === "granted" ? "Enabled — you will be alerted even when this tab is in the background." : perm === "denied" ? "Blocked in your browser settings." : "Get alerts when the tab is in the background."}>
            {perm === "default" && <Button onClick={async () => setPerm(await Notification.requestPermission())}>Enable</Button>}
          </Row>
        )}
      </Card>

      <Card title="Change password">
        <div className="grid gap-2 sm:grid-cols-2">
          <input type="password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} placeholder="New password" autoComplete="new-password" className={inputCls} />
          <input type="password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} placeholder="Confirm password" autoComplete="new-password" className={inputCls} />
        </div>
        <Button variant="primary" className="mt-3" onClick={changePassword}>Update password</Button>
      </Card>

      {admin && (
        <>
          <Card title="Company">
            <div className="flex gap-2"><input value={company} onChange={(e) => setCompany(e.target.value)} className={inputCls} /><Button variant="primary" onClick={() => saveSetting("company_name", company.trim() || "Quality Care Digitizing")}>Save</Button></div>
          </Card>
          <Card title="Work types">
            <textarea value={types} onChange={(e) => setTypes(e.target.value)} rows={6} className={inputCls} />
            <p className="mt-1 text-[11px] text-text-muted">One per line. These are suggestions in the Assign Work form.</p>
            <Button variant="primary" className="mt-2" onClick={() => saveSetting("work_types", types.split("\n").map((s) => s.trim()).filter(Boolean))}>Save work types</Button>
          </Card>
          <Card title="Default required files">
            <div className="flex gap-2"><input value={required} onChange={(e) => setRequired(e.target.value)} className={inputCls} placeholder="AI, JPG, PDF, EPS, SVG" />
              <Button variant="primary" onClick={() => saveSetting("default_required_files", required.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))}>Save</Button></div>
          </Card>
          <Card title="Departments">
            <div className="space-y-1.5">{depts.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-sm bg-surface-2 px-3 py-2 text-xs"><span>{d.name} <span className="font-mono text-text-muted">{d.code}</span></span>
                <button onClick={() => toggleDept(d)} className={d.active ? "text-status-success" : "text-text-muted"}>{d.active ? "Active" : "Inactive"}</button></div>))}
            </div>
            <div className="mt-2 flex gap-2"><input value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} placeholder="Department name" className={inputCls} /><input value={newDept.code} onChange={(e) => setNewDept({ ...newDept, code: e.target.value })} placeholder="CODE" className={`${inputCls} w-28`} /><Button onClick={addDept}>Add</Button></div>
          </Card>
        </>
      )}
    </div>
  );
}
const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-md border border-border-subtle bg-surface p-4"><h2 className="mb-3 text-sm font-semibold">{title}</h2>{children}</div>
);
const Info = ({ k, v }: { k: string; v: string }) => (<div><p className="text-[10px] uppercase tracking-wide text-text-muted">{k}</p><p className="font-medium">{v}</p></div>);
const Row = ({ label, hint, children }: { label: string; hint?: string; children?: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3 py-1.5"><div><p className="text-xs font-medium">{label}</p>{hint && <p className="text-[11px] text-text-muted">{hint}</p>}</div>{children}</div>
);
const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) => (
  <div className="flex items-center justify-between py-1.5 text-xs"><span className="text-text-secondary">{label}</span>
    <button role="switch" aria-checked={on} onClick={() => set(!on)} className={`h-5 w-9 rounded-full transition-colors ${on ? "bg-accent" : "border border-border-strong bg-surface-2"}`}>
      <span className={`block h-3.5 w-3.5 rounded-full bg-white transition-transform ${on ? "translate-x-[18px]" : "translate-x-0.5"}`} /></button></div>
);
