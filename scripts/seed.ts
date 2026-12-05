/**
 * OPTIONAL demo data so every screen can be tried immediately (people + work in every state).
 *   npm run seed        (needs the migrations applied and .env.local filled in)
 * Safe to re-run. All demo accounts use the password below — do NOT seed a production system.
 */
import { createClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const AUTH_EMAIL_DOMAIN = "employees.qcdigitizing.internal";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"); process.exit(1); }
const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
const PASSWORD = "QCDemo@123";

const PEOPLE = [
  { u: "admin", n: "Admin", role: "admin", dept: null },
  { u: "vector_head", n: "Sarah Khan", role: "head_vector", dept: "VECTOR" },
  { u: "digitizing_head", n: "Omar Farooq", role: "head_digitizing", dept: "DIGITIZING" },
  { u: "hasaan_vector", n: "Hasaan", role: "vector_artist", dept: "VECTOR" },
  { u: "ahmed_vector", n: "Ahmed", role: "vector_artist", dept: "VECTOR" },
  { u: "bilal_vector", n: "Bilal", role: "vector_artist", dept: "VECTOR" },
  { u: "hamza_vector", n: "Hamza", role: "vector_artist", dept: "VECTOR" },
  { u: "usman_vector", n: "Usman", role: "vector_artist", dept: "VECTOR" },
  { u: "ali_digitize", n: "Ali", role: "digitizer", dept: "DIGITIZING" },
  { u: "hassan_digitize", n: "Hassan", role: "digitizer", dept: "DIGITIZING" },
  { u: "saad_digitize", n: "Saad", role: "digitizer", dept: "DIGITIZING" },
  { u: "umar_digitize", n: "Umar", role: "digitizer", dept: "DIGITIZING" },
] as const;

async function main() {
  const { data: depts } = await supabase.from("departments").select("id,code");
  const dept = Object.fromEntries((depts ?? []).map((d) => [d.code, d.id]));
  if (!dept.VECTOR) throw new Error("Departments missing — run migration 0007 first.");

  const list = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const id: Record<string, string> = {};
  for (const p of PEOPLE) {
    const { data: ex } = await supabase.from("profiles").select("id").eq("username", p.u).maybeSingle();
    if (ex) { id[p.u] = ex.id; continue; }
    const email = `${p.u}@${AUTH_EMAIL_DOMAIN}`;
    let authId = list.data.users.find((x) => x.email === email)?.id;
    if (!authId) {
      const { data, error } = await supabase.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
      if (error || !data.user) { console.error(`✗ ${p.u}: ${error?.message}`); continue; }
      authId = data.user.id;
    }
    const { data: prof, error } = await supabase.from("profiles").insert({
      auth_user_id: authId, employee_id: p.u.toUpperCase(), full_name: p.n, display_name: p.n, username: p.u, role: p.role,
      department_id: p.dept ? dept[p.dept] : null, status: "active", must_change_password: false, joining_date: "2025-01-15",
    }).select("id").single();
    if (error) { console.error(`✗ ${p.u}: ${error.message}`); continue; }
    id[p.u] = prof.id; console.log(`+ ${p.u}`);
  }

  const H = 3600_000, now = Date.now(), ago = (h: number) => new Date(now - h * H).toISOString();
  const samples = [
    { o: "ORD-1001", d: "VECTOR", by: "admin", to: "vector_head", s: "assigned", type: "Logo Vectorization", pr: "critical", name: "eagle-logo.ai" },
    { o: "ORD-1002", d: "VECTOR", by: "admin", to: "hasaan_vector", s: "assigned", type: "Artwork Preparation", pr: "high", name: "banner.png" },
    { o: "ORD-1003", d: "VECTOR", by: "vector_head", to: "ahmed_vector", s: "in_progress", type: "Design Cleanup", pr: "normal", name: "cleanup-12.ai" },
    { o: "ORD-1004", d: "DIGITIZING", by: "digitizing_head", to: "ali_digitize", s: "submitted", type: "Embroidery Digitizing", pr: "normal", name: "cap-front.dst" },
    { o: "ORD-1005", d: "VECTOR", by: "vector_head", to: "bilal_vector", s: "revision_requested", type: "Vector Tracing", pr: "high", name: "trace-7.ai" },
    { o: "ORD-1006", d: "DIGITIZING", by: "admin", to: "hassan_digitize", s: "success", type: "Cap Logo Digitizing", pr: "low", name: "cap-logo.pes" },
    { o: "ORD-1007", d: "VECTOR", by: "vector_head", to: "hamza_vector", s: "success", type: "Logo Vectorization", pr: "normal", name: "shop-logo.ai" },
  ] as const;

  for (const [i, w] of samples.entries()) {
    const { data: ex } = await supabase.from("work_orders").select("id").eq("order_number", w.o).is("deleted_at", null).maybeSingle();
    if (ex) continue;
    const started = ["in_progress", "submitted", "revision_requested", "success"].includes(w.s);
    const submitted = ["submitted", "revision_requested", "success"].includes(w.s);
    const { data: row, error } = await supabase.from("work_orders").insert({
      work_number: `WORK-DEMO-${i + 1}`, order_number: w.o, design_name: w.name, client_reference: `Client ${i + 1}`, department_id: dept[w.d],
      work_type: w.type, priority: w.pr, status: w.s, notes: "Demo work order.", assigned_by: id[w.by], current_assignee: id[w.to],
      parent_assignee: w.by.includes("head") && w.to !== w.by ? id[w.by] : null, assigned_at: ago(8 + i), accepted_at: started ? ago(7 + i) : null,
      started_at: started ? ago(6 + i) : null, submitted_at: submitted ? ago(3) : null, first_submitted_at: submitted ? ago(3) : null,
      revision_requested_at: w.s === "revision_requested" ? ago(2) : null, revision_count: w.s === "revision_requested" ? 1 : 0,
      completed_at: w.s === "success" ? ago(1) : null, approved_by: w.s === "success" ? id[w.by] : null,
      deadline: i === 1 ? ago(-5) : i === 4 ? ago(1) : null,
    }).select("id").single();
    if (error) { console.error(`✗ ${w.o}: ${error.message}`); continue; }
    await supabase.from("work_assignments").insert({ work_id: row.id, assigned_by: id[w.by], assigned_to: id[w.to], assigned_at: ago(8 + i), started_at: started ? ago(6 + i) : null });
    if (w.s === "revision_requested") await supabase.from("revisions").insert({ work_id: row.id, revision_number: 1, requested_by: id.vector_head, assigned_to: id[w.to], reason: "poor_cleanup", comment: "Please clean the edges and smooth the outline." });
    console.log(`+ ${w.o} (${w.s})`);
  }
  console.log(`\nDone. Demo password for every account: ${PASSWORD}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
