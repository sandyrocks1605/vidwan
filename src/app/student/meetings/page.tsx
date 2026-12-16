"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import AppShell from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import { Badge, EmptyState, InlineAlert, LoadingCard, PageHeader, StatCard } from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatDate, formatTime, isSafeUrl, todayISO } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Meeting } from "@/lib/types";

type MeetingWithHost = Meeting & { teacher_name?: string | null };

function meetingStart(meeting: Meeting) {
  return new Date(`${meeting.date}T${meeting.start_time || "00:00"}:00`);
}

export default function StudentMeetingsPage() {
  const [meetings, setMeetings] = useState<MeetingWithHost[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [meetingResult, classList] = await Promise.all([
        supabase.from("meetings").select("*").order("date", { ascending: true }).order("start_time", { ascending: true }),
        fetchClasses(supabase),
      ]);
      if (meetingResult.error) throw meetingResult.error;
      const baseMeetings = (meetingResult.data ?? []) as Meeting[];
      const teacherIds = Array.from(new Set(baseMeetings.map((item) => item.created_by).filter(Boolean)));
      let names = new Map<string, string>();
      if (teacherIds.length > 0) {
        const { data: teacherData } = await supabase.from("teacher_profiles").select("user_id, name").in("user_id", teacherIds);
        names = new Map(((teacherData ?? []) as Array<{ user_id: string; name: string }>).map((row) => [row.user_id, row.name]));
      }
      setMeetings(baseMeetings.map((item) => ({ ...item, teacher_name: names.get(item.created_by) ?? null })));
      setClasses(classList);
      setNow(Date.now());
    } catch {
      setError("Your online classes could not be loaded. Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const upcoming = useMemo(
    () =>
      meetings
        .filter((item) => item.status === "UPCOMING" && meetingStart(item).getTime() + (item.duration_minutes || 60) * 60000 >= now)
        .sort((a, b) => meetingStart(a).getTime() - meetingStart(b).getTime()),
    [meetings, now]
  );
  const past = useMemo(
    () =>
      meetings
        .filter((item) => item.status !== "UPCOMING" || meetingStart(item).getTime() + (item.duration_minutes || 60) * 60000 < now)
        .sort((a, b) => meetingStart(b).getTime() - meetingStart(a).getTime()),
    [meetings, now]
  );
  const list = tab === "upcoming" ? upcoming : past;
  const todayCount = upcoming.filter((item) => item.date === todayISO()).length;

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Online classes"
          title="Meetings"
          description="Join live Google Meet sessions with your teachers. Links are added by your teacher and update automatically."
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Upcoming meetings" value={upcoming.length} icon="video" tone="accent" />
          <StatCard label="Today" value={todayCount} icon="calendar" tone={todayCount > 0 ? "success" : "default"} />
          <StatCard label="Past meetings" value={past.length} icon="clock" />
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1 sm:w-fit">
          {(["upcoming", "past"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setTab(option)}
              className={`flex-1 rounded-lg px-4 py-1.5 text-xs font-medium capitalize transition sm:flex-none ${
                tab === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"
              }`}
            >
              {option} ({option === "upcoming" ? upcoming.length : past.length})
            </button>
          ))}
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((item) => <LoadingCard key={item} lines={3} />)}</div>
        ) : list.length === 0 ? (
          <EmptyState
            icon="video"
            title={tab === "upcoming" ? "No upcoming online classes" : "No past meetings yet"}
            text={tab === "upcoming" ? "When a teacher schedules a Google Meet for your class, it will appear here with a join button." : "Completed and cancelled meetings will be listed here."}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {list.map((meeting) => {
              const start = meetingStart(meeting);
              const joinable = meeting.status === "UPCOMING" && start.getTime() + (meeting.duration_minutes || 60) * 60000 >= now;
              const live = joinable && start.getTime() <= now;
              const klass = meeting.class_id ? classMap.get(meeting.class_id) : null;
              return (
                <article key={meeting.id} className="app-card app-card-hover flex flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={meeting.status === "CANCELLED" ? "danger" : meeting.status === "COMPLETED" ? "neutral" : live ? "success" : "info"}>
                          {meeting.status === "CANCELLED" ? "Cancelled" : meeting.status === "COMPLETED" ? "Completed" : live ? "Live now" : "Upcoming"}
                        </Badge>
                        <Badge>{meeting.meeting_type}</Badge>
                        {klass && <Badge>{klass.name}{klass.section ? ` · ${klass.section}` : ""}</Badge>}
                      </div>
                      <h3 className="mt-2.5 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)] sm:text-lg">{meeting.title}</h3>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7aa7ff]/10 text-[#9dc0ff]">
                      <Icon name="video" size={18} />
                    </span>
                  </div>

                  {meeting.description && <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">{meeting.description}</p>}

                  <div className="mt-4 space-y-1.5 text-xs text-[var(--app-muted)]">
                    <p className="flex items-center gap-2">
                      <Icon name="calendar" size={14} className="text-[var(--app-faint)]" />
                      {formatDate(meeting.date)} · {formatTime(meeting.start_time)}
                      {meeting.end_time ? ` – ${formatTime(meeting.end_time)}` : ` · ${meeting.duration_minutes} min`}
                    </p>
                    <p className="flex items-center gap-2">
                      <Icon name="user" size={14} className="text-[var(--app-faint)]" />
                      {meeting.teacher_name || "Your teacher"}
                    </p>
                    {meeting.location && (
                      <p className="flex items-center gap-2">
                        <Icon name="map" size={14} className="text-[var(--app-faint)]" />
                        {meeting.location}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--app-line)] pt-4">
                    {joinable && meeting.meeting_link && isSafeUrl(meeting.meeting_link) ? (
                      <a href={meeting.meeting_link} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                        <Icon name="video" size={14} /> Join meeting
                      </a>
                    ) : meeting.status === "UPCOMING" && joinable ? (
                      <span className="text-xs text-[var(--app-faint)]">Join link will be added by your teacher.</span>
                    ) : meeting.meeting_link && isSafeUrl(meeting.meeting_link) && meeting.status === "UPCOMING" ? (
                      <a href={meeting.meeting_link} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                        <Icon name="external" size={14} /> Open link
                      </a>
                    ) : null}
                    {meeting.status === "UPCOMING" && joinable && (
                      <span className="text-[11px] text-[var(--app-faint)]">You will get a notification before it starts.</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
