/**
 * Creates the FIRST Admin account — the only manual step of the whole setup.
 *   npm run create-admin -- admin "YourStrongPassword" "Your Name"
 * (or set ADMIN_USERNAME / ADMIN_PASSWORD / ADMIN_NAME in .env.local)
 * Afterwards, sign in and create everyone else from Employees → Add Employee.
 */
import { createClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const AUTH_EMAIL_DOMAIN = "employees.qcdigitizing.internal";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const [argUser, argPass, argName] = process.argv.slice(2);
const username = (argUser || process.env.ADMIN_USERNAME || "admin").toLowerCase();
const password = argPass || process.env.ADMIN_PASSWORD || "";
const name = argName || process.env.ADMIN_NAME || "Company Admin";

if (!url || !key) { console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"); process.exit(1); }
if (password.length < 8) { console.error('Usage: npm run create-admin -- <username> "<password (8+ chars)>" "<Display Name>"'); process.exit(1); }

const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

async function main() {
  const email = `${username}@${AUTH_EMAIL_DOMAIN}`;
  const { data: existing } = await supabase.from("profiles").select("id").eq("username", username).maybeSingle();
  if (existing) { console.log(`Profile "${username}" already exists — nothing to do.`); return; }

  // reuse an auth user left over from an earlier attempt, otherwise create one
  let authId: string | undefined;
  const list = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  authId = list.data.users.find((u) => u.email === email)?.id;
  if (authId) await supabase.auth.admin.updateUserById(authId, { password, email_confirm: true });
  else {
    const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error(error?.message ?? "Could not create the login");
    authId = data.user.id;
  }
  const { error } = await supabase.from("profiles").insert({
    auth_user_id: authId, full_name: name, display_name: name, username, role: "admin", status: "active", must_change_password: false,
  });
  if (error) throw new Error(error.message);
  console.log(`\nAdmin created.\n  Username: ${username}\n  Password: (the one you entered)\nSign in at /login.`);
}
main().catch((e) => { console.error("Failed:", e.message); process.exit(1); });
