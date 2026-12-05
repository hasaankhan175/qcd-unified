"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { inputCls } from "@/lib/ui";

export default function RegisterPage() {
  const router = useRouter();
  const [f, setF] = useState({ fullName: "", company: "", email: "", phone: "", password: "", website: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setLoading(true); setError(null);
    const res = await fetch("/api/customer/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body.error ?? "Could not create your account."); setLoading(false); return; }
    const { error: signErr } = await createClient().auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.password });
    if (signErr) { router.replace("/login"); return; }
    router.replace("/portal"); router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-md bg-accent font-mono text-lg font-bold text-accent-foreground">QC</div>
          <h1 className="text-lg font-semibold text-text-primary">Create your customer account</h1>
          <p className="mt-1 text-sm text-text-secondary">Place orders and track them in one place.</p>
        </div>
        <form onSubmit={submit} className="space-y-3.5 rounded-md border border-border-subtle bg-surface p-6">
          <Field label="Full name *"><input value={f.fullName} onChange={(e) => set("fullName", e.target.value)} className={inputCls} autoComplete="name" required /></Field>
          <Field label="Company (optional)"><input value={f.company} onChange={(e) => set("company", e.target.value)} className={inputCls} autoComplete="organization" /></Field>
          <Field label="Email *"><input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className={inputCls} autoComplete="email" required /></Field>
          <Field label="Phone / WhatsApp (optional)"><input value={f.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} autoComplete="tel" /></Field>
          <Field label="Password * (min 8 characters)"><input type="password" value={f.password} onChange={(e) => set("password", e.target.value)} className={inputCls} autoComplete="new-password" minLength={8} required /></Field>
          {/* honeypot: real people never see or fill this */}
          <input value={f.website} onChange={(e) => set("website", e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
          {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" loading={loading}>Create account</Button>
        </form>
        <p className="mt-5 text-center text-xs text-text-muted">Already have an account? <Link href="/login" className="text-accent hover:underline">Sign in</Link></p>
      </div>
    </div>
  );
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><label className="mb-1.5 block text-xs font-medium text-text-secondary">{label}</label>{children}</div>
);
