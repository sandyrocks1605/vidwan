"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { getSupabaseClient } from "@/lib/supabase/client";
import {
  Badge,
  EmptyState,
  InlineAlert,
  LoadingCard,
  Modal,
  PageHeader,
  SearchInput,
  StatCard,
} from "@/components/ui/ui";
import { BarChart, LineChart, ProgressBar, Ring } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { downloadCsv, formatDate } from "@/lib/format";
import { fetchClasses, fetchRoster, type ClassInfo, type RosterStudent } from "@/lib/data";
import {
  computeStudentMetrics,
  gradeLabel,
  trendMeta,
  type PerfAssignment,
  type PerfAttendance,
  type PerfSubmission,
  type StudentMetrics,
} from "@/lib/performance";
import { useToast } from "@/components/ui/Toast";

export default function PerformanceView() {
  const toast = useToast();
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [classId, setClassId] = useState("");
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [assignments, setAssignments] = useState<PerfAssignment[]>([]);
  const [submissions, setSubmissions] = useState<PerfSubmission[]>([]);
  const [attendance, setAttendance] = useState<PerfAttendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingClass, setLoadingClass] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<{ student: RosterStudent; metrics: StudentMetrics } | null>(null);

  const loadClasses = useCallback(async () => {
    try {
      const list = (await fetchClasses(getSupabaseClient())).filter((item) => !item.is_archived);
      setClasses(list);
      if (list.length > 0) setClassId((current) => current || list[0].id);
    } catch {
      setError("Classes could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadClasses);
  }, [loadClasses]);

  const loadClass = useCallback(async () => {
    if (!classId) return;
    setLoadingClass(true);
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [rosterList, assignmentResult, attendanceResult] = await Promise.all([
        fetchRoster(supabase, classId),
        supabase.from("assignments").select("id, title, class_id, max_marks, due_at, type, created_at").eq("class_id", classId).order("created_at", { ascending: true }),
        supabase.from("attendance").select("student_id, class_id, date, status").eq("class_id", classId).order("date", { ascending: false }).limit(5000),
      ]);
      if (assignmentResult.error) throw assignmentResult.error;
      if (attendanceResult.error) throw attendanceResult.error;
      const list = (assignmentResult.data ?? []) as PerfAssignment[];
      setRoster(rosterList);
      setAssignments(list);
      setAttendance((attendanceResult.data ?? []) as PerfAttendance[]);
      if (list.length > 0) {
        const { data: subData, error: subError } = await supabase
          .from("submissions")
          .select("assignment_id, student_id, marks, status, submitted_at, updated_at")
          .in("assignment_id", list.map((item) => item.id));
        if (subError) throw subError;
        setSubmissions((subData ?? []) as PerfSubmission[]);
      } else {
        setSubmissions([]);
      }
    } catch {
      setError("Performance data could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoadingClass(false);
    }
  }, [classId]);

  useEffect(() => {
    void Promise.resolve().then(loadClass);
  }, [loadClass]);

  const rows = useMemo(
    () =>
      roster
        .map((student) => ({
          student,
          metrics: computeStudentMetrics(student.student_id, assignments, submissions, attendance),
        }))
        .sort((a, b) => (b.metrics.averageScore ?? -1) - (a.metrics.averageScore ?? -1)),
    [roster, assignments, submissions, attendance]
  );

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) =>
      [row.student.full_name, row.student.email].some((value) => value.toLowerCase().includes(term))
    );
  }, [rows, search]);

  const scoredRows = rows.filter((row) => row.metrics.averageScore !== null);
  const classAverage = scoredRows.length > 0 ? scoredRows.reduce((sum, row) => sum + (row.metrics.averageScore ?? 0), 0) / scoredRows.length : null;
  const classCompletion = rows.length > 0 ? rows.reduce((sum, row) => sum + row.metrics.completionPct, 0) / rows.length : 0;
  const attendanceRows = rows.filter((row) => row.metrics.attendancePct !== null);
  const classAttendance = attendanceRows.length > 0 ? attendanceRows.reduce((sum, row) => sum + (row.metrics.attendancePct ?? 0), 0) / attendanceRows.length : null;
  const supportCount = rows.filter(
    (row) =>
      (row.metrics.attendancePct !== null && row.metrics.attendancePct < 75) ||
      (row.metrics.averageScore !== null && row.metrics.averageScore < 40) ||
      row.metrics.missingCount >= 2
  ).length;

  const completionChart = useMemo(
    () =>
      assignments.slice(-8).map((assignment) => {
        const submitted = submissions.filter((item) => item.assignment_id === assignment.id && item.status !== "MISSING").length;
        return { label: assignment.title.length > 12 ? `${assignment.title.slice(0, 11)}…` : assignment.title, value: roster.length ? Math.round((submitted / roster.length) * 100) : 0 };
      }),
    [assignments, submissions, roster.length]
  );

  const scoreTrend = useMemo(() => {
    const points: Array<{ label: string; value: number }> = [];
    assignments.forEach((assignment, index) => {
      if (!assignment.max_marks) return;
      const marked = submissions.filter((item) => item.assignment_id === assignment.id && item.marks !== null);
      if (marked.length === 0) return;
      const average = marked.reduce((sum, item) => sum + (Number(item.marks) / Number(assignment.max_marks)) * 100, 0) / marked.length;
      points.push({ label: `A${index + 1}`, value: Math.round(average) });
    });
    return points.slice(-10);
  }, [assignments, submissions]);

  const studentChart = useMemo(
    () =>
      scoredRows.slice(0, 10).map((row) => ({
        label: row.student.full_name.split(" ")[0],
        value: Math.round(row.metrics.averageScore ?? 0),
      })),
    [scoredRows]
  );

  const exportReport = () => {
    const className = classes.find((item) => item.id === classId)?.name ?? "class";
    const header = ["Student", "Email", "Average %", "Grade", "Submitted", "Total assignments", "Completion %", "Attendance %", "Missing", "Trend"];
    const body = rows.map((row) => [
      row.student.full_name,
      row.student.email,
      row.metrics.averageScore !== null ? row.metrics.averageScore.toFixed(1) : "",
      gradeLabel(row.metrics.averageScore),
      row.metrics.submittedCount,
      row.metrics.totalAssignments,
      Math.round(row.metrics.completionPct),
      row.metrics.attendancePct !== null ? Math.round(row.metrics.attendancePct) : "",
      row.metrics.missingCount,
      row.metrics.trend ?? "",
    ]);
    downloadCsv(`vidwan-performance-${className.replace(/\s+/g, "-").toLowerCase()}.csv`, [header, ...body]);
    toast.push("Performance report exported.");
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <LoadingCard lines={2} />
        <LoadingCard lines={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Academic insights"
        title="Performance"
        description="See marks, assignment completion, attendance and improvement for every student in a class."
        actions={
          <button type="button" className="btn btn-secondary" onClick={exportReport} disabled={rows.length === 0}>
            <Icon name="download" size={15} /> Export report
          </button>
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {classes.length === 0 ? (
        <EmptyState icon="chart" title="No active classes yet" text="Create a class with students to see performance insights." />
      ) : (
        <>
          <div className="app-card flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
            <div className="sm:w-80">
              <label className="label" htmlFor="perf-class">Class</label>
              <select id="perf-class" className="select" value={classId} onChange={(event) => setClassId(event.target.value)}>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
                ))}
              </select>
            </div>
            <SearchInput value={search} onChange={setSearch} placeholder="Search students…" className="sm:w-64" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Class average"
              value={classAverage !== null ? `${Math.round(classAverage)}%` : "—"}
              hint={classAverage !== null ? `Grade ${gradeLabel(classAverage)}` : "No graded work yet"}
              icon="award"
              tone="accent"
            />
            <StatCard label="Assignment completion" value={`${Math.round(classCompletion)}%`} icon="clipboard" tone="success" />
            <StatCard
              label="Attendance"
              value={classAttendance !== null ? `${Math.round(classAttendance)}%` : "—"}
              hint={attendanceRows.length > 0 ? `${attendanceRows.length} students tracked` : "No attendance yet"}
              icon="checkSquare"
            />
            <StatCard label="Students needing support" value={supportCount} icon="alert" tone={supportCount > 0 ? "warning" : "default"} />
          </div>

          {loadingClass ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <LoadingCard lines={4} />
              <LoadingCard lines={4} />
            </div>
          ) : roster.length === 0 ? (
            <EmptyState icon="users" title="No students in this class" text="Add students to the class roster to see their academic progress." />
          ) : (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                <section className="app-card p-5">
                  <h2 className="app-section-title">Class average over time</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">Average percentage per assignment that has been graded.</p>
                  <div className="mt-4">
                    {scoreTrend.length > 0 ? (
                      <LineChart points={scoreTrend} max={100} formatValue={(value) => `${value}%`} />
                    ) : (
                      <p className="py-10 text-center text-xs text-[var(--app-faint)]">No graded work yet. Grades will appear here once you evaluate submissions.</p>
                    )}
                  </div>
                </section>
                <section className="app-card p-5">
                  <h2 className="app-section-title">Assignment completion</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">Percentage of the class that submitted each of the latest assignments.</p>
                  <div className="mt-4">
                    {completionChart.length > 0 ? (
                      <BarChart data={completionChart} formatValue={(value) => `${value}%`} />
                    ) : (
                      <p className="py-10 text-center text-xs text-[var(--app-faint)]">No assignments yet for this class.</p>
                    )}
                  </div>
                </section>
              </div>

              {studentChart.length > 0 && (
                <section className="app-card p-5">
                  <h2 className="app-section-title">Student average scores</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">Average graded score across all assignments. Hover a bar to see the exact value.</p>
                  <div className="mt-4">
                    <BarChart data={studentChart} formatValue={(value) => `${value}%`} height={150} />
                  </div>
                </section>
              )}

              <section className="app-card overflow-hidden">
                <div className="border-b border-[var(--app-line)] p-4 sm:p-5">
                  <h2 className="app-section-title">Student progress</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">Select a student to see individual marks, attendance and improvement.</p>
                </div>
                {filteredRows.length === 0 ? (
                  <p className="p-8 text-center text-sm text-[var(--app-muted)]">No students match “{search}”.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Average score</th>
                          <th>Assignments</th>
                          <th>Attendance</th>
                          <th>Missing</th>
                          <th>Trend</th>
                          <th className="text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRows.map(({ student, metrics }) => {
                          const trend = trendMeta(metrics.trend);
                          return (
                            <tr key={student.student_id}>
                              <td>
                                <p className="font-medium text-[var(--app-text)]">{student.full_name}</p>
                                <p className="text-xs text-[var(--app-faint)]">{student.email}</p>
                              </td>
                              <td>
                                {metrics.averageScore !== null ? (
                                  <div className="min-w-[110px]">
                                    <div className="flex items-center gap-2">
                                      <span className="font-medium text-[var(--app-text)]">{Math.round(metrics.averageScore)}%</span>
                                      <Badge tone={metrics.averageScore >= 70 ? "success" : metrics.averageScore >= 40 ? "info" : "warning"}>
                                        {gradeLabel(metrics.averageScore)}
                                      </Badge>
                                    </div>
                                    <ProgressBar
                                      value={metrics.averageScore}
                                      className="mt-1.5"
                                      tone={metrics.averageScore >= 70 ? "success" : metrics.averageScore >= 40 ? "accent" : "warning"}
                                    />
                                  </div>
                                ) : (
                                  <span className="text-xs text-[var(--app-faint)]">No grades</span>
                                )}
                              </td>
                              <td>
                                <span className="font-medium text-[var(--app-text)]">{metrics.submittedCount}/{metrics.totalAssignments}</span>
                                <span className="ml-1.5 text-xs text-[var(--app-faint)]">({Math.round(metrics.completionPct)}%)</span>
                              </td>
                              <td>
                                {metrics.attendancePct !== null ? (
                                  <Badge tone={metrics.attendancePct >= 75 ? "success" : "warning"}>{Math.round(metrics.attendancePct)}%</Badge>
                                ) : (
                                  <span className="text-xs text-[var(--app-faint)]">—</span>
                                )}
                              </td>
                              <td>{metrics.missingCount}</td>
                              <td><Badge tone={trend.tone}>{trend.label}</Badge></td>
                              <td className="text-right">
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetail({ student, metrics })}>
                                  View
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? detail.student.full_name : "Student"}
        description={detail ? `${detail.student.email} · ${classes.find((item) => item.id === classId)?.name ?? ""}` : ""}
        wide
        footer={<button type="button" className="btn btn-primary" onClick={() => setDetail(null)}>Close</button>}
      >
        {detail && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-center gap-8 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-5">
              <Ring value={detail.metrics.averageScore ?? 0} label="Average score" tone={(detail.metrics.averageScore ?? 0) >= 70 ? "success" : (detail.metrics.averageScore ?? 0) >= 40 ? "accent" : "warning"} />
              <Ring value={detail.metrics.completionPct} label="Completion" />
              <Ring value={detail.metrics.attendancePct ?? 0} label="Attendance" tone={(detail.metrics.attendancePct ?? 0) >= 75 ? "success" : "warning"} />
              <div className="text-center">
                <p className="text-2xl font-semibold text-[var(--app-text)]">{detail.metrics.missingCount}</p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--app-faint)]">Missing work</p>
              </div>
            </div>

            {detail.metrics.series.length > 1 && (
              <div>
                <p className="label">Improvement over time</p>
                <div className="app-card-soft p-4">
                  <LineChart points={detail.metrics.series} max={100} formatValue={(value) => `${value}%`} height={140} />
                </div>
              </div>
            )}

            <div>
              <p className="label">Marks and feedback</p>
              {detail.metrics.graded.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--app-line)] p-5 text-center text-xs text-[var(--app-faint)]">
                  No graded work yet for this student.
                </p>
              ) : (
                <div className="space-y-2">
                  {detail.metrics.graded.slice().reverse().map((item) => (
                    <div key={item.submission.assignment_id} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium text-[var(--app-text)]">{item.assignment.title}</p>
                        <Badge tone={item.pct >= 70 ? "success" : item.pct >= 40 ? "info" : "warning"}>
                          {item.submission.marks}/{item.assignment.max_marks} · {Math.round(item.pct)}%
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--app-faint)]">
                        {item.assignment.type} · {formatDate(item.at)}
                      </p>
                      {detail.metrics.graded.find((point) => point.submission.assignment_id === item.submission.assignment_id) &&
                        item.submission.marks !== null && (
                          <p className="mt-1.5 text-xs leading-5 text-[var(--app-muted)]">
                            {item.submission.status === "GRADED" ? "Graded" : "Feedback returned"}
                          </p>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="label">Attendance summary</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="app-card-soft p-3 text-center">
                  <p className="text-lg font-semibold text-emerald-300">{detail.metrics.presentCount}</p>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--app-faint)]">Present</p>
                </div>
                <div className="app-card-soft p-3 text-center">
                  <p className="text-lg font-semibold text-amber-300">{detail.metrics.lateCount}</p>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--app-faint)]">Late</p>
                </div>
                <div className="app-card-soft p-3 text-center">
                  <p className="text-lg font-semibold text-red-300">{detail.metrics.absentCount}</p>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--app-faint)]">Absent</p>
                </div>
                <div className="app-card-soft p-3 text-center">
                  <p className="text-lg font-semibold text-[var(--app-text)]">{detail.metrics.attendanceRecords}</p>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--app-faint)]">Records</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
