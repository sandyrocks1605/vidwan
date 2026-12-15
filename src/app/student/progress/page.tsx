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
import { BarChart, LineChart, ProgressBar, Ring } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { formatDate } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import {
  computeStudentMetrics,
  gradeLabel,
  trendMeta,
  type PerfAssignment,
  type PerfAttendance,
  type PerfSubmission,
} from "@/lib/performance";

export default function StudentProgressPage() {
  const { userId } = useAppSession();
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [assignments, setAssignments] = useState<PerfAssignment[]>([]);
  const [submissions, setSubmissions] = useState<PerfSubmission[]>([]);
  const [attendance, setAttendance] = useState<PerfAttendance[]>([]);
  const [attendanceDates, setAttendanceDates] = useState<Array<{ date: string; status: string; class_id: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const classList = await fetchClasses(supabase);
      setClasses(classList);
      const classIds = classList.map((item) => item.id);
      if (classIds.length === 0) {
        setAssignments([]);
        setSubmissions([]);
        setAttendance([]);
        setAttendanceDates([]);
        return;
      }
      const [assignmentResult, submissionResult, attendanceResult] = await Promise.all([
        supabase.from("assignments").select("id, title, class_id, max_marks, due_at, type, created_at").in("class_id", classIds).eq("status", "PUBLISHED"),
        supabase.from("submissions").select("assignment_id, student_id, marks, status, submitted_at, updated_at").eq("student_id", userId),
        supabase.from("attendance").select("student_id, class_id, date, status").eq("student_id", userId).order("date", { ascending: false }),
      ]);
      if (assignmentResult.error) throw assignmentResult.error;
      if (submissionResult.error) throw submissionResult.error;
      if (attendanceResult.error) throw attendanceResult.error;
      setAssignments((assignmentResult.data ?? []) as PerfAssignment[]);
      setSubmissions((submissionResult.data ?? []) as PerfSubmission[]);
      const attendanceRows = (attendanceResult.data ?? []) as Array<{ student_id: string; class_id: string; date: string; status: string }>;
      setAttendance(attendanceRows);
      setAttendanceDates(attendanceRows.map((row) => ({ date: row.date, status: row.status, class_id: row.class_id })));
    } catch {
      setError("Your progress could not be loaded. Please try again in a moment.");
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

  const subjectStats = useMemo(() => {
    return classes.map((klass) => {
      const classAssignments = assignments.filter((item) => item.class_id === klass.id);
      const classAttendance = attendance.filter((row) => row.class_id === klass.id);
      const classMetrics = computeStudentMetrics(userId, classAssignments, submissions, classAttendance);
      return { klass, metrics: classMetrics };
    });
  }, [classes, assignments, submissions, attendance, userId]);

  const subjectChart = useMemo(
    () =>
      subjectStats
        .filter((item) => item.metrics.averageScore !== null)
        .map((item) => ({
          label: item.klass.name.length > 9 ? `${item.klass.name.slice(0, 8)}…` : item.klass.name,
          value: Math.round(item.metrics.averageScore ?? 0),
        })),
    [subjectStats]
  );

  const gradedList = useMemo(() => metrics.graded.slice().reverse(), [metrics.graded]);
  const trend = trendMeta(metrics.trend);

  const improvementAreas = useMemo(() => {
    const areas: string[] = [];
    subjectStats.forEach(({ klass, metrics: subject }) => {
      if (subject.averageScore !== null && subject.averageScore < 60) {
        areas.push(`${klass.name}: average score is ${Math.round(subject.averageScore)}%. Focused revision would help.`);
      }
      if (subject.attendancePct !== null && subject.attendancePct < 75) {
        areas.push(`${klass.name}: attendance is ${Math.round(subject.attendancePct)}%. Try not to miss classes.`);
      }
      if (subject.missingCount > 0) {
        areas.push(`${klass.name}: ${subject.missingCount} assignment${subject.missingCount === 1 ? " is" : "s are"} still pending.`);
      }
    });
    if (metrics.trend === "declining") {
      areas.push("Recent scores are lower than earlier ones. Review recent feedback and ask your teacher for guidance.");
    }
    return areas;
  }, [subjectStats, metrics.trend]);

  const strengths = useMemo(() => {
    const items: string[] = [];
    subjectStats.forEach(({ klass, metrics: subject }) => {
      if (subject.averageScore !== null && subject.averageScore >= 75) {
        items.push(`${klass.name}: strong average of ${Math.round(subject.averageScore)}% (${gradeLabel(subject.averageScore)}).`);
      }
    });
    if (metrics.attendancePct !== null && metrics.attendancePct >= 90) {
      items.push(`Excellent attendance: ${Math.round(metrics.attendancePct)}%.`);
    }
    return items;
  }, [subjectStats, metrics.attendancePct]);

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Academic progress"
          title="Your performance"
          description="Marks, attendance and progress across all your classes — updated as teachers grade your work."
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        {loading ? (
          <div className="space-y-4">
            <LoadingCard lines={3} />
            <LoadingCard lines={4} />
          </div>
        ) : classes.length === 0 ? (
          <EmptyState icon="chart" title="No classes yet" text="Join a class to start tracking your attendance, marks and progress." />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Overall average"
                value={metrics.averageScore !== null ? `${Math.round(metrics.averageScore)}%` : "—"}
                hint={metrics.averageScore !== null ? `Grade ${gradeLabel(metrics.averageScore)} · ${trend.label}` : "No graded work yet"}
                icon="award"
                tone="accent"
              />
              <StatCard
                label="Attendance"
                value={metrics.attendancePct !== null ? `${Math.round(metrics.attendancePct)}%` : "—"}
                hint={metrics.attendanceRecords > 0 ? `${metrics.presentCount} present · ${metrics.lateCount} late · ${metrics.absentCount} absent` : "No attendance yet"}
                icon="checkSquare"
                tone={(metrics.attendancePct ?? 100) >= 75 ? "success" : "warning"}
              />
              <StatCard
                label="Assignments submitted"
                value={`${metrics.submittedCount}/${metrics.totalAssignments}`}
                hint={`${Math.round(metrics.completionPct)}% completion`}
                icon="clipboard"
              />
              <StatCard
                label="Graded work"
                value={metrics.graded.length}
                hint={`${metrics.missingCount} pending`}
                icon="layers"
                tone={metrics.missingCount > 0 ? "warning" : "success"}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
              <section className="app-card p-5">
                <h2 className="app-section-title">Score trend</h2>
                <p className="mt-1 text-xs text-[var(--app-muted)]">Your percentage on graded assignments over time.</p>
                <div className="mt-4">
                  {metrics.series.length > 0 ? (
                    <LineChart points={metrics.series} max={100} formatValue={(value) => `${value}%`} />
                  ) : (
                    <p className="py-10 text-center text-xs text-[var(--app-faint)]">Once your first assignment is graded, your progress chart appears here.</p>
                  )}
                </div>
              </section>

              <section className="app-card flex flex-col items-center justify-center p-5">
                <h2 className="app-section-title self-start">At a glance</h2>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-8">
                  <Ring value={metrics.averageScore ?? 0} label="Average" size={96} tone={(metrics.averageScore ?? 0) >= 70 ? "success" : "accent"} />
                  <Ring value={metrics.attendancePct ?? 0} label="Attendance" size={96} tone={(metrics.attendancePct ?? 0) >= 75 ? "success" : "warning"} />
                  <Ring value={metrics.completionPct} label="Completion" size={96} />
                </div>
              </section>
            </div>

            {subjectChart.length > 0 && (
              <section className="app-card p-5">
                <h2 className="app-section-title">Subject-wise average</h2>
                <p className="mt-1 text-xs text-[var(--app-muted)]">Average graded score in each class.</p>
                <div className="mt-4">
                  <BarChart data={subjectChart} formatValue={(value) => `${value}%`} height={160} />
                </div>
              </section>
            )}

            <section>
              <h2 className="app-section-title">Your classes</h2>
              <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {subjectStats.map(({ klass, metrics: subject }) => (
                  <article key={klass.id} className="app-card p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-[var(--app-text)]">{klass.name}{klass.section ? ` · ${klass.section}` : ""}</h3>
                        <p className="mt-0.5 text-xs text-[var(--app-faint)]">{klass.subject_name || "General"} · {klass.teacher_name || "Teacher"}</p>
                      </div>
                      <Badge tone={subject.averageScore === null ? "neutral" : (subject.averageScore ?? 0) >= 70 ? "success" : (subject.averageScore ?? 0) >= 40 ? "info" : "warning"}>
                        {gradeLabel(subject.averageScore)}
                      </Badge>
                    </div>

                    <div className="mt-4 space-y-3">
                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-[var(--app-muted)]">Average score</span>
                          <span className="font-medium text-[var(--app-text)]">{subject.averageScore !== null ? `${Math.round(subject.averageScore)}%` : "—"}</span>
                        </div>
                        <ProgressBar value={subject.averageScore ?? 0} className="mt-1.5" tone={(subject.averageScore ?? 0) >= 70 ? "success" : (subject.averageScore ?? 0) >= 40 ? "accent" : "warning"} />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-[var(--app-muted)]">Attendance</span>
                          <span className="font-medium text-[var(--app-text)]">{subject.attendancePct !== null ? `${Math.round(subject.attendancePct)}%` : "—"}</span>
                        </div>
                        <ProgressBar value={subject.attendancePct ?? 0} className="mt-1.5" tone={(subject.attendancePct ?? 0) >= 75 ? "success" : "warning"} />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-[var(--app-muted)]">Assignments submitted</span>
                          <span className="font-medium text-[var(--app-text)]">{subject.submittedCount}/{subject.totalAssignments}</span>
                        </div>
                        <ProgressBar value={subject.completionPct} className="mt-1.5" />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--app-line)] pt-4">
                      <Link href="/student/assignments" className="btn btn-secondary btn-sm">Assignments</Link>
                      <Link href="/student/materials" className="btn btn-ghost btn-sm">Materials</Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <section className="app-card p-5">
                <h2 className="app-section-title">Test &amp; assignment results</h2>
                {gradedList.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-[var(--app-line)] p-6 text-center text-xs text-[var(--app-faint)]">
                    No graded work yet. Your marks and feedback will appear here.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {gradedList.map((item) => (
                      <Link
                        key={item.submission.assignment_id}
                        href={`/student/assignments/${item.submission.assignment_id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5 transition hover:border-[var(--app-line-strong)]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={item.assignment.type === "TEST" ? "danger" : item.assignment.type === "QUIZ" ? "warning" : "info"}>{item.assignment.type}</Badge>
                            <p className="truncate text-sm font-medium text-[var(--app-text)]">{item.assignment.title}</p>
                          </div>
                          <p className="mt-1 text-[11px] text-[var(--app-faint)]">
                            {classMap.get(item.assignment.class_id)?.name ?? "Class"} · {formatDate(item.at)} · {item.submission.status === "GRADED" ? "Graded" : "Feedback returned"}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-semibold text-[var(--app-text)]">{item.submission.marks}/{item.assignment.max_marks}</p>
                          <p className="text-[11px] text-[var(--app-muted)]">{Math.round(item.pct)}%</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <div className="space-y-4">
                <section className="app-card p-5">
                  <h2 className="app-section-title">Areas to improve</h2>
                  {improvementAreas.length === 0 ? (
                    <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
                      Nothing needs attention right now. Keep submitting your work on time and attending classes.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {improvementAreas.map((area) => (
                        <li key={area} className="flex items-start gap-2.5 text-sm leading-6 text-[var(--app-muted)]">
                          <Icon name="alert" size={15} className="mt-1 shrink-0 text-amber-300" />
                          {area}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                {strengths.length > 0 && (
                  <section className="app-card p-5">
                    <h2 className="app-section-title">Strengths</h2>
                    <ul className="mt-3 space-y-2">
                      {strengths.map((item) => (
                        <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-[var(--app-muted)]">
                          <Icon name="checkCircle" size={15} className="mt-1 shrink-0 text-emerald-300" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>

            <section className="app-card p-5">
              <h2 className="app-section-title">Attendance records</h2>
              {attendanceDates.length === 0 ? (
                <p className="mt-4 text-center text-xs text-[var(--app-faint)]">No attendance has been recorded yet.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Class</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendanceDates.slice(0, 20).map((row, index) => (
                        <tr key={`${row.date}-${row.class_id}-${index}`}>
                          <td className="text-[var(--app-text)]">{formatDate(row.date)}</td>
                          <td>{classMap.get(row.class_id)?.name ?? "Class"}</td>
                          <td>
                            <Badge tone={row.status === "PRESENT" ? "success" : row.status === "LATE" ? "warning" : "danger"}>{row.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
