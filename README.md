# QC Digitizing — unified portal (customers + production)

One app, one database. Customers, Sales, Admin, Heads, Vector Artists and Digitizers all sign in at the same `/login`.
Customers land in `/portal`; staff land in `/dashboard` (Sales in `/orders`).

## What the flow looks like

1. **Customer** registers (`/register`), places an order: name, Vector or Embroidery, **Regular or Rush**, details, files.
   A pop-up says *"Kindly confirm — you cannot change this after Submit; contact sales with your Order ID."*
   The order gets an ID **VO-1000, VO-1001, …** The customer then only ever sees: Submitted → Preview ready → Completed.
2. **Admin / Head of that service** get it in *Customer Orders* (+ a notification). They **assign** it to a vector artist
   or digitizer (workload picker). A production work order is created with the same ID; the customer's files arrive as source files.
3. **Vector artist** works, uploads the result, and in the work page's *Customer preview* box picks the **one preview file**
   image — one file showing before + after (watermarked automatically). For digitizing work, Admin / the Head picks the preview.
4. **Admin / Head** review and press SUCCESS, then **Send preview to customer**.
5. **Customer** approves → final files unlock automatically (or *Request changes* → Admin/Head send it back to the artist).
6. On approval an **invoice** is created (order ID, order name, price) and shown as an image in the customer's *Invoices* tab.
   If Sales has not set a price yet, the invoice waits and is issued the moment a price is saved.
7. **Sales / Admin** chat with customers (messenger style, *Customer Chat*), edit an order when a customer calls with their Order ID,
   and set prices. Customers see "Quality Care Team", never staff names.

## Setup (new Supabase project)

1. Supabase → SQL Editor. Run these files **in order, one at a time**:
   `0001_schema` → `0002_security` → `0003_storage` → `0004_workflow` → `0005_reporting` → `0006_chat` → `0007_hardening_realtime`
   → **`0008_sales_role` (alone, on its own run)** → `0009_customer_portal`.
2. Authentication → Providers → Email: keep **Allow new users to sign up OFF** (customers register through the server route, not the public API).
   Optional: turn **Confirm email** off (the register route already confirms the address).
3. Copy `.env.example` to `.env.local` and fill in the URL, anon key and service-role key. `npm install`.
4. `npm run create-admin` to make the first Admin, then `npm run dev`.
5. Sign in as Admin → Employees → create a **Sales** user (role "Sales"), the Heads, and the artists.

Already have data in the old workflow project? Just run 0008 and 0009 on it — they only add things.
To wipe a TEST project and start over: `supabase/reset_database.sql`, then steps 1 and 4.

## Security model (short)

* Customers live in `customers`, NOT `profiles`, so every employee policy denies them automatically.
* Customers get production files only through checked server routes: the preview (watermarked JPEGs) after Admin sends it,
  final files only when the order is **completed**.
* Every state change is a database function that re-checks who is calling; direct table writes are revoked.
* Heads only see orders of their own service. Sales cannot see production work at all.

## Known limits / next steps

* No emails are sent (in-app updates only). The old portal's email cron was not carried over.
* Customer "forgot password" is not built yet (Admin can reset it in the Supabase dashboard).
* Customer self-registration has a honeypot but no rate limit; add Cloudflare/Vercel protection before going public.
* Upload limit follows your Supabase storage setting (the form warns above 50 MB).

---
## Original workflow documentation

# Quality Care Digitizing — Workflow Management System

Internal production system for a vector / embroidery-digitizing company: work orders from assignment to approval,
employee management, live dashboards, chat, notifications, analytics, reports and a full audit trail.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, Realtime, Row Level Security) · Vercel

---

## 1. What you get

| Area | Highlights |
|---|---|
| **Work lifecycle** | Assigned → Accepted → In Progress → Submitted → Under Review → Revision / Success (+ Resubmitted, On Hold, Cancelled, Archived). Every step is a database function that checks *who* is calling, logs it and notifies the right people. |
| **Order ID** | The **Order ID** is the identifier shown everywhere (tables, cards, notifications, search, reports). The internal Work ID is never displayed. Order IDs are unique among active work. |
| **Source-file lock** | Employees can see a task but **cannot download source files until they click START WORKING** — enforced in the database and storage policies, not just the UI. |
| **Delete work** | Admin and the department Head can **delete** an assigned order. It disappears from the employee's queue immediately and is hidden from every employee. History is kept (soft delete); Admin can restore it. |
| **Auto refresh** | Every page silently re-fetches its data **every 20 seconds** (no full reload, so forms and chat drafts are never lost). Plus instant Realtime updates. |
| **Chat** | 1-to-1 and group chat with attachments, emoji, replies, read receipts, unread counts and search. **Both people always see who is talking to whom** (header shows both names + roles; every message shows its sender). |
| **Heads** | "I WILL DO THIS MYSELF" or "ASSIGN TO EMPLOYEE" with a workload assistant (Available / Low / Medium / High / Overloaded, Online / Offline, suggested employee). Full chain recorded: *Admin → Head → Employee*. |
| **Revisions** | Reason categories, comments, permanent history, revision timing. |
| **Admin** | Employee create / edit / disable / reset password, analytics (line / area / bar / donut), quality control, reports with CSV export, audit log, settings. |
| **Notifications** | Bell + sounds (2 beeps for new work) + desktop alerts, per-sound on/off settings. |
| **Themes** | Dark (default) and light, yellow/black identity, remembered per device. |

### Who can do what

| | Admin | Head | Vector Artist / Digitizer |
|---|:-:|:-:|:-:|
| Create / edit / disable employees, reset passwords | ✅ | – | – |
| Assign / reassign work | ✅ any | ✅ own department | – |
| Delete work | ✅ (+ restore) | ✅ own department (not approved work) | – |
| See work | all | own department | only work assigned to them (never deleted work) |
| Start working, upload, submit | – | ✅ when doing it personally | ✅ own work |
| Review: revision / success | ✅ | ✅ (not their own work) | – |
| Company analytics, reports, audit log | ✅ | – | – |
| Chat | everyone | everyone | Admin, Heads, own department |
| Group messages | ✅ | ✅ | – |

---

## 2. Deploy from scratch (about 20 minutes)

You need: a [Supabase](https://supabase.com) account, a [Vercel](https://vercel.com) account, a GitHub repo, Node 20+.

### Step 1 — Create the Supabase project
1. New project. Pick the region **closest to your office** (e.g. Mumbai / Singapore for Pakistan) and remember it.
2. Save the database password somewhere safe.

> **Re-using an old/test project?** Open *SQL Editor* and run `supabase/reset_database.sql` first. It wipes all app data (not login accounts).

### Step 2 — Run the migrations (in order)
Open **SQL Editor → New query**, paste each file's contents and click **Run**, one at a time:

```
supabase/migrations/0001_schema.sql
supabase/migrations/0002_security.sql
supabase/migrations/0003_storage.sql
supabase/migrations/0004_workflow.sql
supabase/migrations/0005_reporting.sql
supabase/migrations/0006_chat.sql
supabase/migrations/0007_hardening_realtime.sql
```
Each must finish with "Success". (They were tested end-to-end on Postgres 16: full lifecycle, source-lock, soft delete, chat permissions and reports.)

### Step 3 — Supabase settings
- **Authentication → Sign In / Providers →** make sure *Email* is on, then **turn OFF "Allow new users to sign up"**. Only the Admin creates accounts.
- **Storage → Settings →** raise **Upload file size limit** if you handle large embroidery/AI files (free plan max is 50 MB per file).
- **Realtime** is on by default; migration 0007 adds the needed tables.

### Step 4 — Get your keys
**Project Settings → API** (or the **Connect** button):

| Variable | Which key |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` / **publishable** key (`sb_publishable_…`) — safe for browsers |
| `SUPABASE_SERVICE_ROLE_KEY` | `service_role` / **secret** key (`sb_secret_…`) — **server only**, never share or prefix with `NEXT_PUBLIC_` |

### Step 5 — Run locally and create the Admin
```bash
npm install
cp .env.example .env.local        # fill in the three keys
npm run create-admin -- admin "Choose-A-Strong-Password" "Your Name"
npm run dev                       # http://localhost:3000
```
Sign in with username **`admin`** (just the username — the app adds the internal e-mail part itself) and your password.
This is the **only** manual step ever. After this, everyone else is created in the app: **Employees → + Add Employee**.

*(Optional demo data: `npm run seed` creates 12 people and 7 sample orders; every demo account uses password `QCDemo@123`. Do not seed a production system.)*

### Step 6 — Deploy on Vercel
1. Push the project to GitHub → **Add New → Project** → import it.
2. **Settings → Environment Variables:** add the three variables above (tick **Production, Preview and Development**). Optional: `NEXT_PUBLIC_COMPANY_TIMEZONE`, `NEXT_PUBLIC_AUTO_REFRESH_SECONDS`.
3. **Settings → Functions → Function Region:** choose the region **closest to your Supabase project** (this matters a lot for speed).
4. Deploy. Env-var changes only apply to **new** deployments — redeploy after editing them.
5. You do **not** need the Supabase↔Vercel integration; adding the variables by hand is enough.

### Step 7 — First-day checklist
1. Sign in as Admin → **Employees → Add Employee** for the Heads, then the artists/digitizers (copy the credentials shown).
2. **Settings:** company name, work types, default required files.
3. **+ ASSIGN WORK** → fill Order ID, pick a person (the workload assistant suggests one), attach source files.
4. Sign in as that employee (new window / private tab) → they get the first-login "Create New Password" screen.

---

## 3. Configuration

| Variable | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_COMPANY_TIMEZONE` | `Asia/Karachi` | Day / week / month boundaries for "Today", dashboards and reports. |
| `NEXT_PUBLIC_AUTO_REFRESH_SECONDS` | `20` | Background refresh interval (`0` = off). Pauses while the tab is hidden. |

---

## 4. Built for a busy company

- **Aggregation in the database.** Dashboards, workload, productivity and analytics are single SQL functions (`get_dashboard_stats`, `get_department_workload`, `get_employee_report`, `get_analytics`) instead of dozens of count queries.
- **Server-side filtering + pagination** everywhere (work, employees, audit log, history). The browser never loads whole tables. Counts use fast estimates.
- **Purpose-built indexes:** partial indexes for active/completed/overdue work, per-assignee and per-department composites, trigram indexes for fast "contains" search (Order ID, file name, client, comments, names, messages).
- **Row Level Security tuned for speed:** policies use cached `(select …)` helper calls and security-definer helpers (no recursion).
- **Scoped Realtime:** employees only listen to their own rows, Heads to their department, so changes are not fanned out to every browser. One chat subscription covers all conversations.
- **Thumbnails, not originals:** a 480 px preview is generated on upload; lists sign all thumbnails in a single call.
- **Less work per request:** the auth check verifies the token locally (no round-trip when your project uses asymmetric keys), the profile is fetched once per request, heavy chart code loads only on the Analytics page.
- **Heavy writes are tiny transactions** and every state change is idempotent-safe (row locks on `for update`).

**Scaling tips:** upgrade the Supabase compute size when you pass ~100 simultaneous users; keep Vercel and Supabase in the same region; archive old audit logs yearly if the table grows beyond tens of millions of rows.

---

## 4b. Behaviour details worth knowing

- **Auto refresh vs reload:** it is a *soft* refresh (data only). A hard reload every 20 s would erase open forms, chat drafts and upload progress.
- **Delete is a soft delete.** Deleted orders: hidden from employees (also from search, chat of work, notifications links), excluded from dashboards and reports, visible to Admin/Heads with *Filters → Show deleted work*. Admin can **Restore**. The Order ID becomes reusable after deletion.
- **Productivity counts only approved (SUCCESS) work** — never uploads or page visits.
- **A Head who does the work personally** cannot approve it; Admin reviews it.
- **Disabling an employee** also bans their login, so an open session stops working.
- **Chat privacy:** only the people in a conversation can read it. The conversation header always shows both names and roles ("You ⇄ Ahmed — Vector Artist"); group chats list every member.

---

## 5. Security model

- Row Level Security on every table. Employees only ever see work assigned to them; deleted work is invisible to them.
- All writes to work, assignments, revisions, chat membership and profiles are **revoked from the browser role** and only possible through SQL functions that re-check role, department and state. Nobody can set `started_at`, change their own role, or spoof a notification by hand-crafting API calls.
- Source files: the storage policy and the table policy both require `started_at`. Thumbnails are private; avatars are the only public bucket.
- Helper functions live in a `private` schema that the API does not expose.
- The service-role key is used only inside `src/app/api/employees/*` (server-side) and the setup scripts.
- Passwords are handled only by Supabase Auth. Temporary passwords force a change at first login.
- Every important action is written to the audit log with IP address and device where available.

---

## 6. Test it (matches the original acceptance list)

1. Admin → Add Employee (Vector Artist) → that artist can sign in.
2. Admin assigns Vector work → artist gets a bell + 2 beeps.
3. Artist opens the order: source files are **locked**; trying to download is refused.
4. Artist clicks **START WORKING** → status *In Progress*, downloads unlock, Admin + Head see it within seconds.
5. Artist uploads and **SUBMITS** → Head is notified.
6. Head **GIVE REVISION** → artist notified → **START REVISION** → upload → **RESUBMIT**.
7. Head **SUCCESS** → work leaves active lists; appears in employee history, analytics, search, reports and the audit log.
8. Another artist opens that order's link → "not found" (access denied).
9. Head deletes an order → it vanishes from the artist's queue instantly; Admin restores it from *Show deleted work*.
10. Hasaan (artist) messages Ahmed (artist): both see "Hasaan ⇄ Ahmed" in the header; Admin/Head can start group messages to a department.

---

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| "Invalid username or password" | Type only the username (e.g. `admin`). Re-run `npm run create-admin` to reset the Admin password. |
| "No employee profile is linked…" | The login exists but has no profile. Run `npm run create-admin -- <username> "<password>"`. |
| "This page is unavailable / Routing Middleware failed" | Env vars missing for that Vercel environment (tick **Preview** too) → redeploy. |
| 401 / empty data after login | Wrong or mixed-up keys in Vercel; copy them again from *Project Settings → API*. |
| Upload fails | File larger than the Storage size limit (Step 3), or the order is no longer in progress. |
| Not receiving live updates | Confirm migration 0007 ran (Realtime publication). The 20-second refresh still keeps data current. |
| Wrong "today" numbers | Set `NEXT_PUBLIC_COMPANY_TIMEZONE` to your IANA timezone. |

---

## 8. Project structure

```
supabase/migrations/   0001–0007: schema, security (RLS), storage, workflow, reporting, chat, hardening
supabase/reset_database.sql   DEV ONLY: wipe app data to start over
scripts/create-admin.ts       first Admin account
scripts/seed.ts               optional demo data
src/proxy.ts                  session refresh + route protection
src/lib/                      config, auth, server data layer, permissions, helpers
src/app/(app)/                dashboard, work, employees, analytics, reports, activity, messages, notifications, settings
src/app/api/                  server-only routes (employee create/update/reset/status, sign-out)
src/components/               work, employees, chat, notifications, analytics, layout, ui
```

## 9. Known limits (honest list)
- Files upload with the standard (non-resumable) uploader — fine for typical design files; for very large files raise the Storage limit and use a stable connection.
- PDF export is the browser's *Print → Save as PDF* on the Reports page; CSV export is native.
- "Online/Offline" means the person has the app open in a browser tab.
- If the same person keeps several tabs open, each tab plays its own notification sound.
