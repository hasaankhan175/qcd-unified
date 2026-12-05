"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AUTH_EMAIL_DOMAIN } from "@/lib/config";
import { Button } from "@/components/ui/Button";
import { inputCls } from "@/lib/ui";

const NOTICES: Record<string, string> = {
  disabled: "This account has been disabled. Contact your administrator.",
  no_profile: "No account is linked to this login. Contact your administrator.",
  session: "Your session could not be verified. Please sign in again.",
};

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get("error");
    if (e && NOTICES[e]) setError(NOTICES[e]);
  }, []);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setLoading(true); setError(null);
    const supabase = createClient();
    const u = username.trim().toLowerCase();
    // Employees type a username; Supabase Auth identifies accounts by e-mail, so we map it. (A full e-mail also works.)
    const email = u.includes("@") ? u : `${u}@${AUTH_EMAIL_DOMAIN}`;
    const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err || !data.user) { setError("Invalid username or password."); setLoading(false); return; }

    const { data: profile } = await supabase.from("profiles").select("status, must_change_password").eq("auth_user_id", data.user.id).maybeSingle();
    if (!profile) {
      // not an employee: is this a customer?
      const { data: customer } = await supabase.from("customers").select("status").eq("auth_user_id", data.user.id).maybeSingle();
      if (customer && customer.status === "active") { router.replace("/portal"); router.refresh(); return; }
      await supabase.auth.signOut();
      setError(customer ? NOTICES.disabled : NOTICES.no_profile); setLoading(false); return;
    }
    if (profile.status !== "active") { await supabase.auth.signOut(); setError(NOTICES.disabled); setLoading(false); return; }
    router.replace(profile.must_change_password ? "/first-login" : "/dashboard");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-md bg-accent font-mono text-lg font-bold text-accent-foreground">QC</div>
          <h1 className="text-lg font-semibold text-text-primary">Quality Care Digitizing</h1>
          <p className="mt-1 text-sm text-text-secondary">Sign in to your account</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-md border border-border-subtle bg-surface p-6">
          <div>
            <label htmlFor="u" className="mb-1.5 block text-xs font-medium text-text-secondary">Username or email</label>
            <input id="u" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" placeholder="Staff: username · Customers: email" className={inputCls} autoFocus required />
          </div>
          <div>
            <label htmlFor="p" className="mb-1.5 block text-xs font-medium text-text-secondary">Password</label>
            <input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={inputCls} required />
          </div>
          {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" loading={loading}>Sign in</Button>
        </form>
        <p className="mt-6 text-center text-xs text-text-muted">New customer? <Link href="/register" className="text-accent hover:underline">Create an account</Link></p>
        <p className="mt-2 text-center text-xs text-text-muted">Forgot your password? Ask your Admin or Sales contact to help.</p>
      </div>
    </div>
  );
}
