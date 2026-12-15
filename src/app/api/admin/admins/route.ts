import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { resolveAuthorizedAdminWithBootstrap } from "@/lib/admin-auth";

async function listAuthUsers(admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>) {
  const users: Array<{ id: string; email?: string | null }> = [];
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) break;
    users.push(...data.users.map((user) => ({ id: user.id, email: user.email ?? null })));
    if (data.users.length < 1000) break;
  }
  return users;
}

export async function GET(request: Request) {
  const admin = await resolveAuthorizedAdminWithBootstrap(request);
  if (admin.error) return admin.error;

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });

  const { data: rows, error } = await supabaseAdmin
    .from("admin_profiles")
    .select("user_id, is_active, created_at")
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: "Administrators could not be loaded." }, { status: 500 });

  const users = await listAuthUsers(supabaseAdmin);
  const emails = new Map(users.map((user) => [user.id, user.email ?? ""]));

  return NextResponse.json({
    admins: (rows ?? []).map((row) => ({
      user_id: row.user_id,
      email: emails.get(String(row.user_id)) ?? "",
      is_active: row.is_active,
      created_at: row.created_at,
    })),
  });
}

export async function POST(request: Request) {
  const admin = await resolveAuthorizedAdminWithBootstrap(request);
  if (admin.error) return admin.error;

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });

  const body = (await request.json().catch(() => ({}))) as { email?: string };
  const email = body.email?.trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "Enter the email of an existing Vidwan account." }, { status: 400 });

  const users = await listAuthUsers(supabaseAdmin);
  const target = users.find((user) => (user.email ?? "").toLowerCase() === email);
  if (!target) {
    return NextResponse.json({ error: "No Vidwan account uses that email yet. Create the account first." }, { status: 404 });
  }

  const { error } = await supabaseAdmin
    .from("admin_profiles")
    .upsert({ user_id: target.id, is_active: true }, { onConflict: "user_id" });
  if (error) return NextResponse.json({ error: "Administrator access could not be granted." }, { status: 500 });

  return NextResponse.json({ success: true, admin: { user_id: target.id, email } });
}

export async function DELETE(request: Request) {
  const admin = await resolveAuthorizedAdminWithBootstrap(request);
  if (admin.error) return admin.error;

  const userId = new URL(request.url).searchParams.get("user_id")?.trim();
  if (!userId) return NextResponse.json({ error: "An administrator is required." }, { status: 400 });
  if (userId === admin.user.id) {
    return NextResponse.json({ error: "You cannot remove your own administrator access." }, { status: 400 });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });

  const { count } = await supabaseAdmin
    .from("admin_profiles")
    .select("id", { count: "exact", head: true })
    .eq("is_active", true);
  if ((count ?? 0) <= 1) {
    return NextResponse.json({ error: "Vidwan must keep at least one active administrator." }, { status: 400 });
  }

  const { error } = await supabaseAdmin.from("admin_profiles").delete().eq("user_id", userId);
  if (error) return NextResponse.json({ error: "Administrator access could not be removed." }, { status: 500 });

  return NextResponse.json({ success: true });
}
