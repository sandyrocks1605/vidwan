"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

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
import { fetchClasses, fetchSubjects, fetchTeacherProfiles, type ClassInfo } from "@/lib/data";
import type { Subject, TeacherProfile } from "@/lib/types";

type TeacherForm = { name: string; email: string; password: string };
type Perms = { can_create_students: boolean; can_manage_classes: boolean; can_create_meetings: boolean; can_publish_announcements: boolean };

const defaultPerms: Perms = { can_create_students: true, can_manage_classes: true, can_create_meetings: true, can_publish_announcements: true };
const PAGE_SIZE = 20;
const permLabels: Array<{ key: keyof Perms; label: string; help: string }> = [
  { key: "can_create_students", label: "Create student accounts", help: "Add students directly from the teacher workspace." },
  { key: "can_manage_classes", label: "Manage classes", help: "Create classes, rosters and groups." },
  { key: "can_create_meetings", label: "Create Google Meet sessions", help: "Schedule online classes with Google Meet." },
  { key: "can_publish_announcements", label: "Publish announcements", help: "Send class and institution announcements." },
];

function toPerms(raw: Record<string, boolean> | undefined): Perms {
  return {
    can_create_students: raw?.can_create_students !== false,
    can_manage_classes: raw?.can_manage_classes !== false,
    can_create_meetings: raw?.can_create_meetings !== false,
    can_publish_announcements: raw?.can_publish_announcements !== false,
  };
}

export default function AdminTeachersPage() {
  const toast = useToast();
  const [teachers, setTeachers] = useState<TeacherProfile[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ACTIVE" | "INACTIVE">("all");
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<TeacherForm>({ name: "", email: "", password: "" });
  const [createSubjects, setCreateSubjects] = useState<string[]>([]);
  const [createPerms, setCreatePerms] = useState<Perms>(defaultPerms);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState<TeacherProfile | null>(null);
  const [editForm, setEditForm] = useState<TeacherForm>({ name: "", email: "", password: "" });
  const [editSubjects, setEditSubjects] = useState<string[]>([]);
  const [editPerms, setEditPerms] = useState<Perms>(defaultPerms);
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [resetTarget, setResetTarget] = useState<TeacherProfile | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<TeacherProfile | null>(null);
  const [busyId, setBusyId] = useState("");
  const [viewTarget, setViewTarget] = useState<TeacherProfile | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [teacherList, classList, subjectList] = await Promise.all([
        fetchTeacherProfiles(supabase),
        fetchClasses(supabase),
        fetchSubjects(supabase),
      ]);
      setTeachers(teacherList);
      setClasses(classList);
      setSubjects(subjectList);
    } catch {
      setError("Teachers could not be loaded. Make sure the database upgrade has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return teachers.filter((teacher) => {
      if (statusFilter !== "all" && teacher.status !== statusFilter) return false;
      if (!term) return true;
      return [teacher.name, teacher.email, ...(teacher.subjects ?? [])].some((value) => value.toLowerCase().includes(term));
    });
  }, [teachers, search, statusFilter]);

  const classesByTeacher = useMemo(() => {
    const map = new Map<string, ClassInfo[]>();
    classes.forEach((klass) => {
      if (!klass.teacher_id) return;
      const list = map.get(klass.teacher_id) ?? [];
      list.push(klass);
      map.set(klass.teacher_id, list);
    });
    return map;
  }, [classes]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const activeCount = teachers.filter((teacher) => teacher.status === "ACTIVE").length;
  const subjectOptions = useMemo(() => {
    const names = new Set<string>(subjects.map((subject) => subject.name));
    teachers.forEach((teacher) => (teacher.subjects ?? []).forEach((name) => names.add(name)));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [subjects, teachers]);

  const renderSubjectChecks = (selected: string[], setSelected: (next: string[]) => void) => (
    <div className="flex flex-wrap gap-2">
      {subjectOptions.map((name) => (
        <label key={name} className="flex items-center gap-2 rounded-lg border border-[var(--app-line)] bg-white/[0.02] px-3 py-2 text-xs text-[var(--app-text)]">
          <input
            type="checkbox"
            checked={selected.includes(name)}
            onChange={(event) => setSelected(event.target.checked ? [...selected, name] : selected.filter((item) => item !== name))}
            className="h-3.5 w-3.5 accent-[#7aa7ff]"
          />
          {name}
        </label>
      ))}
      {subjectOptions.length === 0 && <span className="text-xs text-[var(--app-faint)]">No subjects yet. Add subjects in Academic management.</span>}
    </div>
  );

  const renderPermChecks = (perms: Perms, setPerms: (next: Perms) => void) => (
    <div className="grid gap-2 sm:grid-cols-2">
      {permLabels.map((item) => (
        <label key={item.key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3">
          <input
            type="checkbox"
            checked={perms[item.key]}
            onChange={(event) => setPerms({ ...perms, [item.key]: event.target.checked })}
            className="mt-0.5 h-4 w-4 accent-[#7aa7ff]"
          />
          <span>
            <span className="block text-sm text-[var(--app-text)]">{item.label}</span>
            <span className="mt-0.5 block text-[11px] leading-4 text-[var(--app-faint)]">{item.help}</span>
          </span>
        </label>
      ))}
    </div>
  );

  const createTeacher = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    setCreating(true);
    try {
      const response = await fetch("/api/admin/teachers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: form.name, email: form.email, password: form.password }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; teacher?: { id: string } };
      if (!response.ok || !result.teacher) throw new Error(result.error || "Unable to create the teacher account.");

      if (createSubjects.length > 0 || Object.values(createPerms).some((value) => !value)) {
        const patch = await fetch("/api/admin/teachers", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: result.teacher.id,
            action: "update",
            name: form.name,
            email: form.email,
            subjects: createSubjects,
            permissions: createPerms,
          }),
        });
        const patchResult = (await patch.json().catch(() => ({}))) as { error?: string };
        if (!patch.ok) throw new Error(`Account created, but subjects/permissions could not be saved: ${patchResult.error || "unknown error"}`);
      }

      toast.push(`Teacher account created for ${form.name.trim()}.`);
      setCreateOpen(false);
      setForm({ name: "", email: "", password: "" });
      setCreateSubjects([]);
      setCreatePerms(defaultPerms);
      await load();
    } catch (createError) {
      setFormError(createError instanceof Error ? createError.message : "Unable to create the teacher account.");
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (teacher: TeacherProfile) => {
    setEditTarget(teacher);
    setEditForm({ name: teacher.name ?? "", email: teacher.email ?? "", password: "" });
    setEditSubjects(teacher.subjects ?? []);
    setEditPerms(toPerms(teacher.permissions));
    setEditError("");
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    setEditError("");
    setSavingEdit(true);
    try {
      const response = await fetch("/api/admin/teachers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: editTarget.user_id,
          action: "update",
          name: editForm.name,
          email: editForm.email,
          subjects: editSubjects,
          permissions: editPerms,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "The teacher could not be updated.");
      toast.push(`${editForm.name.trim()}'s profile was updated.`);
      setEditTarget(null);
      await load();
    } catch (editErr) {
      setEditError(editErr instanceof Error ? editErr.message : "The teacher could not be updated.");
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleStatus = async (teacher: TeacherProfile) => {
    setBusyId(teacher.user_id);
    try {
      const nextStatus = teacher.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      const response = await fetch("/api/admin/teachers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: teacher.user_id, action: "status", status: nextStatus }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to update this teacher.");
      toast.push(`${teacher.name} is now ${nextStatus.toLowerCase()}.`);
      await load();
    } catch (updateError) {
      toast.push(updateError instanceof Error ? updateError.message : "Unable to update this teacher.", "error");
    } finally {
      setBusyId("");
    }
  };

  const resetPassword = async () => {
    if (!resetTarget) return;
    if (newPassword.length < 8) {
      setResetError("The new password must be at least 8 characters.");
      return;
    }
    setResetBusy(true);
    setResetError("");
    try {
      const response = await fetch("/api/admin/teachers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: resetTarget.user_id, action: "reset_password", password: newPassword }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "The password could not be reset.");
      toast.push(`Password reset for ${resetTarget.name}.`);
      setResetTarget(null);
      setNewPassword("");
    } catch (resetErr) {
      setResetError(resetErr instanceof Error ? resetErr.message : "The password could not be reset.");
    } finally {
      setResetBusy(false);
    }
  };

  const deleteTeacher = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.user_id);
    try {
      const response = await fetch(`/api/admin/teachers?user_id=${encodeURIComponent(deleteTarget.user_id)}`, { method: "DELETE" });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "The teacher could not be deleted.");
      toast.push(`${deleteTarget.name}'s account was deleted.`);
      setDeleteTarget(null);
      await load();
    } catch (deleteErr) {
      toast.push(deleteErr instanceof Error ? deleteErr.message : "The teacher could not be deleted.", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <AppShell role="admin">
      <div className="space-y-6">
        <PageHeader
          eyebrow="People"
          title="Teacher management"
          description="Create teacher accounts, assign subjects, set teaching permissions and control access."
          actions={
            <button type="button" className="btn btn-primary" onClick={() => { setForm({ name: "", email: "", password: "" }); setCreateSubjects([]); setCreatePerms(defaultPerms); setFormError(""); setCreateOpen(true); }}>
              <Icon name="plus" size={16} /> New teacher
            </button>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Total teachers" value={teachers.length} icon="cap" tone="accent" />
          <StatCard label="Active accounts" value={activeCount} icon="checkCircle" tone="success" />
          <StatCard label="Inactive accounts" value={teachers.length - activeCount} icon="alert" />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1">
            {(["all", "ACTIVE", "INACTIVE"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setStatusFilter(option);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${statusFilter === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"}`}
              >
                {option === "all" ? "All" : option === "ACTIVE" ? "Active" : "Inactive"}
              </button>
            ))}
          </div>
          <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search teachers, subjects…" className="sm:w-72" />
        </div>

        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon="cap" title={teachers.length === 0 ? "No teachers yet" : "No teachers match your filters"} text={teachers.length === 0 ? "Create a teacher account with a temporary password. They can start building classes immediately." : "Try a different search or status."} />
        ) : (
          <>
          <div className="app-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Teacher</th>
                    <th>Subjects</th>
                    <th>Classes</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((teacher) => {
                    const teacherClasses = classesByTeacher.get(teacher.user_id) ?? [];
                    return (
                      <tr key={teacher.user_id}>
                        <td>
                          <p className="font-medium text-[var(--app-text)]">{teacher.name}</p>
                          <p className="text-xs text-[var(--app-faint)]">{teacher.email}</p>
                        </td>
                        <td>
                          <div className="flex max-w-[220px] flex-wrap gap-1">
                            {(teacher.subjects ?? []).length === 0 ? <span className="text-xs text-[var(--app-faint)]">No subjects</span> : (teacher.subjects ?? []).map((name) => <Badge key={name} tone="info">{name}</Badge>)}
                          </div>
                        </td>
                        <td>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewTarget(teacher)}>
                            {teacherClasses.length} class{teacherClasses.length === 1 ? "" : "es"}
                          </button>
                        </td>
                        <td><Badge tone={teacher.status === "ACTIVE" ? "success" : "neutral"}>{teacher.status}</Badge></td>
                        <td className="whitespace-nowrap text-xs text-[var(--app-muted)]">{formatDate(teacher.created_at)}</td>
                        <td>
                          <div className="flex flex-wrap justify-end gap-1">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(teacher)}>Edit</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNewPassword(""); setResetError(""); setResetTarget(teacher); }}>Reset password</button>
                            <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === teacher.user_id} onClick={() => void toggleStatus(teacher)}>
                              {teacher.status === "ACTIVE" ? "Deactivate" : "Activate"}
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm !text-red-300 hover:!bg-red-400/10" onClick={() => setDeleteTarget(teacher)}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--app-muted)]">Page {safePage} of {totalPages} · {filtered.length} teachers</p>
              <div className="flex gap-2">
                <button type="button" className="btn btn-secondary btn-sm" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                  <Icon name="chevronLeft" size={13} /> Previous
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={safePage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>
                  Next <Icon name="chevronRight" size={13} />
                </button>
              </div>
            </div>
          )}
          </>
        )}

        <Modal
          open={createOpen}
          onClose={creating ? () => {} : () => setCreateOpen(false)}
          title="Create a teacher account"
          description="Teachers can sign in and start creating classes and teaching right away."
          wide
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)} disabled={creating}>Cancel</button>
              <button type="submit" form="admin-create-teacher" className="btn btn-primary" disabled={creating}>{creating ? "Creating…" : "Create teacher"}</button>
            </>
          }
        >
          <form id="admin-create-teacher" onSubmit={createTeacher} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="t-name">Full name *</label>
              <input id="t-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="t-email">Email *</label>
              <input id="t-email" type="email" className="input" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
            </div>
            <div className="sm:col-span-2 sm:max-w-xs">
              <label className="label" htmlFor="t-pass">Temporary password *</label>
              <input id="t-pass" type="password" minLength={8} autoComplete="new-password" className="input" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required placeholder="At least 8 characters" />
            </div>
            <div className="sm:col-span-2">
              <p className="label">Subjects taught</p>
              {renderSubjectChecks(createSubjects, setCreateSubjects)}
            </div>
            <div className="sm:col-span-2">
              <p className="label">Teaching permissions</p>
              {renderPermChecks(createPerms, setCreatePerms)}
            </div>
            {formError && <div className="sm:col-span-2"><InlineAlert tone="error">{formError}</InlineAlert></div>}
          </form>
        </Modal>

        <Modal
          open={Boolean(editTarget)}
          onClose={savingEdit ? () => {} : () => setEditTarget(null)}
          title="Edit teacher"
          description={editTarget ? editTarget.email : ""}
          wide
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)} disabled={savingEdit}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={() => void saveEdit()} disabled={savingEdit}>{savingEdit ? "Saving…" : "Save changes"}</button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="te-name">Full name *</label>
              <input id="te-name" className="input" value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="te-email">Email *</label>
              <input id="te-email" type="email" className="input" value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <p className="label">Subjects taught</p>
              {renderSubjectChecks(editSubjects, setEditSubjects)}
            </div>
            <div className="sm:col-span-2">
              <p className="label">Teaching permissions</p>
              {renderPermChecks(editPerms, setEditPerms)}
            </div>
            {editError && <div className="sm:col-span-2"><InlineAlert tone="error">{editError}</InlineAlert></div>}
          </div>
        </Modal>

        <Modal
          open={Boolean(viewTarget)}
          onClose={() => setViewTarget(null)}
          title={viewTarget ? `${viewTarget.name} — classes` : "Classes"}
          description={viewTarget ? `${(classesByTeacher.get(viewTarget.user_id) ?? []).length} class${(classesByTeacher.get(viewTarget.user_id) ?? []).length === 1 ? "" : "es"} under this teacher` : ""}
          footer={<button type="button" className="btn btn-primary" onClick={() => setViewTarget(null)}>Close</button>}
        >
          {viewTarget && (
            (classesByTeacher.get(viewTarget.user_id) ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--app-line)] p-6 text-center text-xs text-[var(--app-faint)]">
                This teacher has no classes yet. They can create classes from their workspace, or assign classes from Class management.
              </p>
            ) : (
              <div className="space-y-2.5">
                {(classesByTeacher.get(viewTarget.user_id) ?? []).map((klass) => (
                  <div key={klass.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3.5">
                    <div>
                      <p className="text-sm font-medium text-[var(--app-text)]">{klass.name}{klass.section ? ` · ${klass.section}` : ""}</p>
                      <p className="mt-0.5 text-xs text-[var(--app-faint)]">{klass.subject_name || "General"} · {klass.student_count} student{klass.student_count === 1 ? "" : "s"}</p>
                    </div>
                    <Badge tone={klass.is_archived ? "neutral" : "success"}>{klass.is_archived ? "Archived" : "Active"}</Badge>
                  </div>
                ))}
              </div>
            )
          )}
        </Modal>

        <Modal
          open={Boolean(resetTarget)}
          onClose={resetBusy ? () => {} : () => setResetTarget(null)}
          title="Reset teacher password"
          description={resetTarget ? `Set a new temporary password for ${resetTarget.name}.` : ""}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setResetTarget(null)} disabled={resetBusy}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={() => void resetPassword()} disabled={resetBusy}>{resetBusy ? "Resetting…" : "Reset password"}</button>
            </>
          }
        >
          <label className="label" htmlFor="tr-pass">New password</label>
          <input id="tr-pass" type="password" minLength={8} autoComplete="new-password" className="input" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="At least 8 characters" />
          {resetError && <div className="mt-3"><InlineAlert tone="error">{resetError}</InlineAlert></div>}
        </Modal>

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Delete this teacher account?"
          text={deleteTarget ? `This permanently removes ${deleteTarget.name}'s login and teacher profile. Classes they own stay in place without a teacher. This cannot be undone.` : ""}
          confirmLabel="Delete teacher"
          busy={busyId === deleteTarget?.user_id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void deleteTeacher()}
        />
      </div>
    </AppShell>
  );
}
