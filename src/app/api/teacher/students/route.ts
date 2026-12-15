import { NextResponse } from "next/server";
import { getSupabaseAdmin, getSupabaseForRequest } from "@/lib/supabase/server";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type StudentBody = {
  user_id?: string;
  action?: "status" | "reset_password";
  full_name?: string;
  email?: string;
  age?: number | string | null;
  mun_experience?: string | null;
  debate_experience?: string | null;
  goals?: string | null;
  password?: string;
  status?: string;
};

function clean(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

async function resolveAuthorizedTeacher(request: Request) {
  const { supabase, user } = await getSupabaseForRequest(request);

  if (!user) {
    return { error: NextResponse.json({ error: "Please log in again." }, { status: 401 }) };
  }

  const { data: adminProfile, error: adminError } = await supabase
    .from("admin_profiles")
    .select("is_active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (adminError) {
    return { error: NextResponse.json({ error: "We couldn't verify your access right now." }, { status: 500 }) };
  }

  // Administrators also work inside the teacher workspace, so they can use
  // this endpoint without a teacher profile row. They do not need an
  // explicit student-management permission.
  if (adminProfile?.is_active) {
    return { user, supabase, isAdmin: true };
  }

  const { data: teacherProfile, error: teacherError } = await supabase
    .from("teacher_profiles")
    .select("is_teacher, status, permissions")
    .eq("user_id", user.id)
    .maybeSingle();

  if (teacherError || !teacherProfile?.is_teacher || teacherProfile.status !== "ACTIVE") {
    return { error: NextResponse.json({ error: "You don't have teacher access." }, { status: 403 }) };
  }

  const permissions = (teacherProfile.permissions ?? {}) as Record<string, boolean>;
  if (permissions.can_create_students === false) {
    return {
      error: NextResponse.json(
        { error: "Student account creation is disabled for your teacher account by the administrator." },
        { status: 403 }
      ),
    };
  }

  return { user, supabase };
}

export async function POST(request: Request) {
  try {
    const teacher = await resolveAuthorizedTeacher(request);
    if (teacher.error) return teacher.error;

    const body = (await request.json()) as StudentBody;
    const fullName = clean(body.full_name);
    const email = body.email?.trim().toLowerCase();
    const password = body.password;

    if (!fullName) return NextResponse.json({ error: "The student's full name is required." }, { status: 400 });
    if (!email || !EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (!password || password.length < 8) {
      return NextResponse.json({ error: "The temporary password must be at least 8 characters." }, { status: 400 });
    }

    const age =
      body.age === null || body.age === undefined || body.age === "" ? null : Number(body.age);
    if (age !== null && (!Number.isInteger(age) || age < 6 || age > 21)) {
      return NextResponse.json({ error: "Student age must be a whole number between 6 and 21." }, { status: 400 });
    }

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
        age,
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
        age,
        mun_experience: clean(body.mun_experience),
        debate_experience: clean(body.debate_experience),
        goals: clean(body.goals),
        status: "ACTIVE",
      },
      { onConflict: "user_id" }
    );

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(createdUser.user.id);
      console.error("Teacher student profile error:", profileError.message);
      return NextResponse.json({ error: "The student profile could not be completed, so the account was removed." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      student: { id: createdUser.user.id, email: createdUser.user.email, full_name: fullName },
    });
  } catch (error) {
    console.error("Create student error:", error);
    return NextResponse.json({ error: "Something went wrong while creating the student." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const teacher = await resolveAuthorizedTeacher(request);
    if (teacher.error) return teacher.error;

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
      const { data: target } = await supabaseAdmin
        .from("student_profiles")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (!target) return NextResponse.json({ error: "Student not found." }, { status: 404 });

      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: body.password });
      if (error) return NextResponse.json({ error: "The password could not be reset. " + error.message }, { status: 400 });
      return NextResponse.json({ success: true });
    }

    const nextStatus = body.status?.trim().toUpperCase();
    if (nextStatus !== "ACTIVE" && nextStatus !== "INACTIVE") {
      return NextResponse.json({ error: "Status must be ACTIVE or INACTIVE." }, { status: 400 });
    }

    const { supabase } = await getSupabaseForRequest(request);
    const { data: updated, error: updateError } = await supabase
      .from("student_profiles")
      .update({ status: nextStatus })
      .eq("user_id", userId)
      .select("user_id, status")
      .maybeSingle();

    if (updateError || !updated) {
      console.error("Update student status error:", updateError?.message);
      return NextResponse.json(
        { error: "Unable to update this student right now." },
        { status: updateError ? 400 : 404 }
      );
    }

    return NextResponse.json({ success: true, student: { user_id: updated.user_id, status: updated.status } });
  } catch (error) {
    console.error("Update student error:", error);
    return NextResponse.json({ error: "Something went wrong while updating the student." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const teacher = await resolveAuthorizedTeacher(request);
    if (teacher.error) return teacher.error;

    const userId = new URL(request.url).searchParams.get("user_id")?.trim();
    if (!userId) return NextResponse.json({ error: "A student is required." }, { status: 400 });

    const { supabase } = await getSupabaseForRequest(request);
    const { data: updated, error } = await supabase
      .from("student_profiles")
      .update({ status: "INACTIVE" })
      .eq("user_id", userId)
      .select("user_id, status")
      .maybeSingle();
    if (error || !updated) {
      return NextResponse.json({ error: "Unable to deactivate this student right now." }, { status: error ? 400 : 404 });
    }
    return NextResponse.json({ success: true, student: updated });
  } catch (error) {
    console.error("Deactivate student error:", error);
    return NextResponse.json({ error: "Something went wrong while deactivating the student." }, { status: 500 });
  }
}
