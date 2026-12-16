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
import { BarChart, ProgressBar } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { formatDate, formatDateTime, formatTime, formatTimeAgo, isSafeUrl, todayISO } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Announcement, Assignment, Meeting, Submission } from "@/lib/types";

type UpcomingMeeting = Meeting;

export default function TeacherDashboardPage() {
  const { name, role, permissions } = useAppSession();
  const canCreateMeetings = role === "admin" || permissions.can_create_meetings !== false;
  const canManageClasses = role === "admin" || permissions.can_manage_classes !== false;
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [attendanceStats, setAttendanceStats] = useState({ present: 0, late: 0, absent: 0 });
  const [rosterCount, setRosterCount] = useState(0);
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

      const [meetingResult, announcementResult] = await Promise.all([
        supabase.from("meetings").select("*").order("date", { ascending: true }).order("start_time", { ascending: true }),
        supabase.from("announcements").select("*").order("created_at", { ascending: false }).limit(5),
      ]);
      setMeetings((meetingResult.data ?? []) as Meeting[]);
      setAnnouncements((announcementResult.data ?? []) as Announcement[]);
      setNow(Date.now());

      if (classIds.length === 0) {
        setAssignments([]);
        setSubmissions([]);
        setAttendanceStats({ present: 0, late: 0, absent: 0 });
        setRosterCount(0);
        return;
      }

      const [assignmentResult, rosterResult, attendanceResult] = await Promise.all([
        supabase.from("assignments").select("*").in("class_id", classIds).order("created_at", { ascending: false }),
        supabase.from("class_students").select("student_id").in("class_id", classIds),
        supabase.from("attendance").select("status").in("class_id", classIds).limit(5000),
      ]);
      if (assignmentResult.error) throw assignmentResult.error;
      const assignmentList = (assignmentResult.data ?? []) as Assignment[];
      setAssignments(assignmentList);
      setRosterCount(new Set(((rosterResult.data ?? []) as Array<{ student_id: string }>).map((row) => row.student_id)).size);
      const attRows = (attendanceResult.data ?? []) as Array<{ status: string }>;
      setAttendanceStats({
        present: attRows.filter((row) => row.status === "PRESENT").length,
        late: attRows.filter((row) => row.status === "LATE").length,
        absent: attRows.filter((row) => row.status === "ABSENT").length,
      });

      if (assignmentList.length > 0) {
        const { data: subData, error: subError } = await supabase
          .from("submissions")
          .select("id, assignment_id, student_id, status, marks, submitted_at, updated_at, graded_at, feedback, file_name, file_path, file_size, content, answers, graded_by")
          .in("assignment_id", assignmentList.map((item) => item.id))
          .order("submitted_at", { ascending: false });
        if (subError) throw subError;
        setSubmissions((subData ?? []) as Submission[]);
      } else {
        setSubmissions([]);
      }
    } catch {
      setError("Your dashboard could not be loaded. Make sure the database upgrade (supabase/2026_platform_upgrade.sql) has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);
  const assignmentMap = useMemo(() => new Map(assignments.map((item) => [item.id, item])), [assignments]);

  const pendingEvaluation = useMemo(
    () => submissions.filter((item) => item.status === "SUBMITTED"),
    [submissions]
  );
  const gradedSubmissions = useMemo(
    () => submissions.filter((item) => item.marks !== null && item.status !== "SUBMITTED"),
    [submissions]
  );

  const upcomingMeetings = useMemo(() => {
    const today = todayISO();
    return meetings
      .filter((item) => item.status === "UPCOMING" && item.date >= today)
      .sort((a, b) => `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`));
  }, [meetings]);

  const upcomingDeadlines = useMemo(
    () =>
      assignments
        .filter((item) => item.status === "PUBLISHED" && item.due_at && new Date(item.due_at).getTime() > now)
        .sort((a, b) => new Date(a.due_at as string).getTime() - new Date(b.due_at as string).getTime())
        .slice(0, 4),
    [assignments, now]
  );

  const recentSubmissions = useMemo(() => submissions.slice(0, 5), [submissions]);

  const submittedCount = submissions.length;
  const expectedTotal = useMemo(
    () =>
      assignments.reduce((sum, assignment) => {
        if (assignment.status !== "PUBLISHED") return sum;
        const klass = classes.find((item) => item.id === assignment.class_id);
        return sum + (klass?.student_count ?? 0);
      }, 0),
    [assignments, classes]
  );

  const completionPct = expectedTotal > 0 ? Math.min(100, Math.round((submittedCount / expectedTotal) * 100)) : 0;
  const totalAttendance = attendanceStats.present + attendanceStats.late + attendanceStats.absent;
  const attendancePct = totalAttendance > 0 ? Math.round(((attendanceStats.present + attendanceStats.late) / totalAttendance) * 100) : null;

  const classCompletionChart = useMemo(
    () =>
      classes.slice(0, 8).map((klass) => {
        const classAssignments = assignments.filter((item) => item.class_id === klass.id && item.status === "PUBLISHED");
        const classAssignmentIds = new Set(classAssignments.map((item) => item.id));
        const expected = classAssignments.length * (klass.student_count ?? 0);
        const received = submissions.filter((item) => classAssignmentIds.has(item.assignment_id)).length;
        return {
          label: klass.name.length > 9 ? `${klass.name.slice(0, 8)}…` : klass.name,
          value: expected > 0 ? Math.min(100, Math.round((received / expected) * 100)) : 0,
        };
      }),
    [classes, assignments, submissions]
  );

  const gradedByClass = useMemo(() => {
    const totals = new Map<string, { sum: number; count: number }>();
    gradedSubmissions.forEach((submission) => {
      const assignment = assignmentMap.get(submission.assignment_id);
      if (!assignment || !assignment.max_marks || submission.marks === null) return;
      const pct = (Number(submission.marks) / Number(assignment.max_marks)) * 100;
      const current = totals.get(assignment.class_id) ?? { sum: 0, count: 0 };
      current.sum += pct;
      current.count += 1;
      totals.set(assignment.class_id, current);
    });
    return totals;
  }, [gradedSubmissions, assignmentMap]);

  const greetingName = (name ?? "").trim().split(/\s+/)[0] || "Teacher";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <AppShell role="teacher">
      <div className="space-y-6">
        <PageHeader
          eyebrow={formatDate(new Date().toISOString())}
          title={`${greeting}, ${greetingName}`}
          description="Your teaching workspace — classes, submissions to evaluate and upcoming online sessions."
          actions={
            <>
              <Link href="/teacher/assignments" className="btn btn-secondary">
                <Icon name="clipboard" size={15} /> New assignment
              </Link>
              {canCreateMeetings && (
                <Link href="/teacher/meetings" className="btn btn-primary">
                  <Icon name="video" size={15} /> Create Google Meet
                </Link>
              )}
            </>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        {loading ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <LoadingCard key={item} lines={1} />)}</div>
            <div className="grid gap-4 lg:grid-cols-2"><LoadingCard lines={5} /><LoadingCard lines={5} /></div>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Classes managed"
                value={classes.filter((item) => !item.is_archived).length}
                hint={`${classes.length} total · ${rosterCount} student${rosterCount === 1 ? "" : "s"}`}
                icon="cap"
                tone="accent"
              />
              <StatCard
                label="Pending evaluation"
                value={pendingEvaluation.length}
                hint={`${gradedSubmissions.length} graded so far`}
                icon="award"
                tone={pendingEvaluation.length > 0 ? "warning" : "success"}
              />
              <StatCard
                label="Upcoming online classes"
                value={upcomingMeetings.length}
                hint={upcomingMeetings[0] ? `Next: ${formatDate(upcomingMeetings[0].date)} at ${formatTime(upcomingMeetings[0].start_time)}` : "No sessions scheduled"}
                icon="video"
              />
              <StatCard
                label="Attendance"
                value={attendancePct !== null ? `${attendancePct}%` : "—"}
                hint={totalAttendance > 0 ? `${attendanceStats.present} present · ${attendanceStats.late} late · ${attendanceStats.absent} absent` : "No attendance marked yet"}
                icon="checkSquare"
                tone={(attendancePct ?? 100) >= 75 ? "success" : "warning"}
              />
            </div>

            {classes.length === 0 ? (
              <EmptyState
                icon="cap"
                title="Create your first class"
                text="Classes are the home for your students, materials, assignments, attendance and Google Meet sessions."
                action={canManageClasses ? <Link href="/teacher/classes" className="btn btn-primary"><Icon name="plus" size={15} /> Create a class</Link> : undefined}
              />
            ) : (
              <>
                <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
                  <section className="app-card p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="app-section-title">Upcoming online classes</h2>
                        <p className="mt-1 text-xs text-[var(--app-muted)]">Google Meet sessions your students can see.</p>
                      </div>
                      <Link href="/teacher/meetings" className="text-xs text-[#9dc0ff] hover:text-white">Manage</Link>
                    </div>
                    {upcomingMeetings.length === 0 ? (
                      <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                        No upcoming sessions. Create a Google Meet from the Meetings page.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        {upcomingMeetings.slice(0, 4).map((meeting: UpcomingMeeting) => (
                          <div key={meeting.id} className="flex flex-col gap-2 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="truncate text-sm font-medium text-[var(--app-text)]">{meeting.title}</p>
                                {meeting.meeting_link && <Badge tone="info">Google Meet</Badge>}
                              </div>
                              <p className="mt-1 text-xs text-[var(--app-muted)]">
                                {formatDate(meeting.date)} · {formatTime(meeting.start_time)}
                                {meeting.class_id && classMap.get(meeting.class_id) ? ` · ${classMap.get(meeting.class_id)?.name}` : " · All students"}
                              </p>
                            </div>
                            {meeting.meeting_link && isSafeUrl(meeting.meeting_link) && (
                              <a href={meeting.meeting_link} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm shrink-0">Open Meet</a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="app-card p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="app-section-title">Recent submissions</h2>
                        <p className="mt-1 text-xs text-[var(--app-muted)]">Latest work handed in by your students.</p>
                      </div>
                      <Link href="/teacher/assignments" className="text-xs text-[#9dc0ff] hover:text-white">Evaluate</Link>
                    </div>
                    {recentSubmissions.length === 0 ? (
                      <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                        No submissions yet. Create an assignment to start collecting work.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        {recentSubmissions.map((submission) => {
                          const assignment = assignmentMap.get(submission.assignment_id);
                          return (
                            <Link
                              key={submission.id}
                              href={`/teacher/assignments/${submission.assignment_id}`}
                              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5 transition hover:border-[var(--app-line-strong)]"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge tone={submission.status === "SUBMITTED" ? "warning" : submission.status === "GRADED" ? "success" : "info"}>
                                    {submission.status === "SUBMITTED" ? "Needs grading" : submission.status === "GRADED" ? "Graded" : "Returned"}
                                  </Badge>
                                </div>
                                <p className="mt-1.5 truncate text-sm font-medium text-[var(--app-text)]">{assignment?.title ?? "Assignment"}</p>
                                <p className="mt-0.5 text-xs text-[var(--app-muted)]">
                                  {assignment ? classMap.get(assignment.class_id)?.name ?? "Class" : ""} · {formatTimeAgo(submission.submitted_at)}
                                </p>
                              </div>
                              <Icon name="chevronRight" size={16} className="shrink-0 text-[var(--app-faint)]" />
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                <div className="grid gap-5 xl:grid-cols-3">
                  <section className="app-card p-5">
                    <h2 className="app-section-title">Assignment completion</h2>
                    <p className="mt-1 text-xs text-[var(--app-muted)]">
                      Submissions received as a share of expected work ({completionPct}% overall).
                    </p>
                    <div className="mt-4">
                      <BarChart data={classCompletionChart} formatValue={(value) => `${value}%`} height={150} />
                    </div>
                  </section>

                  <section className="app-card p-5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="app-section-title">Upcoming deadlines</h2>
                    </div>
                    {upcomingDeadlines.length === 0 ? (
                      <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                        No upcoming deadlines.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        {upcomingDeadlines.map((assignment) => (
                          <Link
                            key={assignment.id}
                            href={`/teacher/assignments/${assignment.id}`}
                            className="block rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5 transition hover:border-[var(--app-line-strong)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-sm font-medium text-[var(--app-text)]">{assignment.title}</p>
                              <Badge tone={assignment.type === "QUIZ" ? "warning" : assignment.type === "TEST" ? "danger" : "info"}>{assignment.type}</Badge>
                            </div>
                            <p className="mt-1 text-xs text-[var(--app-muted)]">
                              {classMap.get(assignment.class_id)?.name ?? "Class"} · Due {formatDateTime(assignment.due_at)}
                            </p>
                          </Link>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="app-card p-5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="app-section-title">Class performance</h2>
                      <Link href="/teacher/performance" className="text-xs text-[#9dc0ff] hover:text-white">Insights</Link>
                    </div>
                    {classes.length === 0 ? null : (
                      <div className="mt-4 space-y-3">
                        {classes.slice(0, 5).map((klass) => {
                          const stat = gradedByClass.get(klass.id);
                          const avg = stat && stat.count > 0 ? stat.sum / stat.count : null;
                          return (
                            <div key={klass.id}>
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate text-[var(--app-muted)]">{klass.name}{klass.section ? ` · ${klass.section}` : ""}</span>
                                <span className="font-medium text-[var(--app-text)]">{avg !== null ? `${Math.round(avg)}%` : "No grades"}</span>
                              </div>
                              <ProgressBar value={avg ?? 0} className="mt-1.5" tone={(avg ?? 0) >= 70 ? "success" : (avg ?? 0) >= 40 ? "accent" : "warning"} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                <section className="app-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="app-section-title">Important announcements</h2>
                    <Link href="/teacher/announcements" className="text-xs text-[#9dc0ff] hover:text-white">Manage</Link>
                  </div>
                  {announcements.length === 0 ? (
                    <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                      No announcements yet. Publish one to reach a class or all students.
                    </p>
                  ) : (
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {announcements.map((item) => (
                        <article key={item.id} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-medium text-[var(--app-text)]">{item.title}</p>
                            <Badge tone={item.is_published ? "success" : "neutral"}>{item.is_published ? "Published" : "Draft"}</Badge>
                            {item.class_id && classMap.get(item.class_id) && <Badge>{classMap.get(item.class_id)?.name}</Badge>}
                          </div>
                          <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap text-xs leading-5 text-[var(--app-muted)]">{item.message}</p>
                          <p className="mt-2 text-[11px] text-[var(--app-faint)]">{formatTimeAgo(item.created_at)}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
