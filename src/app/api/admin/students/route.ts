import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { resolveAuthorizedAdminWithBootstrap } from "@/lib/admin-auth";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type StudentBody = {
  user_id?: string;
  action?: "status" | "update" | "reset_password" | "permissions";
  full_name?: string;
  email?: string;
  password?: string;
  age?: number | string | null;
  mun_experience?: string | null;
  debate_experience?: string | null;
  goals?: string | null;
  status?: string;
  permissions?: { can_submit_assignments?: boolean; can_view_resources?: boolean };
  class_ids?: string[];
};

function clean(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function parseAge(raw: StudentBody["age"]) {
  if (raw === null || raw === undefined || raw === "") return { age: null };
  const age = Number(raw);
  if (!Number.isInteger(age) || age < 6 || age > 21) {
    return { error: "Student age must be a whole number between 6 and 21." };
  }
  return { age };
}

async function syncClasses(
  admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  userId: string,
  classIds: string[]
) {
  const unique = Array.from(new Set(classIds.filter(Boolean)));
  const { error: clearError } = await admin.from("class_students").delete().eq("student_id", userId);
  if (clearError) throw new Error("Class assignments could not be updated.");
  if (unique.length === 0) return;
  const { error } = await admin
    .from("class_students")
    .insert(unique.map((classId) => ({ class_id: classId, student_id: userId })));
  if (error) throw new Error("Class assignments could not be updated.");
}

export async function POST(request: Request) {
  try {
    const admin = await resolveAuthorizedAdminWithBootstrap(request);
    if (admin.error) return admin.error;

    const body = (await request.json()) as StudentBody;
    const fullName = clean(body.full_name);
    const email = body.email?.trim().toLowerCase();
    const password = body.password;

    if (!fullName) return NextResponse.json({ error: "The student's full name is required." }, { status: 400 });
    if (!email || !EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (!password || password.length < 8) {
      return NextResponse.json({ error: "A temporary password of at least 8 characters is required." }, { status: 400 });
    }
    const ageResult = parseAge(body.age);
    if ("error" in ageResult) return NextResponse.json({ error: ageResult.error }, { status: 400 });

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });
    }

    const { data: createdUser, error: createUserError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        age: ageResult.age,
        mun_experience: clean(body.mun_experience),
        debate_experience: clean(body.debate_experience),
        goals: clean(body.goals),
        account_type: "student",
      },
    });

    if (createUserError || !createdUser.user) {
      const message = createUserError?.message?.includes("already")
        ? "An account with this email already exists."
        : "Unable to create student. Please check the details and try again.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const { error: profileError } = await supabaseAdmin.from("student_profiles").upsert(
      {
        user_id: createdUser.user.id,
        full_name: fullName,
        email,
        age: ageResult.age,
        mun_experience: clean(body.mun_experience),
        debate_experience: clean(body.debate_experience),
        goals: clean(body.goals),
        status: "ACTIVE",
      },
      { onConflict: "user_id" }
    );

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(createdUser.user.id);
      console.error("Admin student profile error:", profileError.message);
      return NextResponse.json({ error: "The student profile could not be completed, so the account was removed." }, { status: 500 });
    }

    if (Array.isArray(body.class_ids) && body.class_ids.length > 0) {
      try {
        await syncClasses(supabaseAdmin, createdUser.user.id, body.class_ids);
      } catch (error) {
        return NextResponse.json({
          error: error instanceof Error ? error.message : "The account was created, but class assignment failed.",
          student: { id: createdUser.user.id },
        }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      student: { id: createdUser.user.id, email: createdUser.user.email, full_name: fullName },
    });
  } catch (error) {
    console.error("Admin create student error:", error);
    return NextResponse.json({ error: "Something went wrong while creating the student." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await resolveAuthorizedAdminWithBootstrap(request);
    if (admin.error) return admin.error;

    const body = (await request.json()) as StudentBody;
    const userId = body.user_id?.trim();
    if (!userId) return NextResponse.json({ error: "A student is required." }, { status: 400 });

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
      const { data: updated, error } = await supabaseAdmin
        .from("student_profiles")
        .update({ status: nextStatus })
        .eq("user_id", userId)
        .select("user_id, status")
        .maybeSingle();
      if (error || !updated) {
        return NextResponse.json({ error: "Unable to update this student right now." }, { status: error ? 400 : 404 });
      }
      return NextResponse.json({ success: true, student: updated });
    }

    if (action === "permissions") {
      const { data: updated, error } = await supabaseAdmin
        .from("student_profiles")
        .update({
          permissions: {
            can_submit_assignments: body.permissions?.can_submit_assignments !== false,
            can_view_resources: body.permissions?.can_view_resources !== false,
          },
        })
        .eq("user_id", userId)
        .select("user_id, permissions")
        .maybeSingle();
      if (error || !updated) {
        return NextResponse.json({ error: "Permissions could not be updated." }, { status: error ? 400 : 404 });
      }
      return NextResponse.json({ success: true, student: updated });
    }

    if (action === "update") {
      const fullName = clean(body.full_name);
      const email = body.email?.trim().toLowerCase();
      if (!fullName) return NextResponse.json({ error: "The student's full name is required." }, { status: 400 });
      if (!email || !EMAIL_PATTERN.test(email)) {
        return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
      }
      const ageResult = parseAge(body.age);
      if ("error" in ageResult) return NextResponse.json({ error: ageResult.error }, { status: 400 });

      const { data: current } = await supabaseAdmin
        .from("student_profiles")
        .select("email")
        .eq("user_id", userId)
        .maybeSingle();
      if (!current) return NextResponse.json({ error: "Student not found." }, { status: 404 });

      if (current.email !== email) {
        const { error: emailError } = await supabaseAdmin.auth.admin.updateUserById(userId, { email, email_confirm: true });
        if (emailError) {
          return NextResponse.json({ error: "That email could not be saved: " + emailError.message }, { status: 400 });
        }
      }

      const { data: updated, error } = await supabaseAdmin
        .from("student_profiles")
        .update({
          full_name: fullName,
          email,
          age: ageResult.age,
          mun_experience: clean(body.mun_experience),
          debate_experience: clean(body.debate_experience),
          goals: clean(body.goals),
        })
        .eq("user_id", userId)
        .select("*")
        .maybeSingle();
      if (error || !updated) {
        return NextResponse.json({ error: "The student profile could not be updated." }, { status: 400 });
      }

      if (Array.isArray(body.class_ids)) {
        try {
          await syncClasses(supabaseAdmin, userId, body.class_ids);
        } catch (syncError) {
          return NextResponse.json({
            error: syncError instanceof Error ? syncError.message : "Class assignments could not be updated.",
          }, { status: 500 });
        }
      }

      return NextResponse.json({ success: true, student: updated });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    console.error("Admin update student error:", error);
    return NextResponse.json({ error: "Something went wrong while updating the student." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await resolveAuthorizedAdminWithBootstrap(request);
    if (admin.error) return admin.error;

    const userId = new URL(request.url).searchParams.get("user_id")?.trim();
    if (!userId) return NextResponse.json({ error: "A student is required." }, { status: 400 });
    if (userId === admin.user.id) {
      return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });
    }

    const { data: profile } = await supabaseAdmin
      .from("student_profiles")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!profile) return NextResponse.json({ error: "Student not found." }, { status: 404 });

    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) {
      return NextResponse.json({ error: "This student account could not be deleted." }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin delete student error:", error);
    return NextResponse.json({ error: "Something went wrong while deleting the student." }, { status: 500 });
  }
}
