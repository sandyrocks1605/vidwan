"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { getSupabaseClient } from "@/lib/supabase/client";
import { useAppSession } from "@/components/app/AppShell";
import { useToast } from "@/components/ui/Toast";
import {
  Badge,
  EmptyState,
  InlineAlert,
  LoadingCard,
  Modal,
  PageHeader,
  StatCard,
} from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatDateTime, isSafeUrl, toInputDateTime } from "@/lib/format";
import { downloadFile } from "@/lib/storage";
import { fetchClasses, fetchRoster, type ClassInfo, type RosterStudent } from "@/lib/data";
import type { Assignment, Submission } from "@/lib/types";
import { AssignmentFormModal, type AssignmentFormValues } from "@/components/features/AssignmentsView";

export default function AssignmentDetailView() {
  const params = useParams<{ id: string }>();
  const assignmentId = params?.id ?? "";
  const { userId } = useAppSession();
  const toast = useToast();

  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [klass, setKlass] = useState<ClassInfo | null>(null);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [editValues, setEditValues] = useState<AssignmentFormValues | null>(null);
  const [reviewing, setReviewing] = useState<{ student: RosterStudent; submission: Submission | null } | null>(null);
  const [marks, setMarks] = useState("");
  const [feedback, setFeedback] = useState("");
  const [savingGrade, setSavingGrade] = useState(false);
  const [gradeError, setGradeError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [filter, setFilter] = useState<"all" | "submitted" | "missing" | "graded">("all");

  const load = useCallback(async () => {
    if (!assignmentId) return;
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [assignmentResult, classList, submissionResult] = await Promise.all([
        supabase.from("assignments").select("*").eq("id", assignmentId).maybeSingle(),
        fetchClasses(supabase),
        supabase.from("submissions").select("*").eq("assignment_id", assignmentId),
      ]);
      if (assignmentResult.error) throw assignmentResult.error;
      if (submissionResult.error) throw submissionResult.error;
      const found = assignmentResult.data as Assignment | null;
      if (!found) {
        setError("This assignment was not found, or you do not manage its class.");
        return;
      }
      setAssignment(found);
      setClasses(classList);
      setKlass(classList.find((item) => item.id === found.class_id) ?? null);
      setRoster(await fetchRoster(supabase, found.class_id));
      setSubmissions((submissionResult.data ?? []) as Submission[]);
    } catch {
      setError("The assignment could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const submissionByStudent = useMemo(() => new Map(submissions.map((item) => [item.student_id, item])), [submissions]);

  const rows = useMemo(() => {
    return roster.map((student) => {
      const submission = submissionByStudent.get(student.student_id) ?? null;
      let bucket: "missing" | "submitted" | "graded" = "missing";
      if (submission) bucket = submission.status === "SUBMITTED" ? "submitted" : "graded";
      return { student, submission, bucket };
    });
  }, [roster, submissionByStudent]);

  const visibleRows = useMemo(() => {
    if (filter === "all") return rows;
    return rows.filter((row) => row.bucket === filter);
  }, [rows, filter]);

  const missingCount = rows.filter((row) => row.bucket === "missing").length;
  const submittedCount = rows.length - missingCount;
  const gradedCount = rows.filter((row) => row.bucket === "graded").length;

  const gradedMarks = submissions
    .filter((item) => item.marks !== null)
    .map((item) => Number(item.marks));
  const averageMarks =
    gradedMarks.length > 0 ? gradedMarks.reduce((sum, value) => sum + value, 0) / gradedMarks.length : null;

  const openReview = (student: RosterStudent, submission: Submission | null) => {
    setReviewing({ student, submission });
    setMarks(submission?.marks !== null && submission?.marks !== undefined ? String(submission.marks) : "");
    setFeedback(submission?.feedback ?? "");
    setGradeError("");
  };

  const saveGrade = async (event: FormEvent) => {
    event.preventDefault();
    if (!reviewing) return;
    const submission = reviewing.submission;
    if (!submission) {
      toast.push("This student has not submitted anything yet.", "error");
      return;
    }
    let marksValue: number | null = null;
    if (marks.trim() !== "") {
      marksValue = Number(marks);
      if (!Number.isFinite(marksValue) || marksValue < 0) {
        setGradeError("Marks must be a number zero or higher.");
        return;
      }
      if (assignment?.max_marks !== null && assignment?.max_marks !== undefined && marksValue > Number(assignment.max_marks)) {
        setGradeError(`Marks cannot be more than the maximum (${assignment.max_marks}).`);
        return;
      }
    }
    setSavingGrade(true);
    setGradeError("");
    try {
      const { error: updateError } = await getSupabaseClient()
        .from("submissions")
        .update({
          marks: marksValue,
          feedback: feedback.trim() || null,
          status: marksValue !== null ? "GRADED" : "RETURNED",
          graded_at: new Date().toISOString(),
          graded_by: userId,
        })
        .eq("id", submission.id);
      if (updateError) throw updateError;
      toast.push(marksValue !== null ? "Marks and feedback saved." : "Feedback returned to the student.");
      setReviewing(null);
      await load();
    } catch (gradeSaveError) {
      setGradeError(gradeSaveError instanceof Error ? gradeSaveError.message : "The grade could not be saved.");
    } finally {
      setSavingGrade(false);
    }
  };

  const downloadSubmission = async (submission: Submission) => {
    if (!submission.file_path) return;
    setBusyId(submission.id);
    try {
      await downloadFile(getSupabaseClient(), submission.file_path, submission.file_name ?? undefined);
    } catch {
      toast.push("The file could not be downloaded.", "error");
    } finally {
      setBusyId("");
    }
  };

  const openEdit = () => {
    if (!assignment) return;
    setEditValues({
      id: assignment.id,
      class_id: assignment.class_id,
      title: assignment.title,
      description: assignment.description,
      instructions: assignment.instructions,
      type: assignment.type,
      due_at: assignment.due_at ? toInputDateTime(assignment.due_at) : "",
      max_marks: assignment.max_marks !== null ? String(assignment.max_marks) : "",
      allow_resubmit: assignment.allow_resubmit,
      reference_url: assignment.reference_url ?? "",
      status: assignment.status,
      quiz_questions: Array.isArray(assignment.quiz_questions) ? assignment.quiz_questions : [],
    });
    setEditOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <LoadingCard lines={2} />
        <LoadingCard lines={5} />
      </div>
    );
  }

  if (!assignment) {
    return (
      <EmptyState
        icon="clipboard"
        title="Assignment not available"
        text={error || "This assignment was not found, or you do not manage its class."}
        action={<Link href="/teacher/assignments" className="btn btn-secondary">Back to assignments</Link>}
      />
    );
  }

  const statusTone = assignment.status === "DRAFT" ? "neutral" : assignment.type === "QUIZ" ? "warning" : "info";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Grading workspace"
        title={assignment.title}
        description={assignment.description || "Review student submissions, award marks and return feedback."}
        actions={
          <>
            <Link href="/teacher/assignments" className="btn btn-secondary">
              <Icon name="arrowLeft" size={15} /> All assignments
            </Link>
            <button type="button" className="btn btn-primary" onClick={openEdit}>
              <Icon name="edit" size={15} /> Edit assignment
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={statusTone}>{assignment.type}</Badge>
        <Badge tone={assignment.status === "PUBLISHED" ? "success" : "neutral"}>
          {assignment.status === "PUBLISHED" ? "Published" : "Draft"}
        </Badge>
        {klass && <Badge>{klass.name}{klass.section ? ` · ${klass.section}` : ""}</Badge>}
        <span className="text-xs text-[var(--app-faint)]">
          {assignment.due_at ? `Due ${formatDateTime(assignment.due_at)}` : "No deadline"} ·{" "}
          {assignment.max_marks !== null ? `${assignment.max_marks} marks` : "Ungraded"}
        </span>
      </div>

      {(assignment.instructions || assignment.reference_url) && (
        <section className="app-card p-5">
          {assignment.instructions && (
            <>
              <h2 className="app-section-title">Instructions</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[var(--app-muted)]">{assignment.instructions}</p>
            </>
          )}
          {assignment.reference_url && isSafeUrl(assignment.reference_url) && (
            <a href={assignment.reference_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#9dc0ff] hover:text-white">
              <Icon name="link" size={13} /> Reference material
            </a>
          )}
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Submitted" value={`${submittedCount}/${rows.length}`} icon="upload" tone="accent" />
        <StatCard label="Evaluated" value={gradedCount} icon="checkCircle" tone="success" />
        <StatCard label="Not submitted" value={missingCount} icon="alert" tone={missingCount > 0 ? "warning" : "default"} />
        <StatCard
          label="Class average"
          value={averageMarks !== null ? `${averageMarks.toFixed(1)}${assignment.max_marks !== null ? ` / ${assignment.max_marks}` : ""}` : "—"}
          icon="award"
        />
      </div>

      <section className="app-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[var(--app-line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="app-section-title">Student submissions</h2>
            <p className="mt-1 text-xs text-[var(--app-muted)]">Click review to grade work and write individual feedback.</p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1">
            {(["all", "submitted", "graded", "missing"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setFilter(option)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition ${
                  filter === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon="users"
              title="No students in this class yet"
              text="Add students to the class roster to start receiving submissions."
              action={<Link href="/teacher/classes" className="btn btn-secondary">Open classes</Link>}
            />
          </div>
        ) : visibleRows.length === 0 ? (
          <p className="p-8 text-center text-sm text-[var(--app-muted)]">No students in this view.</p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Status</th>
                    <th>Submitted</th>
                    <th>Marks</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(({ student, submission, bucket }) => (
                    <tr key={student.student_id}>
                      <td>
                        <p className="font-medium text-[var(--app-text)]">{student.full_name}</p>
                        <p className="text-xs text-[var(--app-faint)]">{student.email}</p>
                      </td>
                      <td>
                        {bucket === "missing" ? (
                          <Badge tone="warning">Not submitted</Badge>
                        ) : bucket === "submitted" ? (
                          <Badge tone="info">Submitted</Badge>
                        ) : submission?.status === "GRADED" ? (
                          <Badge tone="success">Graded</Badge>
                        ) : (
                          <Badge tone="neutral">Feedback returned</Badge>
                        )}
                      </td>
                      <td className="text-xs text-[var(--app-muted)]">
                        {submission ? formatDateTime(submission.updated_at || submission.submitted_at) : "—"}
                      </td>
                      <td className="font-medium">
                        {submission?.marks !== null && submission?.marks !== undefined
                          ? `${submission.marks}${assignment.max_marks !== null ? ` / ${assignment.max_marks}` : ""}`
                          : "—"}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          {submission?.file_path && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => void downloadSubmission(submission)}
                              disabled={busyId === submission.id}
                            >
                              <Icon name="download" size={13} /> File
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openReview(student, submission)}
                            disabled={!submission}
                          >
                            {bucket === "missing" ? "Awaiting" : bucket === "graded" ? "Review" : "Evaluate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 p-4 md:hidden">
              {visibleRows.map(({ student, submission, bucket }) => (
                <div key={student.student_id} className="app-card-soft p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--app-text)]">{student.full_name}</p>
                      <p className="truncate text-xs text-[var(--app-faint)]">{student.email}</p>
                    </div>
                    <Badge tone={bucket === "missing" ? "warning" : bucket === "graded" ? "success" : "info"}>
                      {bucket === "missing" ? "Not submitted" : bucket === "graded" ? "Graded" : "Submitted"}
                    </Badge>
                  </div>
                  {submission && (
                    <p className="mt-2 text-xs text-[var(--app-muted)]">
                      Submitted {formatDateTime(submission.updated_at || submission.submitted_at)}
                      {submission.marks !== null ? ` · ${submission.marks}${assignment.max_marks !== null ? ` / ${assignment.max_marks}` : ""}` : ""}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openReview(student, submission)}
                      disabled={!submission}
                    >
                      {bucket === "missing" ? "Awaiting submission" : bucket === "graded" ? "Review" : "Evaluate"}
                    </button>
                    {submission?.file_path && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void downloadSubmission(submission)}>
                        <Icon name="download" size={13} /> File
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {editValues && (
        <AssignmentFormModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          initial={editValues}
          classes={classes}
          onSaved={load}
        />
      )}

      <Modal
        open={Boolean(reviewing)}
        onClose={savingGrade ? () => {} : () => setReviewing(null)}
        title={reviewing ? `Review: ${reviewing.student.full_name}` : "Review"}
        description={
          reviewing?.submission
            ? `Submitted ${formatDateTime(reviewing.submission.updated_at || reviewing.submission.submitted_at)}`
            : ""
        }
        wide
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setReviewing(null)} disabled={savingGrade}>
              Close
            </button>
            {reviewing?.submission && (
              <button type="submit" form="grade-form" className="btn btn-primary" disabled={savingGrade}>
                {savingGrade ? "Saving…" : marks.trim() !== "" ? "Save grade & return" : "Return feedback"}
              </button>
            )}
          </>
        }
      >
        {!reviewing?.submission ? (
          <InlineAlert tone="warning">This student has not submitted work for this assignment yet.</InlineAlert>
        ) : (
          <form id="grade-form" onSubmit={saveGrade} className="space-y-5">
            {reviewing.submission.content && (
              <div>
                <p className="label">Student response</p>
                <div className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--app-line)] bg-black/25 p-3.5 text-sm leading-6 text-[var(--app-text)]">
                  {reviewing.submission.content}
                </div>
              </div>
            )}

            {assignment.type === "QUIZ" && Array.isArray(assignment.quiz_questions) && assignment.quiz_questions.length > 0 && (
              <div>
                <p className="label">Quiz answers</p>
                <div className="space-y-2">
                  {assignment.quiz_questions.map((question, index) => {
                    const answer = reviewing.submission?.answers?.[index];
                    const correct = answer === question.correct;
                    return (
                      <div key={question.id ?? index} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3">
                        <p className="text-sm font-medium text-[var(--app-text)]">{index + 1}. {question.prompt}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <Badge tone={correct ? "success" : "danger"}>
                            {answer !== undefined && answer !== null && question.options[answer] !== undefined
                              ? `Answered: ${question.options[answer]}`
                              : "Not answered"}
                          </Badge>
                          {!correct && <Badge tone="success">Correct: {question.options[question.correct]}</Badge>}
                          <span className="text-[var(--app-faint)]">{question.marks} marks</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {reviewing.submission.file_path && (
              <div>
                <p className="label">Submitted file</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void downloadSubmission(reviewing.submission as Submission)}
                >
                  <Icon name="download" size={14} /> {reviewing.submission.file_name || "Download file"}
                </button>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
              <div>
                <label className="label" htmlFor="grade-marks">
                  Marks {assignment.max_marks !== null ? `(max ${assignment.max_marks})` : ""}
                </label>
                <input
                  id="grade-marks"
                  type="number"
                  min={0}
                  max={assignment.max_marks ?? undefined}
                  step="0.5"
                  className="input"
                  value={marks}
                  onChange={(event) => setMarks(event.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="text-xs leading-6 text-[var(--app-muted)] sm:pt-7">
                Leave marks empty to return feedback without a grade.
              </div>
            </div>

            <div>
              <label className="label" htmlFor="grade-feedback">Feedback for the student</label>
              <textarea
                id="grade-feedback"
                className="textarea"
                rows={4}
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
                placeholder="What went well? What should the student work on next?"
              />
            </div>

            {gradeError && <InlineAlert tone="error">{gradeError}</InlineAlert>}
          </form>
        )}
      </Modal>
    </div>
  );
}
