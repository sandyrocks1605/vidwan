import { NextResponse } from "next/server";
import { resolveStaff, type StaffSession } from "@/lib/auth-server";
import {
  GoogleError,
  createMeetEvent,
  deleteMeetEvent,
  getValidAccessToken,
  meetingWindow,
  updateMeetEvent,
} from "@/lib/google";
import { getSupabaseForRequest } from "@/lib/supabase/server";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}(:\d{2})?$/;
const MEETING_TYPES = ["CLASS", "MUN TRAINING", "WORKSHOP", "MOCK MUN", "DEBATE", "OTHER"] as const;

type MeetBody = {
  meeting_id?: string;
  title?: string;
  description?: string;
  date?: string;
  start_time?: string;
  duration_minutes?: number | string;
  class_id?: string | null;
  meeting_type?: string;
  location?: string;
  mode?: "cancel" | "delete";
};

function parseInput(body: MeetBody) {
  const title = body.title?.trim();
  const date = body.date?.trim();
  const startTime = body.start_time?.trim();
  const duration = Number(body.duration_minutes ?? 60);
  const classId = body.class_id?.trim();

  if (!title) return { error: "A meeting title is required." };
  if (!date || !DATE_PATTERN.test(date)) return { error: "Please choose a valid date." };
  if (!startTime || !TIME_PATTERN.test(startTime)) return { error: "Please choose a valid start time." };
  if (!Number.isFinite(duration) || duration < 10 || duration > 480) {
    return { error: "Duration must be between 10 and 480 minutes." };
  }
  if (!classId) return { error: "Please select a class for this meeting." };
  const meetingType = MEETING_TYPES.includes((body.meeting_type ?? "CLASS") as (typeof MEETING_TYPES)[number])
    ? (body.meeting_type ?? "CLASS")
    : "CLASS";

  return {
    value: {
      title,
      description: body.description?.trim() ?? "",
      date,
      startTime: startTime.slice(0, 5),
      duration,
      classId,
      meetingType,
      location: body.location?.trim() || "Google Meet",
    },
  };
}

function googleResponse(error: unknown) {
  if (error instanceof GoogleError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error("Google Meet route error:", error);
  return NextResponse.json({ error: "Something went wrong while contacting Google." }, { status: 500 });
}

async function getAccessibleClass(
  supabase: Awaited<ReturnType<typeof getSupabaseForRequest>>["supabase"],
  classId: string
) {
  const { data } = await supabase.from("classes").select("id, name, teacher_id").eq("id", classId).maybeSingle();
  return data as { id: string; name: string; teacher_id: string | null } | null;
}

type AuthorizedStaff = Exclude<StaffSession, { error: NextResponse }>;

async function hasMeetingPermission(staff: AuthorizedStaff) {
  if (staff.role === "admin") return true;
  const { data } = await staff.supabase
    .from("teacher_profiles")
    .select("permissions")
    .eq("user_id", staff.user.id)
    .maybeSingle();
  const permissions = (data?.permissions ?? {}) as Record<string, boolean>;
  return permissions.can_create_meetings !== false;
}

export async function POST(request: Request) {
  const staff = await resolveStaff(request);
  if (staff.error) return staff.error;
  if (!(await hasMeetingPermission(staff))) {
    return NextResponse.json({ error: "Managing meetings is disabled for your teacher account." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as MeetBody;
    const parsed = parseInput(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const input = parsed.value;

    const { supabase } = await getSupabaseForRequest(request);
    const klass = await getAccessibleClass(supabase, input.classId);
    if (!klass || (staff.role !== "admin" && klass.teacher_id !== staff.user.id)) {
      return NextResponse.json({ error: "Class not found, or you do not manage this class." }, { status: 404 });
    }

    const accessToken = await getValidAccessToken(staff.user.id);
    const description = [
      input.description,
      `${klass.name} · Vidwan online class`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const event = await createMeetEvent(accessToken, {
      title: input.title,
      description,
      date: input.date,
      startTime: input.startTime,
      durationMinutes: input.duration,
    });

    const { endTime } = meetingWindow(input.date, input.startTime, input.duration);

    const { data: meeting, error: insertError } = await supabase
      .from("meetings")
      .insert({
        title: input.title,
        description: input.description,
        date: input.date,
        start_time: input.startTime,
        end_time: endTime,
        meeting_type: input.meetingType,
        location: "Google Meet",
        meeting_link: event.meetLink,
        status: "UPCOMING",
        created_by: staff.user.id,
        class_id: input.classId,
        duration_minutes: input.duration,
        google_event_id: event.eventId,
        calendar_link: event.calendarLink,
      })
      .select("*")
      .single();

    if (insertError || !meeting) {
      // Roll back the Google Calendar event so nothing is left behind.
      try {
        await deleteMeetEvent(accessToken, event.eventId);
      } catch {
        // Best effort cleanup only.
      }
      console.error("Meeting insert failed after Google event creation:", insertError?.message);
      return NextResponse.json(
        { error: "Google created the meeting, but it could not be saved in Vidwan. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, meeting });
  } catch (error) {
    return googleResponse(error);
  }
}

export async function PATCH(request: Request) {
  const staff = await resolveStaff(request);
  if (staff.error) return staff.error;
  if (!(await hasMeetingPermission(staff))) {
    return NextResponse.json({ error: "Managing meetings is disabled for your teacher account." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as MeetBody;
    const meetingId = body.meeting_id?.trim();
    if (!meetingId) return NextResponse.json({ error: "A meeting is required." }, { status: 400 });

    const parsed = parseInput(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const input = parsed.value;

    const { supabase } = await getSupabaseForRequest(request);
    const { data: existing } = await supabase.from("meetings").select("*").eq("id", meetingId).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });

    const klass = await getAccessibleClass(supabase, input.classId);
    if (!klass || (staff.role !== "admin" && klass.teacher_id !== staff.user.id)) {
      return NextResponse.json({ error: "Class not found, or you do not manage this class." }, { status: 404 });
    }

    const existingClass = existing.class_id
      ? await getAccessibleClass(supabase, existing.class_id)
      : null;
    const isOwner = existing.created_by === staff.user.id;
    const managesExistingClass = existingClass?.teacher_id === staff.user.id;
    if (staff.role !== "admin" && !isOwner && !managesExistingClass) {
      return NextResponse.json({ error: "You cannot edit this meeting." }, { status: 403 });
    }

    const { endTime } = meetingWindow(input.date, input.startTime, input.duration);
    let meetLink: string | null = existing.meeting_link ?? null;
    let calendarLink: string | null = existing.calendar_link ?? null;

    if (existing.google_event_id) {
      const accessToken = await getValidAccessToken(staff.user.id);
      const description = [input.description, `${klass.name} · Vidwan online class`].filter(Boolean).join("\n\n");
      const event = await updateMeetEvent(accessToken, existing.google_event_id, {
        title: input.title,
        description,
        date: input.date,
        startTime: input.startTime,
        durationMinutes: input.duration,
      });
      meetLink = event.meetLink ?? meetLink;
      calendarLink = event.calendarLink ?? calendarLink;
    }

    const { data: meeting, error: updateError } = await supabase
      .from("meetings")
      .update({
        title: input.title,
        description: input.description,
        date: input.date,
        start_time: input.startTime,
        end_time: endTime,
        meeting_type: input.meetingType,
        location: existing.google_event_id ? "Google Meet" : input.location,
        class_id: input.classId,
        duration_minutes: input.duration,
        meeting_link: meetLink,
        calendar_link: calendarLink,
        status: "UPCOMING",
      })
      .eq("id", meetingId)
      .select("*")
      .single();

    if (updateError || !meeting) {
      return NextResponse.json({ error: "The meeting could not be updated in Vidwan." }, { status: 500 });
    }

    return NextResponse.json({ success: true, meeting });
  } catch (error) {
    return googleResponse(error);
  }
}

export async function DELETE(request: Request) {
  const staff = await resolveStaff(request);
  if (staff.error) return staff.error;
  if (!(await hasMeetingPermission(staff))) {
    return NextResponse.json({ error: "Managing meetings is disabled for your teacher account." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as MeetBody;
    const meetingId = body.meeting_id?.trim();
    const mode = body.mode === "delete" ? "delete" : "cancel";
    if (!meetingId) return NextResponse.json({ error: "A meeting is required." }, { status: 400 });

    const { supabase } = await getSupabaseForRequest(request);
    const { data: existing } = await supabase.from("meetings").select("*").eq("id", meetingId).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });

    const isOwner = existing.created_by === staff.user.id;
    if (staff.role !== "admin" && !isOwner) {
      // A class teacher may also manage a meeting attached to their class.
      let allowed = false;
      if (existing.class_id) {
        const { data: klass } = await supabase
          .from("classes")
          .select("teacher_id")
          .eq("id", existing.class_id)
          .maybeSingle();
        allowed = klass?.teacher_id === staff.user.id;
      }
      if (!allowed) return NextResponse.json({ error: "You cannot change this meeting." }, { status: 403 });
    }

    if (existing.google_event_id) {
      const accessToken = await getValidAccessToken(staff.user.id);
      await deleteMeetEvent(accessToken, existing.google_event_id);
    }

    if (mode === "cancel") {
      const { error } = await supabase
        .from("meetings")
        .update({ status: "CANCELLED" })
        .eq("id", meetingId);
      if (error) return NextResponse.json({ error: "The meeting could not be cancelled." }, { status: 500 });
      return NextResponse.json({ success: true, cancelled: true });
    }

    const { error } = await supabase.from("meetings").delete().eq("id", meetingId);
    if (error) return NextResponse.json({ error: "The meeting could not be deleted." }, { status: 500 });
    return NextResponse.json({ success: true, deleted: true });
  } catch (error) {
    return googleResponse(error);
  }
}
