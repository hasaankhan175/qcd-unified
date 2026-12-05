// Company-wide settings. Override with environment variables in Vercel.
/** All "today / this week / this month" boundaries use this timezone (IANA name). */
export const COMPANY_TZ = process.env.NEXT_PUBLIC_COMPANY_TIMEZONE || "Asia/Karachi";
/** Usernames are mapped to this synthetic e-mail domain for Supabase Auth. */
export const AUTH_EMAIL_DOMAIN = "employees.qcdigitizing.internal";
/** The app silently refreshes its data this often (seconds). Set to 0 to disable. */
export const AUTO_REFRESH_SECONDS = Number(process.env.NEXT_PUBLIC_AUTO_REFRESH_SECONDS ?? 20);
export const PAGE_SIZE = 25;
