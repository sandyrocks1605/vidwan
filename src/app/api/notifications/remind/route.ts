import { NextResponse } from "next/server";
import { resolveStaff } from "@/lib/auth-server";
import { getSupabaseAdmin, getSupabaseForRequest } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const staff = await resolveStaff(request);
  if (staff.error) return staff.error;

  try {
    const body = (await request.json()) as { meeting_id?: string };
    const meetingId = body.meeting_id?.trim();
    if (!meetingId) return NextResponse.json({ error: "A meeting is required." }, { status: 400 });

    const { supabase } = await getSupabaseForRequest(request);
    const { data: meeting } = await supabase
      .from("meetings")
      .select("id, title, date, start_time, status, created_by, class_id")
      .eq("id", meetingId)
      .maybeSingle();

    if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });
    if (meeting.status !== "UPCOMING") {
      return NextResponse.json({ error: "Only upcoming meetings can send reminders." }, { status: 400 });
    }

    let allowed = staff.role === "admin" || meeting.created_by === staff.user.id;
    if (!allowed && meeting.class_id) {
      const { data: klass } = await supabase
        .from("classes")
        .select("teacher_id")
        .eq("id", meeting.class_id)
        .maybeSingle();
      allowed = klass?.teacher_id === staff.user.id;
    }
    if (!allowed) return NextResponse.json({ error: "You cannot send reminders for this meeting." }, { status: 403 });

    const admin = getSupabaseAdmin();
    if (!admin) return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });

    let recipients: string[] = [];
    if (meeting.class_id) {
      const { data: roster } = await admin
        .from("class_students")
        .select("student_id")
        .eq("class_id", meeting.class_id);
      const rosterIds = (roster ?? []).map((row) => String(row.student_id));
      if (rosterIds.length > 0) {
        const { data: activeStudents } = await admin
          .from("student_profiles")
          .select("user_id")
          .in("user_id", rosterIds)
          .eq("status", "ACTIVE");
        recipients = (activeStudents ?? []).map((row) => String(row.user_id));
      }
    } else {
      const { data: students } = await admin
        .from("student_profiles")
        .select("user_id")
        .eq("status", "ACTIVE");
      recipients = (students ?? []).map((row) => String(row.user_id));
    }

    if (recipients.length === 0) {
      return NextResponse.json({ success: true, sent: 0 });
    }

    const time = String(meeting.start_time).slice(0, 5);
    const rows = recipients.map((userId) => ({
      user_id: userId,
      title: `Reminder: ${meeting.title}`,
      body: `Starts on ${meeting.date} at ${time}. Open Vidwan to join.`,
      link: "/student/meetings",
      type: "reminder",
    }));

    const { error } = await admin.from("notifications").insert(rows);
    if (error) {
      console.error("Reminder insert failed:", error.message);
      return NextResponse.json({ error: "Reminders could not be sent." }, { status: 500 });
    }

    return NextResponse.json({ success: true, sent: rows.length });
  } catch (error) {
    console.error("Reminder route error:", error);
    return NextResponse.json({ error: "Reminders could not be sent." }, { status: 500 });
  }
}
