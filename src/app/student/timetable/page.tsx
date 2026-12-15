"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

import AppShell from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import { Badge, EmptyState, InlineAlert, LoadingCard, PageHeader } from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatTime, isSafeUrl, todayISO, WEEKDAYS } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Meeting, TimetableSlot } from "@/lib/types";

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function istWeekdayFromDate(date: string) {
  const parsed = new Date(`${date}T12:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return null;
  const short = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" }).format(parsed);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(short);
}

export default function StudentTimetablePage() {
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [day, setDay] = useState<number>(() => istWeekdayFromDate(todayISO()) ?? new Date().getDay());

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [classList, slotResult, meetingResult] = await Promise.all([
        fetchClasses(supabase),
        supabase.from("timetable_slots").select("*").order("start_time", { ascending: true }),
        supabase.from("meetings").select("*").neq("status", "CANCELLED").order("date", { ascending: true }),
      ]);
      if (slotResult.error) throw slotResult.error;
      if (meetingResult.error) throw meetingResult.error;
      setClasses(classList);
      setSlots((slotResult.data ?? []) as TimetableSlot[]);
      setMeetings((meetingResult.data ?? []) as Meeting[]);
    } catch {
      setError("Your timetable could not be loaded. Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const daySlots = useMemo(
    () => slots.filter((slot) => Number(slot.day_of_week) === day),
    [slots, day]
  );
  const dayMeetings = useMemo(
    () =>
      meetings
        .filter((meeting) => istWeekdayFromDate(meeting.date) === day && meeting.date >= todayISO())
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [meetings, day]
  );

  const upcomingMeetings = useMemo(
    () =>
      meetings
        .filter((meeting) => meeting.date >= todayISO() && meeting.status === "UPCOMING")
        .sort((a, b) => `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`))
        .slice(0, 6),
    [meetings]
  );

  const weekCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    DAY_ORDER.forEach((value) => {
      counts[value] =
        slots.filter((slot) => Number(slot.day_of_week) === value).length +
        meetings.filter((meeting) => istWeekdayFromDate(meeting.date) === value && meeting.date >= todayISO()).length;
    });
    return counts;
  }, [slots, meetings]);

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Schedule"
          title="Timetable"
          description="Your weekly classes, room details and online sessions."
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        {loading ? (
          <div className="space-y-3">{[0, 1].map((item) => <LoadingCard key={item} lines={4} />)}</div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1.5 rounded-2xl border border-[var(--app-line)] bg-white/[0.02] p-2 sm:gap-2 sm:p-3">
              {DAY_ORDER.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setDay(value)}
                  className={`rounded-xl px-1 py-2.5 text-center transition sm:py-3 ${
                    day === value
                      ? "bg-white/[0.10] text-white ring-1 ring-white/15"
                      : "text-[var(--app-muted)] hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] sm:text-xs">{WEEKDAYS[value].slice(0, 3)}</span>
                  <span className="mt-1 block text-[10px] text-[var(--app-faint)]">{weekCounts[value]} {weekCounts[value] === 1 ? "class" : "classes"}</span>
                </button>
              ))}
            </div>

            <section className="app-card p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="app-section-title">{WEEKDAYS[day]} schedule</h2>
                <Badge>{daySlots.length + dayMeetings.length} sessions</Badge>
              </div>

              {daySlots.length === 0 && dayMeetings.length === 0 ? (
                <div className="mt-6">
                  <EmptyState icon="calendar" title="No classes on this day" text="Use the day tabs above to look at the rest of your week." />
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {daySlots.map((slot) => {
                    const klass = slot.class_id ? classMap.get(slot.class_id) : null;
                    return (
                      <div key={slot.id} className="flex flex-col gap-2 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4 sm:flex-row sm:items-center sm:gap-5">
                        <div className="w-28 shrink-0 text-sm font-medium text-[var(--app-text)]">
                          {formatTime(slot.start_time)}
                          <span className="block text-[11px] font-normal text-[var(--app-faint)]">to {formatTime(slot.end_time)}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--app-text)]">{slot.title}</p>
                          <p className="mt-0.5 text-xs text-[var(--app-muted)]">
                            {klass ? `${klass.name}${klass.section ? ` · ${klass.section}` : ""}` : "General class"}
                            {slot.location ? ` · ${slot.location}` : ""}
                          </p>
                        </div>
                        {slot.meeting_link && isSafeUrl(slot.meeting_link) && (
                          <a href={slot.meeting_link} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm shrink-0">
                            <Icon name="video" size={14} /> Join online
                          </a>
                        )}
                      </div>
                    );
                  })}

                  {dayMeetings.map((meeting) => (
                    <div key={meeting.id} className="flex flex-col gap-2 rounded-xl border border-[#7aa7ff]/25 bg-[#7aa7ff]/[0.05] p-4 sm:flex-row sm:items-center sm:gap-5">
                      <div className="w-28 shrink-0 text-sm font-medium text-[var(--app-text)]">
                        {formatTime(meeting.start_time)}
                        <span className="block text-[11px] font-normal text-[var(--app-faint)]">
                          {meeting.end_time ? `to ${formatTime(meeting.end_time)}` : `${meeting.duration_minutes} min`}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-medium text-[var(--app-text)]">{meeting.title}</p>
                          <Badge tone="info">Google Meet</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--app-muted)]">
                          {meeting.date}{meeting.class_id && classMap.get(meeting.class_id) ? ` · ${classMap.get(meeting.class_id)?.name}` : ""}
                          {meeting.location ? ` · ${meeting.location}` : ""}
                        </p>
                      </div>
                      {meeting.meeting_link && isSafeUrl(meeting.meeting_link) && (
                        <a href={meeting.meeting_link} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm shrink-0">
                          <Icon name="video" size={14} /> Join meeting
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="app-card p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="app-section-title">Upcoming online classes</h2>
                <Link href="/student/meetings" className="text-xs text-[#9dc0ff] hover:text-white">View all</Link>
              </div>
              {upcomingMeetings.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                  No online classes are scheduled yet. They will show here when your teacher creates a Google Meet.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {upcomingMeetings.map((meeting) => (
                    <div key={meeting.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--app-text)]">{meeting.title}</p>
                        <p className="mt-0.5 text-xs text-[var(--app-muted)]">
                          {meeting.date} · {formatTime(meeting.start_time)}
                          {meeting.class_id && classMap.get(meeting.class_id) ? ` · ${classMap.get(meeting.class_id)?.name}` : ""}
                        </p>
                      </div>
                      {meeting.meeting_link && isSafeUrl(meeting.meeting_link) && (
                        <a href={meeting.meeting_link} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm shrink-0">Join</a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
