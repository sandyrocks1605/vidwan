"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";

import { getSupabaseClient } from "@/lib/supabase/client";
import { useAppSession } from "@/components/app/AppShell";
import { useToast } from "@/components/ui/Toast";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  LoadingCard,
  Modal,
  PageHeader,
  SearchInput,
  StatCard,
} from "@/components/ui/ui";
import { ProgressBar } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { formatDateTime, isSafeUrl, toInputDateTime } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Assignment, QuizQuestion } from "@/lib/types";

export type AssignmentFormValues = {
  id?: string;
  class_id: string;
  title: string;
  description: string;
  instructions: string;
  type: Assignment["type"];
  due_at: string;
  max_marks: string;
  allow_resubmit: boolean;
  reference_url: string;
  status: Assignment["status"];
  quiz_questions: QuizQuestion[];
};

export function blankAssignment(classId = ""): AssignmentFormValues {
  return {
    class_id: classId,
    title: "",
    description: "",
    instructions: "",
    type: "ASSIGNMENT",
    due_at: "",
    max_marks: "100",
    allow_resubmit: false,
    reference_url: "",
    status: "PUBLISHED",
    quiz_questions: [],
  };
}

function newQuestion(): QuizQuestion {
  return { id: crypto.randomUUID(), prompt: "", options: ["", "", "", ""], correct: 0, marks: 1 };
}

export function AssignmentFormModal({
  open,
  onClose,
  initial,
  classes,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial: AssignmentFormValues;
  classes: ClassInfo[];
  onSaved: () => Promise<void> | void;
}) {
  const { userId } = useAppSession();
  const toast = useToast();
  const [form, setForm] = useState<AssignmentFormValues>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      void Promise.resolve().then(() => {
        setForm(initial);
        setError("");
      });
    }
  }, [open, initial]);

  const updateQuestion = (index: number, patch: Partial<QuizQuestion>) => {
    setForm((current) => ({
      ...current,
      quiz_questions: current.quiz_questions.map((question, qIndex) =>
        qIndex === index ? { ...question, ...patch } : question
      ),
    }));
  };

  const updateOption = (qIndex: number, oIndex: number, value: string) => {
    setForm((current) => ({
      ...current,
      quiz_questions: current.quiz_questions.map((question, index) =>
        index === qIndex
          ? { ...question, options: question.options.map((option, i) => (i === oIndex ? value : option)) }
          : question
      ),
    }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return setError("A title is required.");
    if (!form.class_id) return setError("Choose a class for this work.");
    if (form.reference_url.trim() && !isSafeUrl(form.reference_url.trim())) {
      return setError("The reference link must start with http:// or https://.");
    }

    let questions: QuizQuestion[] = [];
    let maxMarks: number | null = form.max_marks.trim() === "" ? null : Number(form.max_marks);

    if (form.type === "QUIZ") {
      if (form.quiz_questions.length === 0) return setError("Add at least one quiz question.");
      for (const [index, question] of form.quiz_questions.entries()) {
        const filled = question.options.map((option) => option.trim()).filter(Boolean);
        if (!question.prompt.trim()) return setError(`Question ${index + 1} needs a prompt.`);
        if (filled.length < 2) return setError(`Question ${index + 1} needs at least two answer options.`);
        if (!Number.isFinite(question.marks) || question.marks <= 0) {
          return setError(`Question ${index + 1} needs marks greater than zero.`);
        }
        if (question.correct >= filled.length || !question.options[question.correct]?.trim()) {
          return setError(`Choose a valid correct answer for question ${index + 1}.`);
        }
      }
      questions = form.quiz_questions.map((question) => ({
        ...question,
        prompt: question.prompt.trim(),
        options: question.options.map((option) => option.trim()).filter(Boolean),
      }));
      maxMarks = questions.reduce((sum, question) => sum + question.marks, 0);
    } else if (maxMarks !== null && (!Number.isFinite(maxMarks) || maxMarks <= 0)) {
      return setError("Maximum marks must be a positive number.");
    }

    setBusy(true);
    setError("");
    try {
      const supabase = getSupabaseClient();
      const payload = {
        class_id: form.class_id,
        title: form.title.trim(),
        description: form.description.trim(),
        instructions: form.instructions.trim(),
        type: form.type,
        due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
        max_marks: maxMarks,
        allow_resubmit: form.allow_resubmit,
        reference_url: form.reference_url.trim() || null,
        status: form.status,
        quiz_questions: questions,
      };
      if (form.id) {
        const { error: updateError } = await supabase.from("assignments").update(payload).eq("id", form.id);
        if (updateError) throw updateError;
        toast.push("Assignment updated.");
      } else {
        const { error: insertError } = await supabase
          .from("assignments")
          .insert({ ...payload, created_by: userId });
        if (insertError) throw insertError;
        toast.push(form.status === "PUBLISHED" ? "Assignment published." : "Draft saved.");
      }
      await onSaved();
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The assignment could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={form.id ? "Edit assignment" : "Create assignment"}
      description="Assign work to a class, set marks and a deadline, and publish when ready."
      wide
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="assignment-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : form.id ? "Save changes" : form.status === "PUBLISHED" ? "Publish assignment" : "Save draft"}
          </button>
        </>
      }
    >
      <form id="assignment-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="asg-title">Title *</label>
          <input
            id="asg-title"
            className="input"
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
            placeholder="e.g. Position paper: UNSC reform"
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="asg-class">Class *</label>
          <select
            id="asg-class"
            className="select"
            value={form.class_id}
            onChange={(event) => setForm({ ...form, class_id: event.target.value })}
            required
          >
            <option value="">Choose a class…</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="asg-type">Type</label>
          <select
            id="asg-type"
            className="select"
            value={form.type}
            onChange={(event) => {
              const nextType = event.target.value as Assignment["type"];
              setForm({
                ...form,
                type: nextType,
                quiz_questions: nextType === "QUIZ" && form.quiz_questions.length === 0 ? [newQuestion()] : form.quiz_questions,
              });
            }}
          >
            <option value="ASSIGNMENT">Assignment</option>
            <option value="QUIZ">Quiz (auto-graded)</option>
            <option value="TEST">Test / examination</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="asg-description">Description</label>
          <textarea
            id="asg-description"
            className="textarea"
            rows={2}
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="What is this work about?"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="asg-instructions">Instructions for students</label>
          <textarea
            id="asg-instructions"
            className="textarea"
            rows={4}
            value={form.instructions}
            onChange={(event) => setForm({ ...form, instructions: event.target.value })}
            placeholder="Step-by-step guidance, format, word count, grading criteria…"
          />
        </div>
        <div>
          <label className="label" htmlFor="asg-due">Deadline</label>
          <input
            id="asg-due"
            type="datetime-local"
            className="input"
            value={form.due_at}
            onChange={(event) => setForm({ ...form, due_at: event.target.value })}
          />
        </div>
        <div>
          <label className="label" htmlFor="asg-marks">Maximum marks</label>
          <input
            id="asg-marks"
            type="number"
            min={1}
            step="0.5"
            className="input"
            value={form.type === "QUIZ" ? String(form.quiz_questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0)) : form.max_marks}
            onChange={(event) => setForm({ ...form, max_marks: event.target.value })}
            disabled={form.type === "QUIZ"}
          />
        </div>
        <div>
          <label className="label" htmlFor="asg-reference">Reference link (optional)</label>
          <input
            id="asg-reference"
            type="url"
            className="input"
            value={form.reference_url}
            onChange={(event) => setForm({ ...form, reference_url: event.target.value })}
            placeholder="https://…"
          />
        </div>
        <div>
          <label className="label" htmlFor="asg-status">Visibility</label>
          <select
            id="asg-status"
            className="select"
            value={form.status}
            onChange={(event) => setForm({ ...form, status: event.target.value as Assignment["status"] })}
          >
            <option value="PUBLISHED">Published to students</option>
            <option value="DRAFT">Draft (hidden)</option>
          </select>
        </div>
        <label className="flex items-center gap-2.5 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3 text-sm text-[var(--app-text)] sm:col-span-2">
          <input
            type="checkbox"
            checked={form.allow_resubmit}
            onChange={(event) => setForm({ ...form, allow_resubmit: event.target.checked })}
            className="h-4 w-4 accent-[#7aa7ff]"
          />
          Allow students to update their submission until it is graded
        </label>

        {form.type === "QUIZ" && (
          <div className="sm:col-span-2 space-y-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-[var(--app-text)]">Quiz questions</p>
                <p className="text-xs text-[var(--app-muted)]">Students answer these online and Vidwan grades them automatically.</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setForm({ ...form, quiz_questions: [...form.quiz_questions, newQuestion()] })}
              >
                <Icon name="plus" size={13} /> Add question
              </button>
            </div>
            {form.quiz_questions.length === 0 && (
              <p className="text-xs text-[var(--app-faint)]">No questions yet. Add your first question.</p>
            )}
            {form.quiz_questions.map((question, qIndex) => (
              <div key={question.id} className="rounded-xl border border-[var(--app-line)] bg-[#0a1120]/70 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--app-faint)]">Question {qIndex + 1}</p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm !text-red-300/70 hover:!text-red-200"
                    onClick={() =>
                      setForm({ ...form, quiz_questions: form.quiz_questions.filter((_, index) => index !== qIndex) })
                    }
                    aria-label={`Remove question ${qIndex + 1}`}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
                <input
                  className="input mt-2"
                  value={question.prompt}
                  onChange={(event) => updateQuestion(qIndex, { prompt: event.target.value })}
                  placeholder="Question prompt"
                  aria-label={`Question ${qIndex + 1} prompt`}
                />
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {question.options.map((option, oIndex) => (
                    <label key={oIndex} className="flex items-center gap-2 rounded-lg border border-[var(--app-line)] bg-white/[0.02] px-2.5 py-1.5">
                      <input
                        type="radio"
                        name={`correct-${question.id}`}
                        checked={question.correct === oIndex}
                        onChange={() => updateQuestion(qIndex, { correct: oIndex })}
                        className="h-3.5 w-3.5 accent-[#7aa7ff]"
                        aria-label={`Mark option ${oIndex + 1} correct`}
                      />
                      <input
                        className="w-full bg-transparent text-xs text-[var(--app-text)] outline-none placeholder:text-[#56657d]"
                        value={option}
                        onChange={(event) => updateOption(qIndex, oIndex, event.target.value)}
                        placeholder={`Option ${oIndex + 1}${oIndex < 2 ? " *" : " (optional)"}`}
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <label className="text-xs text-[var(--app-muted)]" htmlFor={`marks-${question.id}`}>Marks</label>
                  <input
                    id={`marks-${question.id}`}
                    type="number"
                    min={1}
                    step="0.5"
                    className="input !w-24 !py-1.5"
                    value={question.marks}
                    onChange={(event) => updateQuestion(qIndex, { marks: Number(event.target.value) || 0 })}
                  />
                  <span className="text-[11px] text-[var(--app-faint)]">Selected radio = correct answer</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {error && <div className="sm:col-span-2"><InlineAlert tone="error">{error}</InlineAlert></div>}
      </form>
    </Modal>
  );
}

export default function AssignmentsView() {
  const toast = useToast();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [submissionCounts, setSubmissionCounts] = useState<Map<string, { submitted: number; graded: number }>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AssignmentFormValues>(blankAssignment());
  const [deleteTarget, setDeleteTarget] = useState<Assignment | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [assignmentResult, classList, submissionResult] = await Promise.all([
        supabase.from("assignments").select("*").order("created_at", { ascending: false }),
        fetchClasses(supabase),
        supabase.from("submissions").select("assignment_id, status"),
      ]);
      if (assignmentResult.error) throw assignmentResult.error;
      if (submissionResult.error) throw submissionResult.error;
      setAssignments((assignmentResult.data ?? []) as Assignment[]);
      setClasses(classList);
      const map = new Map<string, { submitted: number; graded: number }>();
      (submissionResult.data ?? []).forEach((row: { assignment_id: string; status: string }) => {
        const current = map.get(row.assignment_id) ?? { submitted: 0, graded: 0 };
        current.submitted += 1;
        if (row.status === "GRADED" || row.status === "RETURNED") current.graded += 1;
        map.set(row.assignment_id, current);
      });
      setSubmissionCounts(map);
      setNow(Date.now());
    } catch {
      setError("Assignments could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    const params = new URLSearchParams(window.location.search);
    const classId = params.get("class");
    if (classId) void Promise.resolve().then(() => setClassFilter(classId));
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return assignments.filter((item) => {
      if (classFilter && item.class_id !== classFilter) return false;
      if (typeFilter && item.type !== typeFilter) return false;
      if (!term) return true;
      return item.title.toLowerCase().includes(term) || item.description.toLowerCase().includes(term);
    });
  }, [assignments, search, classFilter, typeFilter]);

  const openCreate = () => {
    setEditing(blankAssignment(classFilter || classes[0]?.id || ""));
    setModalOpen(true);
  };

  const openEdit = (item: Assignment) => {
    setEditing({
      id: item.id,
      class_id: item.class_id,
      title: item.title,
      description: item.description,
      instructions: item.instructions,
      type: item.type,
      due_at: item.due_at ? toInputDateTime(item.due_at) : "",
      max_marks: item.max_marks !== null ? String(item.max_marks) : "",
      allow_resubmit: item.allow_resubmit,
      reference_url: item.reference_url ?? "",
      status: item.status,
      quiz_questions: Array.isArray(item.quiz_questions) ? item.quiz_questions : [],
    });
    setModalOpen(true);
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const { error: deleteError } = await getSupabaseClient().from("assignments").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      toast.push("Assignment deleted.");
      setDeleteTarget(null);
      await load();
    } catch {
      toast.push("The assignment could not be deleted.", "error");
    } finally {
      setBusy(false);
    }
  };

  const overdueCount = assignments.filter(
    (item) => item.status === "PUBLISHED" && item.due_at && new Date(item.due_at).getTime() < now
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment"
        title="Assignments"
        description="Create assignments, tests and auto-graded quizzes. Track submissions and return feedback to students."
        actions={
          <button type="button" className="btn btn-primary" onClick={openCreate} disabled={classes.length === 0}>
            <Icon name="plus" size={16} /> New assignment
          </button>
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {classes.length === 0 && !loading && (
        <InlineAlert tone="warning">Create a class first, then add assignments for it.</InlineAlert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total assignments" value={assignments.length} icon="clipboard" tone="accent" />
        <StatCard label="Published" value={assignments.filter((item) => item.status === "PUBLISHED").length} icon="checkCircle" tone="success" />
        <StatCard label="Drafts" value={assignments.filter((item) => item.status === "DRAFT").length} icon="file" />
        <StatCard label="Past deadline" value={overdueCount} icon="clock" tone="warning" />
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_200px_160px]">
        <SearchInput value={search} onChange={setSearch} placeholder="Search assignments…" />
        <select className="select" value={classFilter} onChange={(event) => setClassFilter(event.target.value)} aria-label="Filter by class">
          <option value="">All classes</option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
          ))}
        </select>
        <select className="select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by type">
          <option value="">All types</option>
          <option value="ASSIGNMENT">Assignment</option>
          <option value="QUIZ">Quiz</option>
          <option value="TEST">Test</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="clipboard"
          title={search || classFilter || typeFilter ? "No assignments match your filters" : "No assignments yet"}
          text="Create an assignment, quiz or test and share it with a class."
          action={
            classes.length > 0 ? (
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={15} /> New assignment
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const klass = classMap.get(item.class_id);
            const counts = submissionCounts.get(item.id) ?? { submitted: 0, graded: 0 };
            const total = klass?.student_count ?? 0;
            const pct = total > 0 ? Math.round((counts.submitted / total) * 100) : 0;
            const overdue = item.due_at ? new Date(item.due_at).getTime() < now : false;
            return (
              <article key={item.id} className="app-card app-card-hover p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={item.type === "QUIZ" ? "warning" : item.type === "TEST" ? "danger" : "info"}>{item.type}</Badge>
                      {item.status === "DRAFT" ? <Badge>Draft</Badge> : overdue ? <Badge tone="warning">Past deadline</Badge> : <Badge tone="success">Open</Badge>}
                      <Badge>{klass ? `${klass.name}${klass.section ? ` · ${klass.section}` : ""}` : "Class"}</Badge>
                    </div>
                    <h3 className="mt-2.5 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)] sm:text-lg">{item.title}</h3>
                    {item.description && <p className="mt-1 line-clamp-2 max-w-2xl text-sm leading-6 text-[var(--app-muted)]">{item.description}</p>}
                    <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--app-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon name="clock" size={13} className="text-[var(--app-faint)]" />
                        {item.due_at ? `Due ${formatDateTime(item.due_at)}` : "No deadline"}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Icon name="award" size={13} className="text-[var(--app-faint)]" />
                        {item.max_marks !== null ? `${item.max_marks} marks` : "Ungraded"}
                      </span>
                      {item.allow_resubmit && <span>Resubmission allowed</span>}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col gap-3 lg:w-64 lg:border-l lg:border-[var(--app-line)] lg:pl-5">
                    <div>
                      <div className="flex items-center justify-between text-xs text-[var(--app-muted)]">
                        <span>Submissions</span>
                        <span className="font-medium text-[var(--app-text)]">{counts.submitted}/{total}</span>
                      </div>
                      <ProgressBar value={pct} className="mt-2" tone={pct === 100 ? "success" : "accent"} />
                      <p className="mt-1.5 text-[11px] text-[var(--app-faint)]">{counts.graded} evaluated</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Link href={`/teacher/assignments/${item.id}`} className="btn btn-primary btn-sm">
                        View submissions
                      </Link>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(item)}>
                        <Icon name="edit" size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm !text-red-300/70 hover:!text-red-200"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete ${item.title}`}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <AssignmentFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initial={editing}
        classes={classes}
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this assignment?"
        text={deleteTarget ? `"${deleteTarget.title}" and all student submissions for it will be deleted. This cannot be undone.` : ""}
        confirmLabel="Delete assignment"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
