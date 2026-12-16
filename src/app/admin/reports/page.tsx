"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import AppShell from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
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
import { downloadCsv, formatDate, todayISO } from "@/lib/format";

type ClassReport = {
  id: string;
  name: string;
  section: string | null;
  teacherName: string;
  students: number;
  assignments: number;
  completion: number | null;
  averageScore: number | null;
  attendance: number | null;
  attendanceRecords: number;
};

type TeacherReport = {
  id: string;
  name: string;
  email: string;
  status: string;
  classes: number;
  students: number;
  assignments: number;
  pendingGrading: number;
  avgScore: number | null;
  inboxReceived: number;
  inboxRead: number;
  tasksOpen: number;
  tasksOverdue: number;
};

export default function AdminReportsPage() {
  const toast = useToast();
  const [classes, setClasses] = useState<ClassReport[]>([]);
  const [teachers, setTeachers] = useState<TeacherReport[]>([]);
  const [attendance, setAttendance] = useState({ present: 0, late: 0, absent: 0 });
  const [totals, setTotals] = useState({ students: 0, activeStudents: 0, submissions: 0, graded: 0, expected: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [studentRes, teacherRes, classRes, rosterRes, assignmentRes, attendanceRes, inboxItemRes, inboxStatusRes] = await Promise.all([
        supabase.from("student_profiles").select("user_id, status"),
        supabase.from("teacher_profiles").select("user_id, name, email, status"),
        supabase.from("classes").select("id, name, section, teacher_id, subject_id, is_archived"),
        supabase.from("class_students").select("class_id, student_id"),
        supabase.from("assignments").select("id, title, class_id, max_marks, status, created_by"),
        supabase.from("attendance").select("class_id, student_id, status").limit(20000),
        supabase.from("teacher_inbox_items").select("id, type, recipient_id, due_at, publish_at"),
        supabase.from("teacher_inbox_status").select("item_id, teacher_id, read_at, completed_at"),
      ]);
      const firstError = [studentRes, teacherRes, classRes, rosterRes, assignmentRes, attendanceRes, inboxItemRes, inboxStatusRes].find((res) => res.error)?.error;
      if (firstError) throw firstError;

      const studentList = (studentRes.data ?? []) as Array<{ user_id: string; status: string }>;
      const teacherList = (teacherRes.data ?? []) as Array<{ user_id: string; name: string; email: string; status: string }>;
      const classList = (classRes.data ?? []) as Array<{ id: string; name: string; section: string | null; teacher_id: string | null; is_archived: boolean }>;
      const roster = (rosterRes.data ?? []) as Array<{ class_id: string; student_id: string }>;
      const assignments = (assignmentRes.data ?? []) as Array<{ id: string; class_id: string; max_marks: number | null; status: string }>;
      const attendanceRows = (attendanceRes.data ?? []) as Array<{ class_id: string; student_id: string; status: string }>;
      const inboxItems = (inboxItemRes.data ?? []) as Array<{ id: string; type: string; recipient_id: string | null; due_at: string | null; publish_at: string }>;
      const inboxStatuses = (inboxStatusRes.data ?? []) as Array<{ item_id: string; teacher_id: string; read_at: string | null; completed_at: string | null }>;
      const nowMs = Date.now();

      let submissions: Array<{ assignment_id: string; status: string; marks: number | null }> = [];
      if (assignments.length > 0) {
        const { data: subData, error: subError } = await supabase
          .from("submissions")
          .select("assignment_id, status, marks")
          .in("assignment_id", assignments.map((item) => item.id));
        if (subError) throw subError;
        submissions = (subData ?? []) as Array<{ assignment_id: string; status: string; marks: number | null }>;
      }

      const assignmentMap = new Map(assignments.map((item) => [item.id, item]));
      const teacherMap = new Map(teacherList.map((item) => [item.user_id, item.name]));

      const rosterCounts = new Map<string, number>();
      roster.forEach((row) => rosterCounts.set(row.class_id, (rosterCounts.get(row.class_id) ?? 0) + 1));

      const classReports: ClassReport[] = classList.map((klass) => {
        const klassAssignments = assignments.filter((item) => item.class_id === klass.id && item.status === "PUBLISHED");
        const klassAssignmentIds = new Set(klassAssignments.map((item) => item.id));
        const klassSubs = submissions.filter((item) => klassAssignmentIds.has(item.assignment_id));
        const expected = klassAssignments.length * (rosterCounts.get(klass.id) ?? 0);
        const completion = expected > 0 ? Math.min(100, Math.round((klassSubs.length / expected) * 100)) : null;

        let scoreSum = 0;
        let scoreCount = 0;
        klassSubs.forEach((submission) => {
          const assignment = assignmentMap.get(submission.assignment_id);
          if (!assignment || submission.marks === null || !assignment.max_marks) return;
          scoreSum += (Number(submission.marks) / Number(assignment.max_marks)) * 100;
          scoreCount += 1;
        });

        const klassAttendance = attendanceRows.filter((row) => row.class_id === klass.id);
        const present = klassAttendance.filter((row) => row.status === "PRESENT" || row.status === "LATE").length;
        const attendancePct = klassAttendance.length > 0 ? Math.round((present / klassAttendance.length) * 100) : null;

        return {
          id: klass.id,
          name: klass.name,
          section: klass.section,
          teacherName: klass.teacher_id ? teacherMap.get(klass.teacher_id) ?? "Unassigned" : "Unassigned",
          students: rosterCounts.get(klass.id) ?? 0,
          assignments: klassAssignments.length,
          completion,
          averageScore: scoreCount > 0 ? scoreSum / scoreCount : null,
          attendance: attendancePct,
          attendanceRecords: klassAttendance.length,
        };
      });

      const teacherReports: TeacherReport[] = teacherList.map((teacher) => {
        const teacherClasses = classList.filter((klass) => klass.teacher_id === teacher.user_id);
        const teacherClassIds = new Set(teacherClasses.map((klass) => klass.id));
        const teacherAssignments = assignments.filter((item) => teacherClassIds.has(item.class_id));
        const teacherAssignmentIds = new Set(teacherAssignments.map((item) => item.id));
        const teacherSubs = submissions.filter((item) => teacherAssignmentIds.has(item.assignment_id));
        let pending = 0;
        let scoreSum = 0;
        let scoreCount = 0;
        teacherSubs.forEach((submission) => {
          if (submission.status === "SUBMITTED") pending += 1;
          const assignment = assignmentMap.get(submission.assignment_id);
          if (assignment && submission.marks !== null && assignment.max_marks) {
            scoreSum += (Number(submission.marks) / Number(assignment.max_marks)) * 100;
            scoreCount += 1;
          }
        });
        const teacherInbox = inboxItems.filter(
          (item) =>
            new Date(item.publish_at).getTime() <= nowMs &&
            (item.recipient_id === null || item.recipient_id === teacher.user_id)
        );
        const teacherInboxIds = new Set(teacherInbox.map((item) => item.id));
        const teacherStatuses = inboxStatuses.filter(
          (row) => row.teacher_id === teacher.user_id && teacherInboxIds.has(row.item_id)
        );
        const statusByItem = new Map(teacherStatuses.map((row) => [row.item_id, row]));
        const taskItems = teacherInbox.filter((item) => item.type === "TASK");
        const tasksOpen = taskItems.filter((item) => !statusByItem.get(item.id)?.completed_at).length;
        const tasksOverdue = taskItems.filter(
          (item) =>
            !statusByItem.get(item.id)?.completed_at &&
            item.due_at &&
            new Date(item.due_at).getTime() < nowMs
        ).length;
        return {
          id: teacher.user_id,
          name: teacher.name,
          email: teacher.email,
          status: teacher.status,
          classes: teacherClasses.length,
          students: teacherClasses.reduce((sum, klass) => sum + (rosterCounts.get(klass.id) ?? 0), 0),
          assignments: teacherAssignments.length,
          pendingGrading: pending,
          avgScore: scoreCount > 0 ? scoreSum / scoreCount : null,
          inboxReceived: teacherInbox.length,
          inboxRead: teacherStatuses.filter((row) => row.read_at).length,
          tasksOpen,
          tasksOverdue,
        };
      });

      setClasses(classReports);
      setTeachers(teacherReports);
      setAttendance({
        present: attendanceRows.filter((row) => row.status === "PRESENT").length,
        late: attendanceRows.filter((row) => row.status === "LATE").length,
        absent: attendanceRows.filter((row) => row.status === "ABSENT").length,
      });
      setTotals({
        students: studentList.length,
        activeStudents: studentList.filter((row) => row.status === "ACTIVE").length,
        submissions: submissions.length,
        graded: submissions.filter((row) => row.marks !== null).length,
        expected: classList.reduce((sum, klass) => {
          const count = rosterCounts.get(klass.id) ?? 0;
          return sum + assignments.filter((item) => item.class_id === klass.id && item.status === "PUBLISHED").length * count;
        }, 0),
      });
    } catch {
      setError("Reports could not be loaded. Make sure the database upgrade has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const activeClasses = useMemo(
    () =>
      classes
        .filter((item) => item.students > 0 || item.assignments > 0)
        .sort((a, b) => (b.averageScore ?? -1) - (a.averageScore ?? -1)),
    [classes]
  );
  const teacherWorkload = useMemo(() => teachers.slice().sort((a, b) => b.students - a.students), [teachers]);

  const performanceChart = useMemo(
    () =>
      activeClasses
        .filter((item) => item.averageScore !== null)
        .slice(0, 8)
        .map((item) => ({ label: item.name.length > 9 ? `${item.name.slice(0, 8)}…` : item.name, value: Math.round(item.averageScore ?? 0) })),
    [activeClasses]
  );

  const overallScore = useMemo(() => {
    const scored = classes.filter((item) => item.averageScore !== null);
    if (scored.length === 0) return null;
    return scored.reduce((sum, item) => sum + (item.averageScore ?? 0), 0) / scored.length;
  }, [classes]);

  const attendanceTotal = attendance.present + attendance.late + attendance.absent;
  const attendancePct = attendanceTotal > 0 ? Math.round(((attendance.present + attendance.late) / attendanceTotal) * 100) : null;
  const completionPct = totals.expected > 0 ? Math.min(100, Math.round((totals.submissions / totals.expected) * 100)) : null;

  const exportClassReport = () => {
    const rows: Array<Array<string | number | null>> = [
      ["Class", "Section", "Teacher", "Students", "Published assignments", "Completion %", "Average score %", "Attendance %", "Attendance records"],
      ...classes.map((item) => [
        item.name,
        item.section ?? "",
        item.teacherName,
        item.students,
        item.assignments,
        item.completion,
        item.averageScore !== null ? Math.round(item.averageScore) : "",
        item.attendance,
        item.attendanceRecords,
      ]),
    ];
    downloadCsv(`vidwan-class-report-${todayISO()}.csv`, rows);
    toast.push("Class report exported.");
  };

  const exportTeacherReport = () => {
    const rows: Array<Array<string | number | null>> = [
      ["Teacher", "Email", "Status", "Classes", "Students", "Assignments", "Pending grading", "Average score %", "Inbox received", "Inbox read", "Open tasks", "Overdue tasks"],
      ...teachers.map((item) => [
        item.name,
        item.email,
        item.status,
        item.classes,
        item.students,
        item.assignments,
        item.pendingGrading,
        item.avgScore !== null ? Math.round(item.avgScore) : "",
        item.inboxReceived,
        item.inboxRead,
        item.tasksOpen,
        item.tasksOverdue,
      ]),
    ];
    downloadCsv(`vidwan-teacher-report-${todayISO()}.csv`, rows);
    toast.push("Teacher report exported.");
  };

  if (loading) {
    return (
      <AppShell role="admin">
        <div className="space-y-4">
          <LoadingCard lines={2} />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <LoadingCard key={item} lines={1} />)}</div>
          <LoadingCard lines={5} />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell role="admin">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Institution reports"
          title="Reports"
          description="Consolidated academic, attendance and teacher workload reports. Export any table as a CSV file."
          actions={
            <>
              <button type="button" className="btn btn-secondary" onClick={exportClassReport} disabled={classes.length === 0}><Icon name="download" size={15} /> Class report</button>
              <button type="button" className="btn btn-primary" onClick={exportTeacherReport} disabled={teachers.length === 0}><Icon name="download" size={15} /> Teacher report</button>
            </>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Active students" value={totals.activeStudents} hint={`${totals.students} total accounts`} icon="users" tone="accent" />
          <StatCard label="Average score" value={overallScore !== null ? `${Math.round(overallScore)}%` : "—"} hint={totals.graded > 0 ? `${totals.graded} graded submissions` : "No graded work yet"} icon="award" tone="success" />
          <StatCard label="Assignment completion" value={completionPct !== null ? `${completionPct}%` : "—"} hint={totals.expected > 0 ? `${totals.submissions} of ${totals.expected} expected` : "No published work"} icon="clipboard" />
          <StatCard label="Attendance" value={attendancePct !== null ? `${attendancePct}%` : "—"} hint={attendanceTotal > 0 ? `${attendanceTotal} records` : "No attendance yet"} icon="checkSquare" tone={(attendancePct ?? 100) >= 75 ? "success" : "warning"} />
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="app-card p-5">
            <h2 className="app-section-title">Average score by class</h2>
            <p className="mt-1 text-xs text-[var(--app-muted)]">Graded work across all published assignments.</p>
            <div className="mt-4">
              {performanceChart.length > 0 ? (
                <BarChart data={performanceChart} formatValue={(value) => `${value}%`} height={170} />
              ) : (
                <p className="py-10 text-center text-xs text-[var(--app-faint)]">No graded submissions yet. Scores appear here as teachers evaluate work.</p>
              )}
            </div>
          </section>
          <section className="app-card p-5">
            <h2 className="app-section-title">Attendance breakdown</h2>
            <p className="mt-1 text-xs text-[var(--app-muted)]">All attendance records across the institution.</p>
            <div className="mt-5">
              {attendanceTotal > 0 ? (
                <DonutChart
                  segments={[
                    { label: "Present", value: attendance.present, color: "#4ade9f" },
                    { label: "Late", value: attendance.late, color: "#f5c26b" },
                    { label: "Absent", value: attendance.absent, color: "#f59090" },
                  ]}
                  centerValue={attendancePct !== null ? `${attendancePct}%` : undefined}
                  centerLabel="Attendance"
                />
              ) : (
                <p className="py-10 text-center text-xs text-[var(--app-faint)]">No attendance has been recorded yet.</p>
              )}
            </div>
          </section>
        </div>

        {classes.length === 0 ? (
          <EmptyState icon="chart" title="No classes to report on yet" text="Create classes, add students and publish assignments to generate reports." />
        ) : (
          <>
            <section className="app-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-line)] p-4 sm:p-5">
                <div>
                  <h2 className="app-section-title">Class performance report</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">Enrolment, assignment completion, scores and attendance per class.</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th>Teacher</th>
                      <th>Students</th>
                      <th>Assignments</th>
                      <th>Completion</th>
                      <th>Average score</th>
                      <th>Attendance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classes.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <p className="font-medium text-[var(--app-text)]">{item.name}{item.section ? ` · ${item.section}` : ""}</p>
                        </td>
                        <td>{item.teacherName}</td>
                        <td>{item.students}</td>
                        <td>{item.assignments}</td>
                        <td>
                          {item.completion !== null ? (
                            <div className="min-w-[90px]">
                              <span className="text-xs font-medium text-[var(--app-text)]">{item.completion}%</span>
                              <ProgressBar value={item.completion} className="mt-1" tone={item.completion >= 70 ? "success" : item.completion >= 40 ? "accent" : "warning"} />
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--app-faint)]">—</span>
                          )}
                        </td>
                        <td>
                          {item.averageScore !== null ? (
                            <Badge tone={item.averageScore >= 70 ? "success" : item.averageScore >= 40 ? "info" : "warning"}>{Math.round(item.averageScore)}%</Badge>
                          ) : (
                            <span className="text-xs text-[var(--app-faint)]">No grades</span>
                          )}
                        </td>
                        <td>
                          {item.attendance !== null ? (
                            <Badge tone={item.attendance >= 75 ? "success" : "warning"}>{item.attendance}%</Badge>
                          ) : (
                            <span className="text-xs text-[var(--app-faint)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="app-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-line)] p-4 sm:p-5">
                <div>
                  <h2 className="app-section-title">Teacher workload report</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">Classes, students, assignments and grading load for each teacher.</p>
                </div>
              </div>
              {teacherWorkload.length === 0 ? (
                <p className="p-8 text-center text-sm text-[var(--app-muted)]">No teachers yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Teacher</th>
                        <th>Status</th>
                        <th>Classes</th>
                        <th>Students</th>
                        <th>Assignments</th>
                        <th>Pending grading</th>
                        <th>Average score</th>
                        <th>Inbox read</th>
                        <th>Open tasks</th>
                        <th>Overdue tasks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teacherWorkload.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <p className="font-medium text-[var(--app-text)]">{item.name}</p>
                            <p className="text-xs text-[var(--app-faint)]">{item.email}</p>
                          </td>
                          <td><Badge tone={item.status === "ACTIVE" ? "success" : "neutral"}>{item.status}</Badge></td>
                          <td>{item.classes}</td>
                          <td>{item.students}</td>
                          <td>{item.assignments}</td>
                          <td>{item.pendingGrading > 0 ? <Badge tone="warning">{item.pendingGrading}</Badge> : <span className="text-xs text-[var(--app-faint)]">0</span>}</td>
                          <td>{item.avgScore !== null ? `${Math.round(item.avgScore)}%` : <span className="text-xs text-[var(--app-faint)]">—</span>}</td>
                          <td>{item.inboxReceived > 0 ? `${item.inboxRead}/${item.inboxReceived}` : <span className="text-xs text-[var(--app-faint)]">—</span>}</td>
                          <td>{item.tasksOpen > 0 ? <Badge tone="warning">{item.tasksOpen}</Badge> : <span className="text-xs text-[var(--app-faint)]">0</span>}</td>
                          <td>{item.tasksOverdue > 0 ? <Badge tone="danger">{item.tasksOverdue}</Badge> : <span className="text-xs text-[var(--app-faint)]">0</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        <p className="text-center text-[11px] text-[var(--app-faint)]">
          Reports generated live from platform data on {formatDate(new Date().toISOString())}. Downloaded files are for internal use.
        </p>
      </div>
    </AppShell>
  );
}
