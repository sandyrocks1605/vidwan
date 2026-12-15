import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { resolveAuthorizedAdminWithBootstrap } from "@/lib/admin-auth";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type TeacherBody = {
  user_id?: string;
  action?: "status" | "update" | "reset_password";
  full_name?: string;
  name?: string;
  email?: string;
  password?: string;
  status?: string;
  subjects?: string[];
  permissions?: Record<string, boolean>;
};

export async function POST(request: Request) {
  try {
    const admin = await resolveAuthorizedAdminWithBootstrap(request);
    if (admin.error) return admin.error;

    const body = (await request.json()) as TeacherBody;
    const fullName = (body.full_name ?? body.name)?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password;

    if (!fullName) return NextResponse.json({ error: "The teacher's full name is required." }, { status: 400 });
    if (!email || !EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (!password || password.length < 8) {
      return NextResponse.json({ error: "A temporary password of at least 8 characters is required." }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });
    }

    const { data: createdUser, error: createUserError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, account_type: "teacher" },
    });

    if (createUserError || !createdUser.user) {
      const message = createUserError?.message?.includes("already")
        ? "An account with this email already exists."
        : "Unable to create teacher. Please check the details and try again.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const { error: profileError } = await supabaseAdmin.from("teacher_profiles").upsert(
      {
        user_id: createdUser.user.id,
        email,
        name: fullName,
        is_teacher: true,
        status: "ACTIVE",
      },
      { onConflict: "user_id" }
    );

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(createdUser.user.id);
      console.error("Admin teacher profile error:", profileError.message);
      return NextResponse.json({ error: "The teacher profile could not be completed, so the account was removed." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      teacher: { id: createdUser.user.id, email: createdUser.user.email, full_name: fullName },
    });
  } catch (error) {
    console.error("Admin create teacher error:", error);
    return NextResponse.json({ error: "Something went wrong while creating the teacher." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await resolveAuthorizedAdminWithBootstrap(request);
    if (admin.error) return admin.error;

    const body = (await request.json()) as TeacherBody;
    const userId = body.user_id?.trim();
    if (!userId) return NextResponse.json({ error: "A teacher is required." }, { status: 400 });

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });
    }

    const action = body.action ?? "status";

    if (action === "reset_password") {
      if (!body.password || body.password.length < 8) {
        return NextResponse.json({ error: "The new password must be at least 8 characters." }, { status: 400 });
      }
      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: body.password });
      if (error) return NextResponse.json({ error: "The password could not be reset. " + error.message }, { status: 400 });
      return NextResponse.json({ success: true });
    }

    if (action === "status") {
      const nextStatus = body.status?.trim().toUpperCase();
      if (nextStatus !== "ACTIVE" && nextStatus !== "INACTIVE") {
        return NextResponse.json({ error: "Status must be ACTIVE or INACTIVE." }, { status: 400 });
      }
      if (userId === admin.user.id) {
        return NextResponse.json({ error: "You cannot change your own status." }, { status: 400 });
      }
      const { data: updated, error } = await supabaseAdmin
        .from("teacher_profiles")
        .update({ status: nextStatus })
        .eq("user_id", userId)
        .select("user_id, status")
        .maybeSingle();
      if (error || !updated) {
        return NextResponse.json({ error: "Unable to update this teacher right now." }, { status: error ? 400 : 404 });
      }
      return NextResponse.json({ success: true, teacher: updated });
    }

    if (action === "update") {
      const name = (body.name ?? body.full_name)?.trim();
      const email = body.email?.trim().toLowerCase();
      if (!name) return NextResponse.json({ error: "The teacher's full name is required." }, { status: 400 });
      if (!email || !EMAIL_PATTERN.test(email)) {
        return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
      }

      const { data: current } = await supabaseAdmin
        .from("teacher_profiles")
        .select("email, permissions")
        .eq("user_id", userId)
        .maybeSingle();
      if (!current) return NextResponse.json({ error: "Teacher not found." }, { status: 404 });

      if (current.email !== email) {
        const { error: emailError } = await supabaseAdmin.auth.admin.updateUserById(userId, { email, email_confirm: true });
        if (emailError) {
          return NextResponse.json({ error: "That email could not be saved: " + emailError.message }, { status: 400 });
        }
      }

      const permissions = {
        ...(current.permissions ?? {}),
        ...(body.permissions ?? {}),
      };

      const { data: updated, error } = await supabaseAdmin
        .from("teacher_profiles")
        .update({
          name,
          email,
          subjects: Array.isArray(body.subjects) ? body.subjects.filter(Boolean) : [],
          permissions,
        })
        .eq("user_id", userId)
        .select("*")
        .maybeSingle();
      if (error || !updated) {
        return NextResponse.json({ error: "The teacher profile could not be updated." }, { status: 400 });
      }
      return NextResponse.json({ success: true, teacher: updated });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    console.error("Admin update teacher error:", error);
    return NextResponse.json({ error: "Something went wrong while updating the teacher." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await resolveAuthorizedAdminWithBootstrap(request);
    if (admin.error) return admin.error;

    const userId = new URL(request.url).searchParams.get("user_id")?.trim();
    if (!userId) return NextResponse.json({ error: "A teacher is required." }, { status: 400 });
    if (userId === admin.user.id) {
      return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });
    }

    const { data: adminRow } = await supabaseAdmin
      .from("admin_profiles")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (adminRow) {
      return NextResponse.json({ error: "Remove administrator access before deleting this account." }, { status: 400 });
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) {
      return NextResponse.json({ error: "This teacher account could not be deleted." }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin delete teacher error:", error);
    return NextResponse.json({ error: "Something went wrong while deleting the teacher." }, { status: 500 });
  }
}
