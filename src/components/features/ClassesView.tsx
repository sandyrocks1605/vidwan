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
import { Icon } from "@/lib/ui";
import { formatDate } from "@/lib/format";
import { fetchClasses, fetchSubjects, fetchTeacherProfiles, fetchTerms, type ClassInfo } from "@/lib/data";

type SubjectOption = Awaited<ReturnType<typeof fetchSubjects>>[number];
type TermOption = Awaited<ReturnType<typeof fetchTerms>>[number];
type TeacherOption = { user_id: string; name: string };

export type ClassFormValues = {
  id?: string;
  name: string;
  section: string;
  subject_id: string;
  teacher_id: string;
  description: string;
  room: string;
  academic_year: string;
  term_id: string;
};

export const emptyClassForm: ClassFormValues = {
  name: "",
  section: "",
  subject_id: "",
  teacher_id: "",
  description: "",
  room: "",
  academic_year: "",
  term_id: "",
};

export function ClassFormModal({
  open,
  onClose,
  initial,
  subjects,
  terms,
  teachers,
  isAdmin,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial: ClassFormValues;
  subjects: SubjectOption[];
  terms: TermOption[];
  teachers: TeacherOption[];
  isAdmin: boolean;
  onSaved: () => Promise<void> | void;
}) {
  const { userId } = useAppSession();
  const toast = useToast();
  const [form, setForm] = useState<ClassFormValues>(initial);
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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) {
      setError("A class name is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const supabase = getSupabaseClient();
      const payload = {
        name: form.name.trim(),
        section: form.section.trim() || null,
        subject_id: form.subject_id || null,
        teacher_id: (isAdmin ? form.teacher_id : userId) || null,
        description: form.description.trim(),
        room: form.room.trim() || null,
        academic_year: form.academic_year.trim() || null,
        term_id: form.term_id || null,
      };

      if (form.id) {
        const { error: updateError } = await supabase.from("classes").update(payload).eq("id", form.id);
        if (updateError) throw updateError;
        toast.push("Class updated.");
      } else {
        const { error: insertError } = await supabase
          .from("classes")
          .insert({ ...payload, created_by: userId });
        if (insertError) throw insertError;
        toast.push("Class created.");
      }
      await onSaved();
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error && submitError.message
          ? submitError.message
          : "The class could not be saved. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={form.id ? "Edit class" : "Create a class"}
      description="Give the class a clear name, then add students and learning content."
      wide
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="class-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : form.id ? "Save changes" : "Create class"}
          </button>
        </>
      }
    >
      <form id="class-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="class-name">Class name *</label>
          <input
            id="class-name"
            className="input"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="e.g. MUN Foundations"
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="class-section">Section</label>
          <input
            id="class-section"
            className="input"
            value={form.section}
            onChange={(event) => setForm({ ...form, section: event.target.value })}
            placeholder="A / Batch 1"
          />
        </div>
        <div>
          <label className="label" htmlFor="class-subject">Subject</label>
          <select
            id="class-subject"
            className="select"
            value={form.subject_id}
            onChange={(event) => setForm({ ...form, subject_id: event.target.value })}
          >
            <option value="">No subject</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>{subject.name}</option>
            ))}
          </select>
        </div>
        {isAdmin && (
          <div>
            <label className="label" htmlFor="class-teacher">Assigned teacher</label>
            <select
              id="class-teacher"
              className="select"
              value={form.teacher_id}
              onChange={(event) => setForm({ ...form, teacher_id: event.target.value })}
            >
              <option value="">Unassigned</option>
              {teachers.map((teacher) => (
                <option key={teacher.user_id} value={teacher.user_id}>{teacher.name}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor="class-term">Term</label>
          <select
            id="class-term"
            className="select"
            value={form.term_id}
            onChange={(event) => setForm({ ...form, term_id: event.target.value })}
          >
            <option value="">No term</option>
            {terms.map((term) => (
              <option key={term.id} value={term.id}>
                {term.name}{term.year_label ? ` · ${term.year_label}` : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="class-year">Academic year</label>
          <input
            id="class-year"
            className="input"
            value={form.academic_year}
            onChange={(event) => setForm({ ...form, academic_year: event.target.value })}
            placeholder="2026–27"
          />
        </div>
        <div>
          <label className="label" htmlFor="class-room">Room</label>
          <input
            id="class-room"
            className="input"
            value={form.room}
            onChange={(event) => setForm({ ...form, room: event.target.value })}
            placeholder="Room 4 / Studio"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="class-description">Description</label>
          <textarea
            id="class-description"
            className="textarea"
            rows={3}
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="What will students learn in this class?"
          />
        </div>
        {error && <div className="sm:col-span-2"><InlineAlert tone="error">{error}</InlineAlert></div>}
      </form>
    </Modal>
  );
}

export default function ClassesView({ isAdmin = false }: { isAdmin?: boolean }) {
  const { role, permissions } = useAppSession();
  const toast = useToast();
  const canManageClasses = role === "admin" || permissions.can_manage_classes !== false;
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [terms, setTerms] = useState<TermOption[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"active" | "archived" | "all">("active");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClassFormValues>(emptyClassForm);
  const [busyId, setBusyId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ClassInfo | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [classList, subjectList, termList] = await Promise.all([
        fetchClasses(supabase),
        fetchSubjects(supabase),
        fetchTerms(supabase),
      ]);
      setClasses(classList);
      setSubjects(subjectList);
      setTerms(termList);
      if (isAdmin) {
        const profiles = await fetchTeacherProfiles(supabase);
        setTeachers(profiles.map((profile) => ({ user_id: profile.user_id, name: profile.name })));
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Classes could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return classes.filter((item) => {
      if (view === "active" && item.is_archived) return false;
      if (view === "archived" && !item.is_archived) return false;
      if (!term) return true;
      return [item.name, item.section, item.subject_name, item.teacher_name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [classes, search, view]);

  const activeCount = classes.filter((item) => !item.is_archived).length;
  const archivedCount = classes.length - activeCount;
  const totalStudents = classes.reduce((sum, item) => sum + item.student_count, 0);

  const toggleArchive = async (item: ClassInfo) => {
    setBusyId(item.id);
    try {
      const { error: updateError } = await getSupabaseClient()
        .from("classes")
        .update({ is_archived: !item.is_archived })
        .eq("id", item.id);
      if (updateError) throw updateError;
      toast.push(item.is_archived ? "Class restored." : "Class archived.");
      await load();
    } catch {
      toast.push("The class could not be updated.", "error");
    } finally {
      setBusyId("");
    }
  };

  const deleteClass = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const { error: deleteError } = await getSupabaseClient().from("classes").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      toast.push("Class deleted.");
      setDeleteTarget(null);
      await load();
    } catch {
      toast.push("The class could not be deleted.", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAdmin ? "Academic management" : "Teaching workspace"}
        title="Classes"
        description="Create classes, organise sections and choose who teaches each group."
        actions={
          canManageClasses ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditing(emptyClassForm);
                setModalOpen(true);
              }}
            >
              <Icon name="plus" size={16} /> New class
            </button>
          ) : undefined
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {!canManageClasses && (
        <InlineAlert tone="warning">
          Class management is disabled for your teacher account by the administrator. You can still open your classes and view their content.
        </InlineAlert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active classes" value={activeCount} icon="cap" tone="accent" />
        <StatCard label="Archived" value={archivedCount} icon="archive" />
        <StatCard label="Students enrolled" value={totalStudents} icon="users" />
        <StatCard label="Subjects" value={subjects.length} icon="layers" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1">
          {(["active", "archived", "all"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setView(option)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                view === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Search classes…" className="sm:w-72" />
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => <LoadingCard key={item} />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="cap"
          title={search ? "No classes match your search" : view === "archived" ? "No archived classes" : "No classes yet"}
          text={
            search
              ? "Try a different name, subject or teacher."
              : "Create your first class to start adding students, materials and assignments."
          }
          action={
            !search && view !== "archived" && canManageClasses ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditing(emptyClassForm);
                  setModalOpen(true);
                }}
              >
                <Icon name="plus" size={16} /> Create class
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <article key={item.id} className="app-card app-card-hover flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.subject_name && <Badge tone="info">{item.subject_name}</Badge>}
                    {item.section && <Badge>Section {item.section}</Badge>}
                    {item.is_archived && <Badge tone="warning">Archived</Badge>}
                  </div>
                  <h3 className="mt-3 truncate text-base font-semibold tracking-[-0.02em] text-[var(--app-text)]">
                    {item.name}
                  </h3>
                  {item.description && (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-[var(--app-muted)]">{item.description}</p>
                  )}
                </div>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-[#9dc0ff]">
                  <Icon name="cap" size={18} />
                </span>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-white/[0.025] px-3 py-2">
                  <dt className="text-[10px] uppercase tracking-[0.1em] text-[var(--app-faint)]">Students</dt>
                  <dd className="mt-0.5 font-medium text-[var(--app-text)]">{item.student_count}</dd>
                </div>
                <div className="rounded-lg bg-white/[0.025] px-3 py-2">
                  <dt className="text-[10px] uppercase tracking-[0.1em] text-[var(--app-faint)]">Teacher</dt>
                  <dd className="mt-0.5 truncate font-medium text-[var(--app-text)]">{item.teacher_name ?? "Unassigned"}</dd>
                </div>
              </dl>

              <p className="mt-3 text-[11px] text-[var(--app-faint)]">Created {formatDate(item.created_at)}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--app-line)] pt-4">
                <Link href={`/teacher/classes/${item.id}`} className="btn btn-secondary btn-sm">
                  Open class <Icon name="chevronRight" size={13} />
                </Link>
                {canManageClasses && (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setEditing({
                          id: item.id,
                          name: item.name,
                          section: item.section ?? "",
                          subject_id: item.subject_id ?? "",
                          teacher_id: item.teacher_id ?? "",
                          description: item.description,
                          room: item.room ?? "",
                          academic_year: item.academic_year ?? "",
                          term_id: item.term_id ?? "",
                        });
                        setModalOpen(true);
                      }}
                    >
                      <Icon name="edit" size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void toggleArchive(item)}
                      disabled={busyId === item.id}
                    >
                      <Icon name={item.is_archived ? "refresh" : "archive"} size={13} />
                      {item.is_archived ? "Restore" : "Archive"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm ml-auto !text-red-300/70 hover:!text-red-200"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Delete ${item.name}`}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <ClassFormModal
        open={modalOpen && canManageClasses}
        onClose={() => setModalOpen(false)}
        initial={editing}
        subjects={subjects}
        terms={terms}
        teachers={teachers}
        isAdmin={isAdmin}
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this class?"
        text={`"${deleteTarget?.name ?? ""}" and all of its assignments, materials, attendance and rosters will be removed. This cannot be undone. Archive the class instead if you may need it later.`}
        confirmLabel="Delete class"
        busy={busyId === deleteTarget?.id}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void deleteClass()}
      />
    </div>
  );
}
