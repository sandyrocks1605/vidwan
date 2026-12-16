"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import AppShell, { useAppSession } from "@/components/app/AppShell";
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
import { Icon } from "@/lib/ui";
import { formatBytes, formatDateTime, isSafeUrl } from "@/lib/format";
import { downloadFile, removeFile, sanitizeFileName, uploadFile, validateFile } from "@/lib/storage";
import type { Assignment, QuizQuestion, Submission } from "@/lib/types";

const FILE_RULES = [".pdf", ".doc", ".docx", ".ppt", ".pptx", ".txt", "image/*", ".zip"];

export default function StudentAssignmentDetailPage() {
  const params = useParams<{ id: string }>();
  const assignmentId = params?.id ?? "";
  const { userId } = useAppSession();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState("");
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyDownload, setBusyDownload] = useState(false);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    if (!assignmentId) return;
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [assignmentResult, submissionResult] = await Promise.all([
        supabase.from("assignments").select("*").eq("id", assignmentId).maybeSingle(),
        supabase.from("submissions").select("*").eq("assignment_id", assignmentId).eq("student_id", userId).maybeSingle(),
      ]);
      if (assignmentResult.error) throw assignmentResult.error;
      if (submissionResult.error) throw submissionResult.error;
      const found = assignmentResult.data as Assignment | null;
      if (!found || found.status !== "PUBLISHED") {
        setError("This assignment is not available for your account.");
        return;
      }
      setAssignment(found);
      setSubmission((submissionResult.data as Submission | null) ?? null);
      setNow(Date.now());
    } catch {
      setError("This assignment could not be loaded. Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, [assignmentId, userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    if (!submission) return;
    void Promise.resolve().then(() => {
      setContent(submission.content ?? "");
      if (Array.isArray(submission.answers)) {
        const next: Record<number, number> = {};
        submission.answers.forEach((value, index) => {
          if (typeof value === "number") next[index] = value;
        });
        setAnswers(next);
      }
    });
  }, [submission]);

  const questions: QuizQuestion[] = useMemo(
    () => (assignment && Array.isArray(assignment.quiz_questions) ? assignment.quiz_questions : []),
    [assignment]
  );

  const duePassed = assignment?.due_at ? new Date(assignment.due_at).getTime() < now : false;
  const canEditSubmission = Boolean(
    submission &&
      assignment?.allow_resubmit &&
      submission.status !== "GRADED" &&
      !duePassed
  );
  const canSubmitFirst = !submission && (!duePassed || !assignment?.due_at);
  const formVisible = !submission || editing;

  const submitWork = async (event: FormEvent) => {
    event.preventDefault();
    if (!assignment) return;
    setFormError("");

    const isQuiz = assignment.type === "QUIZ" && questions.length > 0;
    let answerArray: number[] | null = null;
    let computedMarks: number | null = null;
    let computedFeedback: string | null = null;

    if (isQuiz) {
      for (let index = 0; index < questions.length; index += 1) {
        if (answers[index] === undefined) {
          setFormError(`Please answer question ${index + 1}.`);
          return;
        }
      }
      answerArray = questions.map((_, index) => answers[index]);
      let earned = 0;
      let correctCount = 0;
      questions.forEach((question, index) => {
        if (answers[index] === question.correct) {
          earned += Number(question.marks) || 0;
          correctCount += 1;
        }
      });
      computedMarks = earned;
      computedFeedback = `Auto-graded: ${correctCount} of ${questions.length} correct.`;
    } else {
      const hasText = content.trim().length > 0;
      if (!hasText && !file && !submission?.file_path) {
        setFormError("Write your response or attach a file before submitting.");
        return;
      }
      if (file) {
        const fileError = validateFile(file, FILE_RULES);
        if (fileError) {
          setFormError(fileError);
          return;
        }
      }
    }

    setSubmitting(true);
    let uploadedPath: string | null = null;
    try {
      const supabase = getSupabaseClient();
      let filePath: string | null | undefined;
      let fileName: string | null | undefined;
      let fileSize: number | null | undefined;

      if (file) {
        uploadedPath = `submissions/${assignment.id}/${userId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;
        await uploadFile(supabase, uploadedPath, file);
        filePath = uploadedPath;
        fileName = file.name;
        fileSize = file.size;
      }

      const basePayload: Record<string, unknown> = {
        content: content.trim() || null,
        answers: answerArray,
        submitted_at: new Date().toISOString(),
      };
      if (filePath !== undefined) {
        basePayload.file_path = filePath;
        basePayload.file_name = fileName;
        basePayload.file_size = fileSize;
      }

      if (submission) {
        const updatePayload: Record<string, unknown> = { ...basePayload };
        if (isQuiz && answerArray) {
          let earned = 0;
          questions.forEach((question, index) => {
            if (answers[index] === question.correct) earned += Number(question.marks) || 0;
          });
          updatePayload.marks = earned;
        }
        const { error: updateError } = await supabase
          .from("submissions")
          .update(updatePayload)
          .eq("id", submission.id);
        if (updateError) throw updateError;
        if (uploadedPath && submission.file_path && submission.file_path !== uploadedPath) {
          await removeFile(supabase, submission.file_path);
        }
        toast.push("Your submission was updated.");
      } else {
        const { error: insertError } = await supabase.from("submissions").insert({
          ...basePayload,
          assignment_id: assignment.id,
          student_id: userId,
          status: isQuiz ? "GRADED" : "SUBMITTED",
          marks: computedMarks,
          feedback: computedFeedback,
          graded_at: isQuiz ? new Date().toISOString() : null,
        });
        if (insertError) throw insertError;
        toast.push(isQuiz ? "Quiz submitted and graded." : "Assignment submitted.");
      }

      setEditing(false);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (submitError) {
      if (uploadedPath) await removeFile(getSupabaseClient(), uploadedPath);
      setFormError(submitError instanceof Error ? submitError.message : "Your work could not be submitted. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const downloadSubmission = async () => {
    if (!submission?.file_path) return;
    setBusyDownload(true);
    try {
      await downloadFile(getSupabaseClient(), submission.file_path, submission.file_name ?? undefined);
    } catch {
      toast.push("The file could not be downloaded.", "error");
    } finally {
      setBusyDownload(false);
    }
  };

  if (loading) {
    return (
      <AppShell role="student">
        <div className="space-y-4">
          <LoadingCard lines={2} />
          <LoadingCard lines={5} />
        </div>
      </AppShell>
    );
  }

  if (!assignment) {
    return (
      <AppShell role="student">
        <EmptyState
          icon="clipboard"
          title="Assignment not available"
          text={error || "This assignment is not available for your account."}
          action={<Link href="/student/assignments" className="btn btn-secondary">Back to assignments</Link>}
        />
      </AppShell>
    );
  }

  const isQuiz = assignment.type === "QUIZ" && questions.length > 0;
  const statusTone =
    submission?.status === "GRADED"
      ? "success"
      : submission?.status === "RETURNED"
        ? "neutral"
        : submission
          ? "info"
          : duePassed
            ? "danger"
            : "warning";
  const statusText = submission
    ? submission.status === "SUBMITTED"
      ? "Submitted · awaiting evaluation"
      : submission.status === "GRADED"
        ? "Graded"
        : "Feedback returned"
    : duePassed
      ? "Deadline passed · not submitted"
      : "To do";

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Assignment"
          title={assignment.title}
          description={assignment.description || "Read the instructions and submit your work below."}
          actions={
            <Link href="/student/assignments" className="btn btn-secondary">
              <Icon name="arrowLeft" size={15} /> All assignments
            </Link>
          }
        />

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={assignment.type === "QUIZ" ? "warning" : assignment.type === "TEST" ? "danger" : "info"}>{assignment.type}</Badge>
          <Badge tone={statusTone}>{statusText}</Badge>
          <span className="text-xs text-[var(--app-faint)]">
            {assignment.due_at ? `Due ${formatDateTime(assignment.due_at)}` : "No deadline"} ·{" "}
            {assignment.max_marks !== null ? `${assignment.max_marks} marks` : "Ungraded"}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Your marks"
            value={
              submission?.marks !== null && submission?.marks !== undefined
                ? `${submission.marks}${assignment.max_marks !== null ? ` / ${assignment.max_marks}` : ""}`
                : "—"
            }
            hint={submission?.marks !== null && submission?.marks !== undefined && assignment.max_marks ? `${Math.round((Number(submission.marks) / Number(assignment.max_marks)) * 100)}%` : "Not graded yet"}
            icon="award"
            tone="accent"
          />
          <StatCard
            label="Submitted"
            value={submission ? formatDateTime(submission.updated_at || submission.submitted_at) : "Not yet"}
            icon="upload"
          />
          <StatCard
            label="Resubmission"
            value={assignment.allow_resubmit ? (canEditSubmission ? "Allowed" : "Closed") : "Not allowed"}
            hint={assignment.allow_resubmit ? (duePassed ? "Deadline has passed" : "Until the work is graded") : undefined}
            icon="refresh"
          />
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

        {submission && (
          <section className="app-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="app-section-title">Your submission</h2>
              {canEditSubmission && !editing && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setFormError(""); setEditing(true); }}>
                  <Icon name="edit" size={13} /> Edit submission
                </button>
              )}
            </div>

            {submission.feedback && (
              <div className={`mt-4 rounded-xl border p-4 ${submission.status === "GRADED" ? "border-emerald-300/20 bg-emerald-300/[0.05]" : "border-[var(--app-line)] bg-white/[0.02]"}`}>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--app-faint)]">Teacher feedback</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--app-text)]">{submission.feedback}</p>
                {submission.graded_at && <p className="mt-2 text-[11px] text-[var(--app-faint)]">Returned {formatDateTime(submission.graded_at)}</p>}
              </div>
            )}

            {submission.content && (
              <div className="mt-4">
                <p className="label">Your written response</p>
                <div className="whitespace-pre-wrap rounded-xl border border-[var(--app-line)] bg-black/20 p-4 text-sm leading-7 text-[var(--app-text)]">
                  {submission.content}
                </div>
              </div>
            )}

            {isQuiz && Array.isArray(submission.answers) && submission.answers.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="label">Your answers</p>
                {questions.map((question, index) => {
                  const answer = submission.answers?.[index];
                  const correct = answer === question.correct;
                  return (
                    <div key={question.id ?? index} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-sm font-medium text-[var(--app-text)]">{index + 1}. {question.prompt}</p>
                        <Badge tone={correct ? "success" : "danger"}>{correct ? "Correct" : "Incorrect"}</Badge>
                      </div>
                      <p className="mt-2 text-xs text-[var(--app-muted)]">
                        Your answer: {answer !== undefined && question.options[answer] !== undefined ? question.options[answer] : "Not answered"}
                      </p>
                      {!correct && <p className="mt-1 text-xs text-emerald-200/80">Correct answer: {question.options[question.correct]}</p>}
                    </div>
                  );
                })}
              </div>
            )}

            {submission.file_path && (
              <div className="mt-4">
                <p className="label">Attached file</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void downloadSubmission()} disabled={busyDownload}>
                  <Icon name="download" size={14} /> {submission.file_name || "Download file"} {submission.file_size ? `· ${formatBytes(submission.file_size)}` : ""}
                </button>
              </div>
            )}
          </section>
        )}

        {formVisible && (
          <section className="app-card p-5">
            <h2 className="app-section-title">{submission ? "Update your submission" : "Submit your work"}</h2>
            <p className="mt-1 text-xs text-[var(--app-muted)]">
              {isQuiz
                ? "Choose one answer for each question. The quiz is graded automatically when you submit."
                : "Write your answer and/or attach a file. Accepted files: PDF, Word, PowerPoint, images, TXT and ZIP up to 25 MB."}
            </p>

            {!canSubmitFirst && !canEditSubmission && !submission && duePassed && (
              <div className="mt-4">
                <InlineAlert tone="warning">The deadline for this assignment has passed. Contact your teacher if you need an extension.</InlineAlert>
              </div>
            )}

            {(canSubmitFirst || canEditSubmission || (submission && editing)) && (
              <form onSubmit={submitWork} className="mt-5 space-y-5">
                {isQuiz ? (
                  <div className="space-y-4">
                    {questions.map((question, index) => (
                      <fieldset key={question.id ?? index} className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                        <legend className="px-1 text-sm font-medium text-[var(--app-text)]">
                          {index + 1}. {question.prompt} <span className="ml-1 text-xs font-normal text-[var(--app-faint)]">({question.marks} mark{Number(question.marks) === 1 ? "" : "s"})</span>
                        </legend>
                        <div className="mt-3 grid gap-2">
                          {question.options.map((option, optionIndex) => (
                            <label
                              key={optionIndex}
                              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition ${
                                answers[index] === optionIndex
                                  ? "border-[#7aa7ff]/50 bg-[#7aa7ff]/[0.10] text-white"
                                  : "border-[var(--app-line)] text-[var(--app-muted)] hover:border-[var(--app-line-strong)]"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q-${index}`}
                                checked={answers[index] === optionIndex}
                                onChange={() => setAnswers((current) => ({ ...current, [index]: optionIndex }))}
                                className="h-4 w-4 accent-[#7aa7ff]"
                              />
                              {option}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    ))}
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="label" htmlFor="sub-content">Written response</label>
                      <textarea
                        id="sub-content"
                        className="textarea"
                        rows={7}
                        value={content}
                        onChange={(event) => setContent(event.target.value)}
                        placeholder="Type your response here…"
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="sub-file">Attach a file {submission?.file_path ? "(optional replacement)" : "(optional)"}</label>
                      <input
                        ref={fileRef}
                        id="sub-file"
                        type="file"
                        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                        accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.zip,image/*"
                        className="input file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:text-white"
                      />
                      <p className="mt-1.5 text-xs text-[var(--app-faint)]">
                        Maximum 25 MB.{file ? ` Selected: ${file.name} (${formatBytes(file.size)})` : ""}
                        {submission?.file_path && !file ? " Leave empty to keep your current file." : ""}
                      </p>
                    </div>
                  </>
                )}

                {formError && <InlineAlert tone="error">{formError}</InlineAlert>}

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--app-line)] pt-4">
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    <Icon name="upload" size={15} /> {submitting ? "Submitting…" : submission ? "Save changes" : isQuiz ? "Submit quiz" : "Submit assignment"}
                  </button>
                  {editing && (
                    <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)} disabled={submitting}>
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
