"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { inputCls } from "@/lib/ui";

export default function FirstLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirm) return setError("Passwords do not match.");
    setLoading(true);
    const supabase = createClient();
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) { setError("Could not update the password. Choose a different one and try again."); setLoading(false); return; }
    await supabase.rpc("complete_password_change");
    router.replace("/dashboard");
    router.refresh();
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-md border border-border-subtle bg-surface p-6">
        <div>
          <h1 className="text-base font-semibold text-text-primary">Create New Password</h1>
          <p className="mt-1 text-xs text-text-secondary">You signed in with a temporary password. Set your own to continue.</p>
        </div>
        <div><label className="mb-1.5 block text-xs font-medium text-text-secondary">New password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className={inputCls} required /></div>
        <div><label className="mb-1.5 block text-xs font-medium text-text-secondary">Confirm password</label><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className={inputCls} required /></div>
        {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
        <Button type="submit" variant="primary" className="w-full" loading={loading}>Set password &amp; continue</Button>
      </form>
    </div>
  );
}
