export type PerfAssignment = {
  id: string;
  title: string;
  class_id: string;
  max_marks: number | null;
  due_at: string | null;
  type: string;
  created_at: string;
};

export type PerfSubmission = {
  assignment_id: string;
  student_id: string;
  marks: number | null;
  status: string;
  submitted_at?: string;
  updated_at?: string;
};

export type PerfAttendance = {
  student_id: string;
  class_id?: string;
  date: string;
  status: string;
};

export type GradedPoint = {
  assignment: PerfAssignment;
  submission: PerfSubmission;
  pct: number;
  at: string;
};

export type StudentMetrics = {
  studentId: string;
  graded: GradedPoint[];
  averageScore: number | null;
  submittedCount: number;
  totalAssignments: number;
  completionPct: number;
  attendancePct: number | null;
  attendanceRecords: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  missingCount: number;
  trend: "improving" | "declining" | "steady" | null;
  series: Array<{ label: string; value: number }>;
};

export function scorePercent(submission: PerfSubmission | null | undefined, assignment: PerfAssignment | null | undefined) {
  if (!submission || !assignment) return null;
  if (submission.marks === null || submission.marks === undefined) return null;
  if (!assignment.max_marks || Number(assignment.max_marks) <= 0) return null;
  return Math.max(0, Math.min(100, (Number(submission.marks) / Number(assignment.max_marks)) * 100));
}

export function computeStudentMetrics(
  studentId: string,
  assignments: PerfAssignment[],
  submissions: PerfSubmission[],
  attendance: PerfAttendance[]
): StudentMetrics {
  const assignmentMap = new Map(assignments.map((assignment) => [assignment.id, assignment]));
  const ownSubmissions = submissions.filter((submission) => submission.student_id === studentId);
  const submissionMap = new Map(ownSubmissions.map((submission) => [submission.assignment_id, submission]));

  const graded: GradedPoint[] = [];
  ownSubmissions.forEach((submission) => {
    const assignment = assignmentMap.get(submission.assignment_id);
    const pct = scorePercent(submission, assignment);
    if (assignment && pct !== null) {
      graded.push({
        assignment,
        submission,
        pct,
        at: submission.updated_at ?? submission.submitted_at ?? assignment.created_at,
      });
    }
  });
  graded.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const averageScore =
    graded.length > 0 ? graded.reduce((sum, item) => sum + item.pct, 0) / graded.length : null;

  const submittedCount = assignments.filter((assignment) => {
    const submission = submissionMap.get(assignment.id);
    return Boolean(submission && (submission.status === "SUBMITTED" || submission.status === "GRADED" || submission.status === "RETURNED"));
  }).length;

  const totalAssignments = assignments.length;
  const completionPct = totalAssignments > 0 ? (submittedCount / totalAssignments) * 100 : 0;
  const missingCount = totalAssignments - submittedCount;

  const ownAttendance = attendance.filter((row) => row.student_id === studentId);
  const presentCount = ownAttendance.filter((row) => row.status === "PRESENT").length;
  const lateCount = ownAttendance.filter((row) => row.status === "LATE").length;
  const absentCount = ownAttendance.filter((row) => row.status === "ABSENT").length;
  const attendanceRecords = ownAttendance.length;
  const attendancePct =
    attendanceRecords > 0 ? ((presentCount + lateCount) / attendanceRecords) * 100 : null;

  let trend: StudentMetrics["trend"] = null;
  if (graded.length >= 2) {
    const recent = graded.slice(-6);
    const mid = Math.max(1, Math.floor(recent.length / 2));
    const first = recent.slice(0, mid);
    const second = recent.slice(mid);
    const firstAvg = first.reduce((sum, item) => sum + item.pct, 0) / first.length;
    const secondAvg = second.reduce((sum, item) => sum + item.pct, 0) / second.length;
    const diff = secondAvg - firstAvg;
    trend = diff >= 5 ? "improving" : diff <= -5 ? "declining" : "steady";
  }

  const series = graded.slice(-8).map((item, index) => ({
    label: `#${index + 1}`,
    value: Math.round(item.pct),
  }));

  return {
    studentId,
    graded,
    averageScore,
    submittedCount,
    totalAssignments,
    completionPct,
    attendancePct,
    attendanceRecords,
    presentCount,
    lateCount,
    absentCount,
    missingCount,
    trend,
    series,
  };
}

export function gradeLabel(pct: number | null) {
  if (pct === null) return "—";
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B";
  if (pct >= 60) return "C";
  if (pct >= 40) return "D";
  return "Needs support";
}

export function trendMeta(trend: StudentMetrics["trend"]) {
  if (trend === "improving") return { label: "Improving", tone: "success" as const };
  if (trend === "declining") return { label: "Needs attention", tone: "warning" as const };
  if (trend === "steady") return { label: "Steady", tone: "info" as const };
  return { label: "New", tone: "neutral" as const };
}
