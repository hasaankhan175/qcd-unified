import { NextResponse } from "next/server";
import { createServerSupabase, createServiceRoleClient } from "@/lib/supabase/server";
import type { Profile, UserRole } from "@/lib/database.types";

/** Verifies the caller is an active Admin (checked against the database, never the browser). */
export async function requireAdmin(): Promise<{ me: Profile } | { error: NextResponse }> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return { error: NextResponse.json({ error: "Not authenticated" }, { status: 401 }) };
  const { data: me } = await supabase.from("profiles").select("*").eq("auth_user_id", uid).maybeSingle();
  if (!me || me.status !== "active" || me.role !== "admin") return { error: NextResponse.json({ error: "Only Admin can do this." }, { status: 403 }) };
  return { me: me as Profile };
}

export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const ROLES: UserRole[] = ["admin", "head_vector", "head_digitizing", "vector_artist", "digitizer", "salesperson"];
export const isRole = (r: unknown): r is UserRole => ROLES.includes(r as UserRole);

/** A role must live in the matching department (Vector roles → VECTOR, Digitizing roles → DIGITIZING). */
export async function validateRoleDepartment(role: UserRole, departmentId: string | null): Promise<string | null> {
  if (role === "admin" || role === "salesperson") return null;   // no department
  if (!departmentId) return "Department is required for this role.";
  const { data } = await createServiceRoleClient().from("departments").select("code").eq("id", departmentId).maybeSingle();
  if (!data) return "Department not found.";
  const vector = role === "head_vector" || role === "vector_artist";
  if (vector && data.code !== "VECTOR") return "Vector roles must belong to the Vector department.";
  if (!vector && data.code !== "DIGITIZING") return "Digitizing roles must belong to the Digitizing department.";
  return null;
}
