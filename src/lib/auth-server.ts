import { NextResponse } from "next/server";
import { getSupabaseForRequest } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export type StaffSession =
  | {
      error: NextResponse;
      user?: undefined;
      role?: undefined;
      supabase?: undefined;
    }
  | {
      error?: undefined;
      user: { id: string; email?: string | null };
      role: Role;
      supabase: Awaited<ReturnType<typeof getSupabaseForRequest>>["supabase"];
    };

/**
 * Server-side role resolution. Always reads the database profile for the
 * authenticated user; never trusts a role sent by the browser.
 */
export async function resolveStaff(
  request: Request,
  options: { allowTeacher?: boolean; allowAdmin?: boolean } = { allowTeacher: true, allowAdmin: true }
): Promise<StaffSession> {
  const { supabase, user } = await getSupabaseForRequest(request);

  if (!user) {
    return { error: NextResponse.json({ error: "Please log in again." }, { status: 401 }) };
  }

  const { data: admin } = await supabase
    .from("admin_profiles")
    .select("is_active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (admin?.is_active) {
    if (options.allowAdmin === false) {
      return { error: NextResponse.json({ error: "You don't have access to this action." }, { status: 403 }) };
    }
    return { user, role: "admin", supabase };
  }

  const { data: teacher } = await supabase
    .from("teacher_profiles")
    .select("is_teacher, status")
    .eq("user_id", user.id)
    .maybeSingle();

  if (teacher?.is_teacher && teacher.status === "ACTIVE") {
    if (options.allowTeacher === false) {
      return { error: NextResponse.json({ error: "You don't have access to this action." }, { status: 403 }) };
    }
    return { user, role: "teacher", supabase };
  }

  return { error: NextResponse.json({ error: "You don't have staff access." }, { status: 403 }) };
}
