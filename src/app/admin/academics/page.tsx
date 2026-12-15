"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";

import AppShell from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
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
import { Icon } from "@/lib/ui";
import { formatDate } from "@/lib/format";
import type { AcademicTerm, Subject } from "@/lib/types";

type SubjectForm = { name: string; code: string; description: string };
type TermForm = { name: string; year_label: string; start_date: string; end_date: string; is_current: boolean };

const emptySubject: SubjectForm = { name: "", code: "", description: "" };
const emptyTerm: TermForm = { name: "", year_label: "", start_date: "", end_date: "", is_current: false };

export default function AdminAcademicsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"subjects" | "terms">("subjects");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [classCounts, setClassCounts] = useState<{ bySubject: Map<string, number>; byTerm: Map<string, number>; total: number }>({ bySubject: new Map(), byTerm: new Map(), total: 0 });
  const [teacherSubjects, setTeacherSubjects] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const [subjectModal, setSubjectModal] = useState<{ open: boolean; target: Subject | null }>({ open: false, target: null });
  const [subjectForm, setSubjectForm] = useState<SubjectForm>(emptySubject);
  const [subjectError, setSubjectError] = useState("");
  const [savingSubject, setSavingSubject] = useState(false);
  const [deleteSubjectTarget, setDeleteSubjectTarget] = useState<Subject | null>(null);

  const [termModal, setTermModal] = useState<{ open: boolean; target: AcademicTerm | null }>({ open: false, target: null });
  const [termForm, setTermForm] = useState<TermForm>(emptyTerm);
  const [termError, setTermError] = useState("");
  const [savingTerm, setSavingTerm] = useState(false);
  const [deleteTermTarget, setDeleteTermTarget] = useState<AcademicTerm | null>(null);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [subjectRes, termRes, classRes, teacherRes] = await Promise.all([
        supabase.from("subjects").select("*").order("name", { ascending: true }),
        supabase.from("academic_terms").select("*").order("created_at", { ascending: false }),
        supabase.from("classes").select("id, subject_id, term_id"),
        supabase.from("teacher_profiles").select("subjects"),
      ]);
      const firstError = [subjectRes, termRes, classRes, teacherRes].find((res) => res.error)?.error;
      if (firstError) throw firstError;
      setSubjects((subjectRes.data ?? []) as Subject[]);
      setTerms((termRes.data ?? []) as AcademicTerm[]);
      const bySubject = new Map<string, number>();
      const byTerm = new Map<string, number>();
      ((classRes.data ?? []) as Array<{ subject_id: string | null; term_id: string | null }>).forEach((row) => {
        if (row.subject_id) bySubject.set(row.subject_id, (bySubject.get(row.subject_id) ?? 0) + 1);
        if (row.term_id) byTerm.set(row.term_id, (byTerm.get(row.term_id) ?? 0) + 1);
      });
      setClassCounts({ bySubject, byTerm, total: (classRes.data ?? []).length });
      setTeacherSubjects(((teacherRes.data ?? []) as Array<{ subjects: string[] | null }>).filter((row) => (row.subjects ?? []).length > 0).length);
    } catch {
      setError("Academic data could not be loaded. Make sure the database upgrade has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const filteredSubjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return subjects;
    return subjects.filter((item) => [item.name, item.code ?? "", item.description ?? ""].some((value) => value.toLowerCase().includes(term)));
  }, [subjects, search]);

  const currentTerm = terms.find((term) => term.is_current) ?? null;

  const openSubjectModal = (target: Subject | null) => {
    setSubjectForm(target ? { name: target.name, code: target.code ?? "", description: target.description ?? "" } : emptySubject);
    setSubjectError("");
    setSubjectModal({ open: true, target });
  };

  const saveSubject = async (event: FormEvent) => {
    event.preventDefault();
    setSubjectError("");
    if (!subjectForm.name.trim()) {
      setSubjectError("A subject name is required.");
      return;
    }
    setSavingSubject(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim() || null,
        description: subjectForm.description.trim() || null,
      };
      const result = subjectModal.target
        ? await supabase.from("subjects").update(payload).eq("id", subjectModal.target.id)
        : await supabase.from("subjects").insert({ ...payload, created_by: undefined });
      if (result.error) {
        throw new Error(result.error.code === "23505" ? "A subject with this name already exists." : result.error.message);
      }
      toast.push(subjectModal.target ? "Subject updated." : "Subject created.");
      setSubjectModal({ open: false, target: null });
      await load();
    } catch (saveError) {
      setSubjectError(saveError instanceof Error ? saveError.message : "The subject could not be saved.");
    } finally {
      setSavingSubject(false);
    }
  };

  const deleteSubject = async () => {
    if (!deleteSubjectTarget) return;
    setBusyId(deleteSubjectTarget.id);
    try {
      const { error: deleteError } = await getSupabaseClient().from("subjects").delete().eq("id", deleteSubjectTarget.id);
      if (deleteError) throw deleteError;
      toast.push(`Subject “${deleteSubjectTarget.name}” deleted.`);
      setDeleteSubjectTarget(null);
      await load();
    } catch (deleteErr) {
      toast.push(deleteErr instanceof Error ? deleteErr.message : "The subject could not be deleted.", "error");
    } finally {
      setBusyId("");
    }
  };

  const openTermModal = (target: AcademicTerm | null) => {
    setTermForm(
      target
        ? {
            name: target.name,
            year_label: target.year_label ?? "",
            start_date: target.start_date ?? "",
            end_date: target.end_date ?? "",
            is_current: target.is_current,
          }
        : emptyTerm
    );
    setTermError("");
    setTermModal({ open: true, target });
  };

  const saveTerm = async (event: FormEvent) => {
    event.preventDefault();
    setTermError("");
    if (!termForm.name.trim()) {
      setTermError("A term name is required.");
      return;
    }
    if (termForm.start_date && termForm.end_date && termForm.end_date < termForm.start_date) {
      setTermError("The end date cannot be before the start date.");
      return;
    }
    setSavingTerm(true);
    try {
      const supabase = getSupabaseClient();
      if (termForm.is_current) {
        const { error: clearError } = await supabase.from("academic_terms").update({ is_current: false }).eq("is_current", true);
        if (clearError) throw clearError;
      }
      const payload = {
        name: termForm.name.trim(),
        year_label: termForm.year_label.trim() || null,
        start_date: termForm.start_date || null,
        end_date: termForm.end_date || null,
        is_current: termForm.is_current,
      };
      const result = termModal.target
        ? await supabase.from("academic_terms").update(payload).eq("id", termModal.target.id)
        : await supabase.from("academic_terms").insert(payload);
      if (result.error) throw new Error(result.error.message);
      toast.push(termModal.target ? "Term updated." : "Term created.");
      setTermModal({ open: false, target: null });
      await load();
    } catch (saveError) {
      setTermError(saveError instanceof Error ? saveError.message : "The term could not be saved.");
    } finally {
      setSavingTerm(false);
    }
  };

  const makeCurrent = async (term: AcademicTerm) => {
    setBusyId(term.id);
    try {
      const supabase = getSupabaseClient();
      const { error: clearError } = await supabase.from("academic_terms").update({ is_current: false }).eq("is_current", true);
      if (clearError) throw clearError;
      const { error: setError2 } = await supabase.from("academic_terms").update({ is_current: true }).eq("id", term.id);
      if (setError2) throw setError2;
      toast.push(`“${term.name}” is now the current term.`);
      await load();
    } catch (updateError) {
      toast.push(updateError instanceof Error ? updateError.message : "The current term could not be changed.", "error");
    } finally {
      setBusyId("");
    }
  };

  const deleteTerm = async () => {
    if (!deleteTermTarget) return;
    setBusyId(deleteTermTarget.id);
    try {
      const { error: deleteError } = await getSupabaseClient().from("academic_terms").delete().eq("id", deleteTermTarget.id);
      if (deleteError) throw deleteError;
      toast.push(`Term “${deleteTermTarget.name}” deleted.`);
      setDeleteTermTarget(null);
      await load();
    } catch (deleteErr) {
      toast.push(deleteErr instanceof Error ? deleteErr.message : "The term could not be deleted.", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <AppShell role="admin">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Academics"
          title="Academic management"
          description="Organise subjects, academic years and terms. Classes, timetables, exams and assignments are managed from their own pages."
          actions={
            <>
              <Link href="/admin/classes" className="btn btn-secondary"><Icon name="cap" size={15} /> Classes</Link>
              <button type="button" className="btn btn-primary" onClick={() => (tab === "subjects" ? openSubjectModal(null) : openTermModal(null))}>
                <Icon name="plus" size={15} /> {tab === "subjects" ? "New subject" : "New term"}
              </button>
            </>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Subjects" value={subjects.length} icon="book" tone="accent" />
          <StatCard label="Academic terms" value={terms.length} hint={currentTerm ? `Current: ${currentTerm.name}${currentTerm.year_label ? ` (${currentTerm.year_label})` : ""}` : "No current term set"} icon="calendar" />
          <StatCard label="Total classes" value={classCounts.total} icon="cap" />
          <StatCard label="Teachers with subjects" value={teacherSubjects} icon="users" tone="success" />
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1 sm:w-fit">
          {(["subjects", "terms"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setTab(option)}
              className={`flex-1 rounded-lg px-4 py-1.5 text-xs font-medium capitalize transition sm:flex-none ${tab === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"}`}
            >
              {option === "subjects" ? `Subjects (${subjects.length})` : `Terms (${terms.length})`}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
        ) : tab === "subjects" ? (
          <>
            {subjects.length > 0 && <SearchInput value={search} onChange={setSearch} placeholder="Search subjects…" className="sm:max-w-xs" />}
            {filteredSubjects.length === 0 ? (
              <EmptyState
                icon="book"
                title={subjects.length === 0 ? "No subjects yet" : "No subjects match your search"}
                text={subjects.length === 0 ? "Create subjects like Mathematics, English or Global Politics so classes and teachers can be organised under them." : "Try a different search term."}
                action={subjects.length === 0 ? <button type="button" className="btn btn-primary" onClick={() => openSubjectModal(null)}><Icon name="plus" size={15} /> New subject</button> : undefined}
              />
            ) : (
              <div className="app-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Subject</th>
                        <th>Code</th>
                        <th>Description</th>
                        <th>Classes</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSubjects.map((subject) => (
                        <tr key={subject.id}>
                          <td className="font-medium text-[var(--app-text)]">{subject.name}</td>
                          <td>{subject.code ? <Badge>{subject.code}</Badge> : <span className="text-xs text-[var(--app-faint)]">—</span>}</td>
                          <td className="max-w-[320px] text-xs text-[var(--app-muted)]">{subject.description || "—"}</td>
                          <td>{classCounts.bySubject.get(subject.id) ?? 0}</td>
                          <td>
                            <div className="flex justify-end gap-1">
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openSubjectModal(subject)}>Edit</button>
                              <button type="button" className="btn btn-ghost btn-sm !text-red-300 hover:!bg-red-400/10" onClick={() => setDeleteSubjectTarget(subject)}>Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : terms.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="No academic terms yet"
            text="Add terms such as “Term 1” or “2026–27 Semester 1”. Mark one as current so classes and reports default to it."
            action={<button type="button" className="btn btn-primary" onClick={() => openTermModal(null)}><Icon name="plus" size={15} /> New term</button>}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {terms.map((term) => (
              <article key={term.id} className="app-card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold tracking-[-0.02em] text-[var(--app-text)]">{term.name}</h3>
                    <p className="mt-0.5 text-xs text-[var(--app-faint)]">{term.year_label || "No academic year"}</p>
                  </div>
                  {term.is_current && <Badge tone="success">Current</Badge>}
                </div>
                <div className="mt-4 space-y-1.5 text-xs text-[var(--app-muted)]">
                  <p className="flex items-center gap-2"><Icon name="calendar" size={14} className="text-[var(--app-faint)]" /> {formatDate(term.start_date)} → {formatDate(term.end_date)}</p>
                  <p className="flex items-center gap-2"><Icon name="cap" size={14} className="text-[var(--app-faint)]" /> {classCounts.byTerm.get(term.id) ?? 0} class{classCounts.byTerm.get(term.id) === 1 ? "" : "es"} in this term</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--app-line)] pt-4">
                  {!term.is_current && (
                    <button type="button" className="btn btn-primary btn-sm" disabled={busyId === term.id} onClick={() => void makeCurrent(term)}>
                      Set as current
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openTermModal(term)}>Edit</button>
                  <button type="button" className="btn btn-ghost btn-sm !text-red-300 hover:!bg-red-400/10" onClick={() => setDeleteTermTarget(term)}>Delete</button>
                </div>
              </article>
            ))}
          </div>
        )}

        <Modal
          open={subjectModal.open}
          onClose={savingSubject ? () => {} : () => setSubjectModal({ open: false, target: null })}
          title={subjectModal.target ? "Edit subject" : "New subject"}
          description="Subjects group classes and help teachers organise what they teach."
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setSubjectModal({ open: false, target: null })} disabled={savingSubject}>Cancel</button>
              <button type="submit" form="subject-form" className="btn btn-primary" disabled={savingSubject}>{savingSubject ? "Saving…" : subjectModal.target ? "Save changes" : "Create subject"}</button>
            </>
          }
        >
          <form id="subject-form" onSubmit={saveSubject} className="space-y-4">
            <div>
              <label className="label" htmlFor="sub-name">Subject name *</label>
              <input id="sub-name" className="input" value={subjectForm.name} onChange={(event) => setSubjectForm({ ...subjectForm, name: event.target.value })} placeholder="e.g. Global Politics" required />
            </div>
            <div>
              <label className="label" htmlFor="sub-code">Code</label>
              <input id="sub-code" className="input" value={subjectForm.code} onChange={(event) => setSubjectForm({ ...subjectForm, code: event.target.value })} placeholder="e.g. POL-101" />
            </div>
            <div>
              <label className="label" htmlFor="sub-desc">Description</label>
              <textarea id="sub-desc" rows={3} className="textarea" value={subjectForm.description} onChange={(event) => setSubjectForm({ ...subjectForm, description: event.target.value })} placeholder="What does this subject cover?" />
            </div>
            {subjectError && <InlineAlert tone="error">{subjectError}</InlineAlert>}
          </form>
        </Modal>

        <Modal
          open={termModal.open}
          onClose={savingTerm ? () => {} : () => setTermModal({ open: false, target: null })}
          title={termModal.target ? "Edit term" : "New academic term"}
          description="Terms define the academic calendar used by classes, timetables and reports."
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setTermModal({ open: false, target: null })} disabled={savingTerm}>Cancel</button>
              <button type="submit" form="term-form" className="btn btn-primary" disabled={savingTerm}>{savingTerm ? "Saving…" : termModal.target ? "Save changes" : "Create term"}</button>
            </>
          }
        >
          <form id="term-form" onSubmit={saveTerm} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="term-name">Term name *</label>
              <input id="term-name" className="input" value={termForm.name} onChange={(event) => setTermForm({ ...termForm, name: event.target.value })} placeholder="e.g. Term 1" required />
            </div>
            <div>
              <label className="label" htmlFor="term-year">Academic year</label>
              <input id="term-year" className="input" value={termForm.year_label} onChange={(event) => setTermForm({ ...termForm, year_label: event.target.value })} placeholder="e.g. 2026–27" />
            </div>
            <div>
              <label className="label" htmlFor="term-start">Start date</label>
              <input id="term-start" type="date" className="input" value={termForm.start_date} onChange={(event) => setTermForm({ ...termForm, start_date: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="term-end">End date</label>
              <input id="term-end" type="date" className="input" value={termForm.end_date} onChange={(event) => setTermForm({ ...termForm, end_date: event.target.value })} />
            </div>
            <label className="flex items-center gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3 text-sm text-[var(--app-text)] sm:col-span-2">
              <input type="checkbox" checked={termForm.is_current} onChange={(event) => setTermForm({ ...termForm, is_current: event.target.checked })} className="h-4 w-4 accent-[#7aa7ff]" />
              <span>Set as the current term<span className="block text-[11px] text-[var(--app-faint)]">This will replace the previous current term.</span></span>
            </label>
            {termError && <div className="sm:col-span-2"><InlineAlert tone="error">{termError}</InlineAlert></div>}
          </form>
        </Modal>

        <ConfirmDialog
          open={Boolean(deleteSubjectTarget)}
          title="Delete this subject?"
          text={deleteSubjectTarget ? `“${deleteSubjectTarget.name}” will be removed. Classes under this subject stay, but will no longer show a subject until reassigned.` : ""}
          confirmLabel="Delete subject"
          busy={busyId === deleteSubjectTarget?.id}
          onCancel={() => setDeleteSubjectTarget(null)}
          onConfirm={() => void deleteSubject()}
        />

        <ConfirmDialog
          open={Boolean(deleteTermTarget)}
          title="Delete this term?"
          text={deleteTermTarget ? `“${deleteTermTarget.name}” will be removed. Classes linked to it will no longer show a term.` : ""}
          confirmLabel="Delete term"
          busy={busyId === deleteTermTarget?.id}
          onCancel={() => setDeleteTermTarget(null)}
          onConfirm={() => void deleteTerm()}
        />
      </div>
    </AppShell>
  );
}
