import { NextResponse } from "next/server";
import { resolveStaff } from "@/lib/auth-server";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const staff = await resolveStaff(request);
  if (staff.error) return staff.error;

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });
  }

  const { error } = await admin.from("google_tokens").delete().eq("user_id", staff.user.id);
  if (error) {
    return NextResponse.json({ error: "The Google connection could not be removed." }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
