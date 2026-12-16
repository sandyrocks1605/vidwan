"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

import AppShell from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  Badge,
  EmptyState,
  InlineAlert,
  LoadingCard,
  PageHeader,
  StatCard,
} from "@/components/ui/ui";
import { BarChart, DonutChart, ProgressBar } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { formatDate, formatTime, formatTimeAgo, todayISO } from "@/lib/format";

type AuditRow = {
  id: string;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  detail: { label?: string | null } | null;
  created_at: string;
};

export default function AdminDashboardPage() {
  const [students, setStudents] = useState<Array<{ user_id: string; status: string }>>([]);
  const [teachers, setTeachers] = useState<Array<{ user_id: string; name: string; status: string }>>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string; section: string | null; teacher_id: string | null; is_archived: boolean }>>([]);
  const [roster, setRoster] = useState<Array<{ class_id: string; student_id: string }>>([]);
  const [assignments, setAssignments] = useState<Array<{ id: string; class_id: string; title: string; type: string; max_marks: number | null }>>([]);
  const [submissions, setSubmissions] = useState<Array<{ assignment_id: string; student_id: string; status: string; marks: number | null }>>([]);
  const [meetings, setMeetings] = useState<Array<{ id: string; title: string; date: string; start_time: string; status: string; class_id: string | null; meeting_link: string | null }>>([]);
  const [attendance, setAttendance] = useState<Array<{ status: string }>>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; message: string; created_at: string; is_published: boolean }>>([]);
  const [inboxItems, setInboxItems] = useState<Array<{ id: string; type: string; recipient_id: string | null; due_at: string | null; publish_at: string }>>([]);
  const [inboxStatuses, setInboxStatuses] = useState<Array<{ item_id: string; teacher_id: string; read_at: string | null; completed_at: string | null }>>([]);
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [studentRes, teacherRes, classRes, rosterRes, assignmentRes, meetingRes, attendanceRes, auditRes, announcementRes, inboxItemRes, inboxStatusRes] = await Promise.all([
        supabase.from("student_profiles").select("user_id, status"),
        supabase.from("teacher_profiles").select("user_id, name, status"),
        supabase.from("classes").select("id, name, section, teacher_id, is_archived"),
        supabase.from("class_students").select("class_id, student_id"),
        supabase.from("assignments").select("id, class_id, title, type, max_marks").eq("status", "PUBLISHED"),
        supabase.from("meetings").select("id, title, date, start_time, status, class_id, meeting_link").order("date", { ascending: true }).order("start_time", { ascending: true }),
        supabase.from("attendance").select("status").limit(10000),
        supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(10),
        supabase.from("announcements").select("id, title, message, created_at, is_published").order("created_at", { ascending: false }).limit(4),
        supabase.from("teacher_inbox_items").select("id, type, recipient_id, due_at, publish_at"),
        supabase.from("teacher_inbox_status").select("item_id, teacher_id, read_at, completed_at"),
      ]);
      const firstError = [studentRes, teacherRes, classRes, rosterRes, assignmentRes, meetingRes, attendanceRes, auditRes, announcementRes, inboxItemRes, inboxStatusRes].find((res) => res.error)?.error;
      if (firstError) throw firstError;

      setStudents((studentRes.data ?? []) as Array<{ user_id: string; status: string }>);
      setTeachers((teacherRes.data ?? []) as Array<{ user_id: string; name: string; status: string }>);
      setClasses((classRes.data ?? []) as Array<{ id: string; name: string; section: string | null; teacher_id: string | null; is_archived: boolean }>);
      setRoster((rosterRes.data ?? []) as Array<{ class_id: string; student_id: string }>);
      const assignmentList = (assignmentRes.data ?? []) as Array<{ id: string; class_id: string; title: string; type: string; max_marks: number | null }>;
      setAssignments(assignmentList);
      setMeetings((meetingRes.data ?? []) as Array<{ id: string; title: string; date: string; start_time: string; status: string; class_id: string | null; meeting_link: string | null }>);
      setAttendance((attendanceRes.data ?? []) as Array<{ status: string }>);
      setAudit((auditRes.data ?? []) as AuditRow[]);
      setAnnouncements((announcementRes.data ?? []) as Array<{ id: string; title: string; message: string; created_at: string; is_published: boolean }>);
      setInboxItems((inboxItemRes.data ?? []) as Array<{ id: string; type: string; recipient_id: string | null; due_at: string | null; publish_at: string }>);
      setInboxStatuses((inboxStatusRes.data ?? []) as Array<{ item_id: string; teacher_id: string; read_at: string | null; completed_at: string | null }>);
      setNow(Date.now());

      if (assignmentList.length > 0) {
        const { data: subData, error: subError } = await supabase
          .from("submissions")
          .select("assignment_id, student_id, status, marks")
          .in("assignment_id", assignmentList.map((item) => item.id));
        if (subError) throw subError;
        setSubmissions((subData ?? []) as Array<{ assignment_id: string; student_id: string; status: string; marks: number | null }>);
      } else {
        setSubmissions([]);
      }
    } catch {
      setError("Dashboard data could not be loaded. Make sure the database upgrade has been applied and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const activeClasses = classes.filter((item) => !item.is_archived);
  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);
  const rosterCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    roster.forEach((row) => map.set(row.class_id, (map.get(row.class_id) ?? 0) + 1));
    return map;
  }, [roster]);

  const upcomingMeetings = useMemo(
    () =>
      meetings
        .filter((item) => item.status === "UPCOMING" && item.date >= todayISO())
        .sort((a, b) => `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`)),
    [meetings]
  );

  const attendanceCounts = useMemo(() => {
    const present = attendance.filter((row) => row.status === "PRESENT").length;
    const late = attendance.filter((row) => row.status === "LATE").length;
    const absent = attendance.filter((row) => row.status === "ABSENT").length;
    const total = present + late + absent;
    return { present, late, absent, total, pct: total > 0 ? Math.round(((present + late) / total) * 100) : null };
  }, [attendance]);

  const assignmentMap = useMemo(() => new Map(assignments.map((item) => [item.id, item])), [assignments]);

  const gradedScores = useMemo(() => {
    const totals = new Map<string, { sum: number; count: number }>();
    submissions.forEach((submission) => {
      const assignment = assignmentMap.get(submission.assignment_id);
      if (!assignment || submission.marks === null) return;
      const max = assignment.max_marks;
      if (!max) return;
      const pct = (Number(submission.marks) / Number(max)) * 100;
      const current = totals.get(assignment.class_id) ?? { sum: 0, count: 0 };
      current.sum += pct;
      current.count += 1;
      totals.set(assignment.class_id, current);
    });
    return totals;
  }, [submissions, assignmentMap]);

  const gradedCount = submissions.filter((item) => item.marks !== null).length;
  const averageScore = gradedCount > 0 ? (() => {
    let sum = 0;
    let count = 0;
    gradedScores.forEach((value) => { sum += value.sum; count += value.count; });
    return count > 0 ? sum / count : null;
  })() : null;

  const expectedSubmissions = useMemo(
    () => assignments.reduce((sum, assignment) => sum + (rosterCountByClass.get(assignment.class_id) ?? 0), 0),
    [assignments, rosterCountByClass]
  );
  const completionPct = expectedSubmissions > 0 ? Math.min(100, Math.round((submissions.length / expectedSubmissions) * 100)) : null;
  const gradedSubmissionPct = submissions.length > 0 ? Math.round((gradedCount / submissions.length) * 100) : 0;

  const classPerformanceChart = useMemo(
    () =>
      activeClasses
        .map((klass) => {
          const stat = gradedScores.get(klass.id);
          return {
            label: klass.name.length > 9 ? `${klass.name.slice(0, 8)}…` : klass.name,
            value: stat && stat.count > 0 ? Math.round(stat.sum / stat.count) : 0,
          };
        })
        .filter((item) => item.value > 0)
        .slice(0, 8),
    [activeClasses, gradedScores]
  );

  const activeStudents = students.filter((item) => item.status === "ACTIVE").length;
  const activeTeachers = teachers.filter((item) => item.status === "ACTIVE").length;

  const inboxStats = useMemo(() => {
    const published = inboxItems.filter((item) => new Date(item.publish_at).getTime() <= now);
    const publishedIds = new Set(published.map((item) => item.id));
    const relevantStatuses = inboxStatuses.filter((row) => publishedIds.has(row.item_id));
    const recipientsFor = (item: { recipient_id: string | null }) => (item.recipient_id ? 1 : Math.max(activeTeachers, 1));
    const expectedReads = published.reduce((sum, item) => sum + recipientsFor(item), 0);
    const readCount = relevantStatuses.filter((row) => row.read_at).length;
    const readRate = expectedReads > 0 ? Math.round((readCount / expectedReads) * 100) : null;
    let openTasks = 0;
    let overdueTasks = 0;
    published
      .filter((item) => item.type === "TASK")
      .forEach((item) => {
        const total = recipientsFor(item);
        const completed = relevantStatuses.filter((row) => row.item_id === item.id && row.completed_at).length;
        const open = Math.max(0, total - completed);
        openTasks += open;
        if (item.due_at && new Date(item.due_at).getTime() < now) overdueTasks += open;
      });
    return { total: published.length, readRate, openTasks, overdueTasks };
  }, [inboxItems, inboxStatuses, activeTeachers, now]);

  const actionLabel = (row: AuditRow) => {
    const verb = row.action === "insert" ? "created" : row.action === "update" ? "updated" : row.action === "delete" ? "deleted" : row.action;
    const entity = row.entity_type.replaceAll("_", " ");
    return `${verb} ${entity}${row.detail?.label ? ` · ${row.detail.label}` : ""}`;
  };

  if (loading) {
    return (
      <AppShell role="admin">
        <div className="space-y-4">
          <LoadingCard lines={2} />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <LoadingCard key={item} lines={1} />)}</div>
          <div className="grid gap-4 lg:grid-cols-2"><LoadingCard lines={5} /><LoadingCard lines={5} /></div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell role="admin">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Institution overview"
          title="Admin dashboard"
          description="A live view of students, teachers, classes, attendance and academic performance across Vidwan."
          actions={
            <>
              <Link href="/admin/students" className="btn btn-secondary"><Icon name="users" size={15} /> Students</Link>
              <Link href="/admin/teachers" className="btn btn-primary"><Icon name="plus" size={15} /> Manage teachers</Link>
            </>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total students" value={students.length} hint={`${activeStudents} active · ${students.length - activeStudents} inactive`} icon="users" tone="accent" />
          <StatCard label="Total teachers" value={teachers.length} hint={`${activeTeachers} active`} icon="cap" tone="success" />
          <StatCard label="Active classes" value={activeClasses.length} hint={`${classes.length - activeClasses.length} archived · ${roster.length} enrolments`} icon="bookOpen" />
          <StatCard label="Upcoming classes" value={upcomingMeetings.length} hint={upcomingMeetings[0] ? `Next: ${formatDate(upcomingMeetings[0].date)} at ${formatTime(upcomingMeetings[0].start_time)}` : "Nothing scheduled"} icon="video" tone="accent" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Attendance" value={attendanceCounts.pct !== null ? `${attendanceCounts.pct}%` : "—"} hint={attendanceCounts.total > 0 ? `${attendanceCounts.present} present · ${attendanceCounts.late} late · ${attendanceCounts.absent} absent` : "No attendance recorded"} icon="checkSquare" tone={(attendanceCounts.pct ?? 100) >= 75 ? "success" : "warning"} />
          <StatCard label="Average score" value={averageScore !== null ? `${Math.round(averageScore)}%` : "—"} hint={gradedCount > 0 ? `${gradedCount} graded submissions` : "No graded work yet"} icon="award" tone="accent" />
          <StatCard label="Assignment completion" value={completionPct !== null ? `${completionPct}%` : "—"} hint={expectedSubmissions > 0 ? `${submissions.length} of ${expectedSubmissions} expected submissions` : "No published assignments"} icon="clipboard" />
          <StatCard label="Evaluation progress" value={`${gradedSubmissionPct}%`} hint={`${submissions.length - gradedCount} awaiting grading`} icon="clock" tone={submissions.length - gradedCount > 0 ? "warning" : "success"} />
        </div>

        <section className="app-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="app-section-title">Teacher inbox</h2>
              <p className="mt-1 text-xs text-[var(--app-muted)]">Read rate and task progress for items sent to teachers.</p>
            </div>
            <Link href="/admin/teacher-inbox" className="text-xs text-[#9dc0ff] hover:text-white">Open teacher inbox</Link>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Items sent" value={inboxStats.total} icon="mail" tone="accent" />
            <StatCard label="Read rate" value={inboxStats.readRate !== null ? `${inboxStats.readRate}%` : "—"} hint={inboxStats.total > 0 ? "Across all published items" : "No items sent yet"} icon="eye" tone={(inboxStats.readRate ?? 100) >= 75 ? "success" : "warning"} />
            <StatCard label="Open tasks" value={inboxStats.openTasks} icon="clipboard" tone={inboxStats.openTasks > 0 ? "warning" : "success"} />
            <StatCard label="Overdue tasks" value={inboxStats.overdueTasks} icon="alert" tone={inboxStats.overdueTasks > 0 ? "danger" : "default"} />
          </div>
        </section>

        {students.length === 0 && teachers.length === 0 && classes.length === 0 ? (
          <EmptyState
            icon="chart"
            title="Your institution is ready to set up"
            text="Create teacher and student accounts, then build classes to start using the platform."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/admin/teachers" className="btn btn-primary">Create a teacher</Link>
                <Link href="/admin/students" className="btn btn-secondary">Create a student</Link>
              </div>
            }
          />
        ) : (
          <>
            <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
              <section className="app-card p-5">
                <h2 className="app-section-title">Institutional performance</h2>
                <p className="mt-1 text-xs text-[var(--app-muted)]">Average graded score in each active class.</p>
                <div className="mt-4">
                  {classPerformanceChart.length > 0 ? (
                    <BarChart data={classPerformanceChart} formatValue={(value) => `${value}%`} height={170} />
                  ) : (
                    <p className="py-10 text-center text-xs text-[var(--app-faint)]">Graded scores will appear here once teachers evaluate submissions.</p>
                  )}
                </div>
              </section>

              <section className="app-card flex flex-col justify-between p-5">
                <div>
                  <h2 className="app-section-title">Attendance breakdown</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">All attendance records across classes.</p>
                </div>
                <div className="mt-5">
                  {attendanceCounts.total > 0 ? (
                    <DonutChart
                      segments={[
                        { label: "Present", value: attendanceCounts.present, color: "#4ade9f" },
                        { label: "Late", value: attendanceCounts.late, color: "#f5c26b" },
                        { label: "Absent", value: attendanceCounts.absent, color: "#f59090" },
                      ]}
                      centerValue={attendanceCounts.pct !== null ? `${attendanceCounts.pct}%` : "—"}
                      centerLabel="Attendance"
                    />
                  ) : (
                    <p className="py-10 text-center text-xs text-[var(--app-faint)]">No attendance has been marked yet.</p>
                  )}
                </div>
              </section>
            </div>

            <div className="grid gap-5 xl:grid-cols-3">
              <section className="app-card p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="app-section-title">Class completion</h2>
                  <Link href="/admin/classes" className="text-xs text-[#9dc0ff] hover:text-white">Classes</Link>
                </div>
                {activeClasses.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">No active classes yet.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {activeClasses.slice(0, 5).map((klass) => {
                      const classAssignments = assignments.filter((item) => item.class_id === klass.id);
                      const assignmentIds = new Set(classAssignments.map((item) => item.id));
                      const received = submissions.filter((item) => assignmentIds.has(item.assignment_id)).length;
                      const expected = classAssignments.length * (rosterCountByClass.get(klass.id) ?? 0);
                      const pct = expected > 0 ? Math.min(100, Math.round((received / expected) * 100)) : 0;
                      return (
                        <div key={klass.id}>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate text-[var(--app-muted)]">{klass.name}{klass.section ? ` · ${klass.section}` : ""}</span>
                            <span className="font-medium text-[var(--app-text)]">{expected > 0 ? `${pct}%` : "No work"}</span>
                          </div>
                          <ProgressBar value={pct} className="mt-1.5" tone={pct >= 70 ? "success" : pct >= 40 ? "accent" : "warning"} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="app-card p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="app-section-title">Upcoming classes</h2>
                  <Link href="/admin/meetings" className="text-xs text-[#9dc0ff] hover:text-white">Meetings</Link>
                </div>
                {upcomingMeetings.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">No upcoming classes scheduled.</p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {upcomingMeetings.slice(0, 4).map((meeting) => (
                      <div key={meeting.id} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-medium text-[var(--app-text)]">{meeting.title}</p>
                          {meeting.meeting_link && <Badge tone="info">Google Meet</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-[var(--app-muted)]">
                          {formatDate(meeting.date)} · {formatTime(meeting.start_time)}
                          {meeting.class_id && classMap.get(meeting.class_id) ? ` · ${classMap.get(meeting.class_id)?.name}` : " · All students"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="app-card p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="app-section-title">Recent activity</h2>
                  <Link href="/admin/audit" className="text-xs text-[#9dc0ff] hover:text-white">Audit log</Link>
                </div>
                {audit.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">Platform activity will appear here.</p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {audit.slice(0, 6).map((row) => (
                      <li key={row.id} className="flex items-start gap-3">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7aa7ff]" />
                        <div className="min-w-0">
                          <p className="text-xs leading-5 text-[var(--app-text)]">
                            <span className="capitalize text-[var(--app-muted)]">{row.actor_role || "user"}</span> {actionLabel(row)}
                          </p>
                          <p className="text-[11px] text-[var(--app-faint)]">{formatTimeAgo(row.created_at)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className="app-card p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="app-section-title">Important announcements</h2>
                <Link href="/admin/announcements" className="text-xs text-[#9dc0ff] hover:text-white">Manage</Link>
              </div>
              {announcements.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">No announcements have been published yet.</p>
              ) : (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {announcements.map((item) => (
                    <article key={item.id} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-medium text-[var(--app-text)]">{item.title}</p>
                        <Badge tone={item.is_published ? "success" : "neutral"}>{item.is_published ? "Published" : "Draft"}</Badge>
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
      </div>
    </AppShell>
  );
}
