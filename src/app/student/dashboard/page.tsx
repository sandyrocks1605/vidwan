"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

import AppShell, { useAppSession } from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  Badge,
  EmptyState,
  InlineAlert,
  LoadingCard,
  PageHeader,
  StatCard,
} from "@/components/ui/ui";
import { LineChart, ProgressBar, Ring } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { formatDate, formatDateTime, formatTime, formatTimeAgo, isSafeUrl, todayISO } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import {
  computeStudentMetrics,
  gradeLabel,
  type PerfAssignment,
  type PerfAttendance,
} from "@/lib/performance";
import type { Announcement, Meeting, NotificationRow, Resource, StudentProfile, Submission } from "@/lib/types";

type AssignmentWithSub = PerfAssignment & {
  description?: string;
  submission: Submission | null;
  status: "PENDING" | "OVERDUE" | "SUBMITTED" | "GRADED" | "RETURNED";
};

export default function StudentDashboardPage() {
  const { userId } = useAppSession();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [assignments, setAssignments] = useState<PerfAssignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [attendance, setAttendance] = useState<PerfAttendance[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const classList = await fetchClasses(supabase);
      setClasses(classList);
      const classIds = classList.map((item) => item.id);

      const [profileResult, resourceResult, announcementResult, meetingResult, attendanceResult, notificationResult] = await Promise.all([
        supabase.from("student_profiles").select("*").eq("user_id", userId).maybeSingle(),
        supabase.from("resources").select("*").order("publish_at", { ascending: false }).limit(6),
        supabase.from("announcements").select("*").eq("is_published", true).order("created_at", { ascending: false }).limit(6),
        supabase.from("meetings").select("*").order("date", { ascending: true }).order("start_time", { ascending: true }),
        supabase.from("attendance").select("student_id, class_id, date, status").eq("student_id", userId).order("date", { ascending: false }),
        supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(8),
      ]);
      setProfile((profileResult.data as StudentProfile | null) ?? null);
      const now = Date.now();
      setResources(((resourceResult.data ?? []) as Resource[]).filter((item) => new Date(item.publish_at).getTime() <= now).slice(0, 4));
      setAnnouncements(
        ((announcementResult.data ?? []) as Announcement[])
          .filter((item) => new Date(item.publish_at).getTime() <= now && (item.class_id === null || classIds.includes(item.class_id)))
          .slice(0, 4)
      );
      setMeetings((meetingResult.data ?? []) as Meeting[]);
      setAttendance((attendanceResult.data ?? []) as PerfAttendance[]);
      setNotifications((notificationResult.data ?? []) as NotificationRow[]);
      setNow(Date.now());

      if (classIds.length > 0) {
        const [assignmentResult, submissionResult] = await Promise.all([
          supabase
            .from("assignments")
            .select("id, title, class_id, max_marks, due_at, type, created_at, description")
            .in("class_id", classIds)
            .eq("status", "PUBLISHED")
            .order("due_at", { ascending: true, nullsFirst: false }),
          supabase.from("submissions").select("*").eq("student_id", userId).order("updated_at", { ascending: false }),
        ]);
        if (assignmentResult.error) throw assignmentResult.error;
        if (submissionResult.error) throw submissionResult.error;
        setAssignments((assignmentResult.data ?? []) as PerfAssignment[]);
        setSubmissions((submissionResult.data ?? []) as Submission[]);
      } else {
        setAssignments([]);
        setSubmissions([]);
      }
    } catch {
      setError("Your dashboard could not be loaded. Please refresh the page or try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const metrics = useMemo(
    () => computeStudentMetrics(userId, assignments, submissions, attendance),
    [userId, assignments, submissions, attendance]
  );

  const assignmentRows: AssignmentWithSub[] = useMemo(() => {
    const subMap = new Map(submissions.map((item) => [item.assignment_id, item]));
    return assignments.map((assignment) => {
      const submission = subMap.get(assignment.id) ?? null;
      let status: AssignmentWithSub["status"] = "PENDING";
      if (submission) status = submission.status === "SUBMITTED" ? "SUBMITTED" : submission.status;
      else if (assignment.due_at && new Date(assignment.due_at).getTime() < now) status = "OVERDUE";
      return { ...assignment, submission, status };
    });
  }, [assignments, submissions, now]);

  const pending = assignmentRows.filter((row) => row.status === "PENDING" || row.status === "OVERDUE");
  const gradedCount = assignmentRows.filter((row) => row.status === "GRADED" || row.status === "RETURNED").length;

  const upcomingMeetings = useMemo(() => {
    const startOfToday = todayISO();
    return meetings
      .filter((item) => item.status === "UPCOMING" && item.date >= startOfToday)
      .sort((a, b) => `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`));
  }, [meetings]);

  const nextMeeting = upcomingMeetings[0] ?? null;

  const subjectProgress = useMemo(
    () =>
      classes.map((klass) => {
        const classAssignments = assignments.filter((item) => item.class_id === klass.id);
        const classAttendance = attendance.filter((row) => row.class_id === klass.id);
        return { klass, metrics: computeStudentMetrics(userId, classAssignments, submissions, classAttendance) };
      }),
    [classes, assignments, submissions, attendance, userId]
  );

  const unreadNotifications = notifications.filter((item) => !item.read_at);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = (profile?.full_name ?? "").trim().split(/\s+/)[0] || "there";

  const statusMeta = (row: AssignmentWithSub) => {
    if (row.status === "PENDING") return { label: "To do", tone: "warning" as const };
    if (row.status === "OVERDUE") return { label: "Overdue", tone: "danger" as const };
    if (row.status === "SUBMITTED") return { label: "Submitted", tone: "info" as const };
    if (row.status === "GRADED") return { label: "Graded", tone: "success" as const };
    return { label: "Feedback returned", tone: "neutral" as const };
  };

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow={formatDate(new Date().toISOString())}
          title={`${greeting}, ${firstName}`}
          description="Here is what is happening in your classes today."
          actions={
            <Link href="/student/assignments" className="btn btn-primary">
              <Icon name="clipboard" size={15} /> My assignments
            </Link>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        {loading ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((item) => <LoadingCard key={item} lines={1} />)}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <LoadingCard lines={5} />
              <LoadingCard lines={5} />
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Attendance"
                value={metrics.attendancePct !== null ? `${Math.round(metrics.attendancePct)}%` : "—"}
                hint={metrics.attendanceRecords > 0 ? `${metrics.presentCount} present · ${metrics.lateCount} late · ${metrics.absentCount} absent` : "No attendance recorded yet"}
                icon="checkSquare"
                tone={(metrics.attendancePct ?? 100) >= 75 ? "success" : "warning"}
              />
              <StatCard
                label="Pending work"
                value={pending.length}
                hint={`${assignmentRows.length} assignment${assignmentRows.length === 1 ? "" : "s"} in total`}
                icon="clipboard"
                tone={pending.length > 0 ? "warning" : "success"}
              />
              <StatCard
                label="Upcoming online classes"
                value={upcomingMeetings.length}
                hint={nextMeeting ? `Next: ${nextMeeting.date} at ${formatTime(nextMeeting.start_time)}` : "Nothing scheduled yet"}
                icon="video"
                tone="accent"
              />
              <StatCard
                label="Average score"
                value={metrics.averageScore !== null ? `${Math.round(metrics.averageScore)}%` : "—"}
                hint={metrics.averageScore !== null ? `Grade ${gradeLabel(metrics.averageScore)} · ${gradedCount} graded` : "No graded work yet"}
                icon="award"
                tone="success"
              />
            </div>

            {nextMeeting && (
              <section className="app-card relative overflow-hidden p-5 sm:p-6">
                <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#3b82f6]/15 blur-3xl" />
                <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-4">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#7aa7ff]/10 text-[#9dc0ff]">
                      <Icon name="video" size={22} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9dc0ff]">Next online class</p>
                      <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-[var(--app-text)]">{nextMeeting.title}</h2>
                      <p className="mt-1 text-sm text-[var(--app-muted)]">
                        {formatDate(nextMeeting.date)} · {formatTime(nextMeeting.start_time)}
                        {nextMeeting.end_time ? ` – ${formatTime(nextMeeting.end_time)}` : ` · ${nextMeeting.duration_minutes} min`}
                        {nextMeeting.class_id && classMap.get(nextMeeting.class_id) ? ` · ${classMap.get(nextMeeting.class_id)?.name}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {nextMeeting.meeting_link && isSafeUrl(nextMeeting.meeting_link) ? (
                      <a href={nextMeeting.meeting_link} target="_blank" rel="noreferrer" className="btn btn-primary">
                        <Icon name="video" size={15} /> Join meeting
                      </a>
                    ) : (
                      <span className="rounded-lg border border-[var(--app-line)] px-3 py-2 text-xs text-[var(--app-muted)]">Join link will be added by your teacher</span>
                    )}
                    <Link href="/student/meetings" className="btn btn-secondary">All meetings</Link>
                  </div>
                </div>
              </section>
            )}

            <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
              <div className="space-y-5">
                <section className="app-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="app-section-title">Upcoming deadlines</h2>
                      <p className="mt-1 text-xs text-[var(--app-muted)]">Assignments that still need your attention.</p>
                    </div>
                    <Link href="/student/assignments" className="text-xs text-[#9dc0ff] hover:text-white">View all</Link>
                  </div>
                  {pending.length === 0 ? (
                    <div className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--app-line)] px-4 py-8 text-center">
                      <Icon name="checkCircle" size={22} className="text-emerald-300" />
                      <p className="text-sm font-medium text-[var(--app-text)]">You are all caught up</p>
                      <p className="text-xs text-[var(--app-faint)]">No pending assignments right now.</p>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {pending.slice(0, 4).map((row) => {
                        const meta = statusMeta(row);
                        return (
                          <Link
                            key={row.id}
                            href={`/student/assignments/${row.id}`}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5 transition hover:border-[var(--app-line-strong)]"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone={meta.tone}>{meta.label}</Badge>
                                <Badge tone={row.type === "QUIZ" ? "warning" : row.type === "TEST" ? "danger" : "info"}>{row.type}</Badge>
                              </div>
                              <p className="mt-1.5 truncate text-sm font-medium text-[var(--app-text)]">{row.title}</p>
                              <p className="mt-0.5 text-xs text-[var(--app-muted)]">
                                {classMap.get(row.class_id)?.name ?? "Class"} · {row.due_at ? `Due ${formatDateTime(row.due_at)}` : "No deadline"}
                              </p>
                            </div>
                            <Icon name="chevronRight" size={16} className="shrink-0 text-[var(--app-faint)]" />
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="app-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="app-section-title">My classes</h2>
                      <p className="mt-1 text-xs text-[var(--app-muted)]">Your progress in each class.</p>
                    </div>
                    <Link href="/student/progress" className="text-xs text-[#9dc0ff] hover:text-white">Full progress</Link>
                  </div>
                  {subjectProgress.length === 0 ? (
                    <div className="mt-4">
                      <EmptyState icon="cap" title="No classes yet" text="Your teacher will add you to a class soon." />
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {subjectProgress.map(({ klass, metrics: subject }) => (
                        <div key={klass.id} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[var(--app-text)]">{klass.name}{klass.section ? ` · ${klass.section}` : ""}</p>
                              <p className="mt-0.5 text-xs text-[var(--app-faint)]">{klass.subject_name || "General"} · {klass.teacher_name || "Teacher"}</p>
                            </div>
                            <Badge tone={subject.averageScore === null ? "neutral" : (subject.averageScore ?? 0) >= 70 ? "success" : (subject.averageScore ?? 0) >= 40 ? "info" : "warning"}>
                              {subject.averageScore !== null ? `${Math.round(subject.averageScore)}%` : "No grades"}
                            </Badge>
                          </div>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <div>
                              <div className="flex justify-between text-[11px] text-[var(--app-faint)]"><span>Score</span><span>{subject.averageScore !== null ? `${Math.round(subject.averageScore)}%` : "—"}</span></div>
                              <ProgressBar value={subject.averageScore ?? 0} className="mt-1" tone={(subject.averageScore ?? 0) >= 70 ? "success" : "accent"} />
                            </div>
                            <div>
                              <div className="flex justify-between text-[11px] text-[var(--app-faint)]"><span>Completion</span><span>{subject.submittedCount}/{subject.totalAssignments}</span></div>
                              <ProgressBar value={subject.completionPct} className="mt-1" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {metrics.series.length > 1 && (
                  <section className="app-card p-5">
                    <h2 className="app-section-title">Your progress over time</h2>
                    <p className="mt-1 text-xs text-[var(--app-muted)]">Percentage on graded work, oldest to newest.</p>
                    <div className="mt-4">
                      <LineChart points={metrics.series} max={100} formatValue={(value) => `${value}%`} height={150} />
                    </div>
                  </section>
                )}
              </div>

              <div className="space-y-5">
                <section className="app-card flex flex-col items-center p-5">
                  <div className="flex w-full items-center justify-between gap-3">
                    <h2 className="app-section-title">Academic snapshot</h2>
                    <Link href="/student/progress" className="text-xs text-[#9dc0ff] hover:text-white">Details</Link>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-7">
                    <Ring value={metrics.averageScore ?? 0} label="Average" size={88} tone={(metrics.averageScore ?? 0) >= 70 ? "success" : "accent"} />
                    <Ring value={metrics.attendancePct ?? 0} label="Attendance" size={88} tone={(metrics.attendancePct ?? 0) >= 75 ? "success" : "warning"} />
                    <Ring value={metrics.completionPct} label="Completion" size={88} />
                  </div>
                </section>

                <section className="app-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="app-section-title">Recent materials</h2>
                    <Link href="/student/materials" className="text-xs text-[#9dc0ff] hover:text-white">Library</Link>
                  </div>
                  {resources.length === 0 ? (
                    <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                      New study materials from your teachers will appear here.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {resources.map((item) => (
                        <Link
                          key={item.id}
                          href="/student/materials"
                          className="flex items-center gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5 transition hover:border-[var(--app-line-strong)]"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.04] text-[#9dc0ff]">
                            <Icon name={item.type === "LINK" ? "link" : item.type === "SLIDES" ? "layers" : "file"} size={16} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-[var(--app-text)]">{item.title}</p>
                            <p className="mt-0.5 truncate text-xs text-[var(--app-faint)]">
                              {item.type}{item.chapter ? ` · ${item.chapter}` : ""} · {classMap.get(item.class_id)?.name ?? "Class"} · {formatTimeAgo(item.publish_at)}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                <section className="app-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="app-section-title">Announcements</h2>
                    <Link href="/student/notifications" className="text-xs text-[#9dc0ff] hover:text-white">
                      {unreadNotifications.length > 0 ? `${unreadNotifications.length} new` : "Notifications"}
                    </Link>
                  </div>
                  {announcements.length === 0 ? (
                    <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                      There are no announcements right now.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {announcements.map((item) => (
                        <article key={item.id} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-medium text-[var(--app-text)]">{item.title}</p>
                            {item.class_id && classMap.get(item.class_id) && <Badge>{classMap.get(item.class_id)?.name}</Badge>}
                          </div>
                          <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-xs leading-5 text-[var(--app-muted)]">{item.message}</p>
                          <p className="mt-2 text-[11px] text-[var(--app-faint)]">{formatTimeAgo(item.created_at)}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
