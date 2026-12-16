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
import { Ring } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { formatDate } from "@/lib/format";
import { fetchClasses, fetchStudentProfiles, type ClassInfo } from "@/lib/data";
import { computeStudentMetrics, gradeLabel } from "@/lib/performance";
import type { StudentProfile } from "@/lib/types";

type StudentForm = {
  full_name: string;
  email: string;
  password: string;
  age: string;
  mun_experience: string;
  debate_experience: string;
  goals: string;
};

const emptyForm: StudentForm = { full_name: "", email: "", password: "", age: "", mun_experience: "", debate_experience: "", goals: "" };
const PAGE_SIZE = 20;

export default function AdminStudentsPage() {
  const toast = useToast();
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [memberships, setMemberships] = useState<Array<{ class_id: string; student_id: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ACTIVE" | "INACTIVE">("all");
  const [classFilter, setClassFilter] = useState("");
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<StudentForm>(emptyForm);
  const [createClasses, setCreateClasses] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState<StudentProfile | null>(null);
  const [editForm, setEditForm] = useState<StudentForm>(emptyForm);
  const [editClasses, setEditClasses] = useState<string[]>([]);
  const [editPerms, setEditPerms] = useState({ can_submit_assignments: true, can_view_resources: true });
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [resetTarget, setResetTarget] = useState<StudentProfile | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<StudentProfile | null>(null);
  const [busyId, setBusyId] = useState("");

  const [detail, setDetail] = useState<StudentProfile | null>(null);
  const [detailMetrics, setDetailMetrics] = useState<ReturnType<typeof computeStudentMetrics> | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [studentList, classList, membershipResult] = await Promise.all([
        fetchStudentProfiles(supabase),
        fetchClasses(supabase),
        supabase.from("class_students").select("class_id, student_id"),
      ]);
      if (membershipResult.error) throw membershipResult.error;
      setStudents(studentList);
      setClasses(classList);
      setMemberships((membershipResult.data ?? []) as Array<{ class_id: string; student_id: string }>);
    } catch {
      setError("Students could not be loaded. Make sure the database upgrade has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item.name])), [classes]);
  const studentClasses = useMemo(() => {
    const map = new Map<string, string[]>();
    memberships.forEach((row) => {
      const list = map.get(row.student_id) ?? [];
      list.push(row.class_id);
      map.set(row.student_id, list);
    });
    return map;
  }, [memberships]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter((student) => {
      if (statusFilter !== "all" && student.status !== statusFilter) return false;
      if (classFilter && !(studentClasses.get(student.user_id) ?? []).includes(classFilter)) return false;
      if (!term) return true;
      return [student.full_name, student.email].some((value) => value.toLowerCase().includes(term));
    });
  }, [students, search, statusFilter, classFilter, studentClasses]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const activeCount = students.filter((student) => student.status === "ACTIVE").length;
  const unassigned = students.filter((student) => (studentClasses.get(student.user_id) ?? []).length === 0).length;

  const createStudent = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    setCreating(true);
    try {
      const response = await fetch("/api/admin/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: form.full_name,
          email: form.email,
          password: form.password,
          age: form.age === "" ? null : Number(form.age),
          mun_experience: form.mun_experience,
          debate_experience: form.debate_experience,
          goals: form.goals,
          class_ids: createClasses,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to create the student account.");
      toast.push(`Student account created for ${form.full_name.trim()}.`);
      setCreateOpen(false);
      setForm(emptyForm);
      setCreateClasses([]);
      await load();
    } catch (createError) {
      setFormError(createError instanceof Error ? createError.message : "Unable to create the student account.");
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (student: StudentProfile) => {
    setEditTarget(student);
    setEditForm({
      full_name: student.full_name ?? "",
      email: student.email ?? "",
      password: "",
      age: student.age !== null && student.age !== undefined ? String(student.age) : "",
      mun_experience: student.mun_experience ?? "",
      debate_experience: student.debate_experience ?? "",
      goals: student.goals ?? "",
    });
    setEditClasses(studentClasses.get(student.user_id) ?? []);
    setEditPerms({
      can_submit_assignments: student.permissions?.can_submit_assignments !== false,
      can_view_resources: student.permissions?.can_view_resources !== false,
    });
    setEditError("");
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    setEditError("");
    setSavingEdit(true);
    try {
      const response = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: editTarget.user_id,
          action: "update",
          full_name: editForm.full_name,
          email: editForm.email,
          age: editForm.age === "" ? null : Number(editForm.age),
          mun_experience: editForm.mun_experience,
          debate_experience: editForm.debate_experience,
          goals: editForm.goals,
          class_ids: editClasses,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "The student could not be updated.");

      const permResponse = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: editTarget.user_id, action: "permissions", permissions: editPerms }),
      });
      const permResult = (await permResponse.json().catch(() => ({}))) as { error?: string };
      if (!permResponse.ok) throw new Error(permResult.error || "Profile saved, but permissions could not be updated.");

      toast.push(`${editForm.full_name.trim()}'s profile was updated.`);
      setEditTarget(null);
      await load();
    } catch (editErr) {
      setEditError(editErr instanceof Error ? editErr.message : "The student could not be updated.");
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleStatus = async (student: StudentProfile) => {
    setBusyId(student.user_id);
    try {
      const nextStatus = student.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      const response = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: student.user_id, action: "status", status: nextStatus }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to update this student.");
      toast.push(`${student.full_name} is now ${nextStatus.toLowerCase()}.`);
      await load();
    } catch (updateError) {
      toast.push(updateError instanceof Error ? updateError.message : "Unable to update this student.", "error");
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
      const response = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: resetTarget.user_id, action: "reset_password", password: newPassword }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "The password could not be reset.");
      toast.push(`Password reset for ${resetTarget.full_name}.`);
      setResetTarget(null);
      setNewPassword("");
    } catch (resetErr) {
      setResetError(resetErr instanceof Error ? resetErr.message : "The password could not be reset.");
    } finally {
      setResetBusy(false);
    }
  };

  const deleteStudent = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.user_id);
    try {
      const response = await fetch(`/api/admin/students?user_id=${encodeURIComponent(deleteTarget.user_id)}`, { method: "DELETE" });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "The student could not be deleted.");
      toast.push(`${deleteTarget.full_name}'s account was deleted.`);
      setDeleteTarget(null);
      await load();
    } catch (deleteErr) {
      toast.push(deleteErr instanceof Error ? deleteErr.message : "The student could not be deleted.", "error");
    } finally {
      setBusyId("");
    }
  };

  const openDetail = async (student: StudentProfile) => {
    setDetail(student);
    setDetailMetrics(null);
    setDetailLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [assignmentResult, attendanceResult, subResult] = await Promise.all([
        supabase.from("assignments").select("id, title, class_id, max_marks, due_at, type, created_at").eq("status", "PUBLISHED"),
        supabase.from("attendance").select("student_id, class_id, date, status").eq("student_id", student.user_id),
        supabase.from("submissions").select("assignment_id, student_id, marks, status, submitted_at, updated_at").eq("student_id", student.user_id),
      ]);
      const assignments = (assignmentResult.data ?? []) as Array<{ id: string; title: string; class_id: string; max_marks: number | null; due_at: string | null; type: string; created_at: string }>;
      const attendance = (attendanceResult.data ?? []) as Array<{ student_id: string; date: string; status: string }>;
      const submissions = (subResult.data ?? []) as Array<{ assignment_id: string; student_id: string; marks: number | null; status: string; submitted_at?: string; updated_at?: string }>;
      setDetailMetrics(computeStudentMetrics(student.user_id, assignments, submissions, attendance));
    } catch {
      setDetailMetrics(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const renderClassChecks = (selected: string[], setSelected: (next: string[]) => void) => (
    <div className="flex flex-wrap gap-2">
      {classes.filter((item) => !item.is_archived).map((item) => (
        <label key={item.id} className="flex items-center gap-2 rounded-lg border border-[var(--app-line)] bg-white/[0.02] px-3 py-2 text-xs text-[var(--app-text)]">
          <input
            type="checkbox"
            checked={selected.includes(item.id)}
            onChange={(event) => setSelected(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))}
            className="h-3.5 w-3.5 accent-[#7aa7ff]"
          />
          {item.name}{item.section ? ` · ${item.section}` : ""}
        </label>
      ))}
      {classes.filter((item) => !item.is_archived).length === 0 && <span className="text-xs text-[var(--app-faint)]">No active classes yet.</span>}
    </div>
  );

  return (
    <AppShell role="admin">
      <div className="space-y-6">
        <PageHeader
          eyebrow="People"
          title="Student management"
          description="Create and edit student accounts, assign classes, manage permissions, reset passwords and review academic performance."
          actions={
            <button type="button" className="btn btn-primary" onClick={() => { setForm(emptyForm); setCreateClasses([]); setFormError(""); setCreateOpen(true); }}>
              <Icon name="plus" size={16} /> New student
            </button>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total students" value={students.length} icon="users" tone="accent" />
          <StatCard label="Active accounts" value={activeCount} icon="checkCircle" tone="success" />
          <StatCard label="Inactive accounts" value={students.length - activeCount} icon="alert" />
          <StatCard label="Not in any class" value={unassigned} icon="bookOpen" tone={unassigned > 0 ? "warning" : "default"} />
        </div>

        <div className="grid gap-3 lg:grid-cols-[1fr_170px_190px_1fr] lg:items-center">
          <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1">
            {(["all", "ACTIVE", "INACTIVE"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setStatusFilter(option);
                  setPage(1);
                }}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"
                }`}
              >
                {option === "all" ? "All" : option === "ACTIVE" ? "Active" : "Inactive"}
              </button>
            ))}
          </div>
          <select className="select" value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setPage(1); }} aria-label="Filter by class">
            <option value="">All classes</option>
            {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <span className="hidden lg:block" />
          <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search by name or email…" />
        </div>

        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="users"
            title={students.length === 0 ? "No students yet" : "No students match your filters"}
            text={students.length === 0 ? "Create a student account with a temporary password. They can sign in immediately." : "Try a different search, status or class."}
          />
        ) : (
          <>
          <div className="app-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Classes</th>
                    <th>Status</th>
                    <th>Permissions</th>
                    <th>Joined</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((student) => {
                    const classIds = studentClasses.get(student.user_id) ?? [];
                    const canSubmit = student.permissions?.can_submit_assignments !== false;
                    return (
                      <tr key={student.user_id}>
                        <td>
                          <p className="font-medium text-[var(--app-text)]">{student.full_name}</p>
                          <p className="text-xs text-[var(--app-faint)]">{student.email}{student.age ? ` · ${student.age} yrs` : ""}</p>
                        </td>
                        <td>
                          <div className="flex max-w-[220px] flex-wrap gap-1">
                            {classIds.length === 0 ? <span className="text-xs text-[var(--app-faint)]">No classes</span> : classIds.slice(0, 3).map((id) => <Badge key={id}>{classMap.get(id) ?? "Class"}</Badge>)}
                            {classIds.length > 3 && <Badge>+{classIds.length - 3}</Badge>}
                          </div>
                        </td>
                        <td><Badge tone={student.status === "ACTIVE" ? "success" : "neutral"}>{student.status}</Badge></td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            <Badge tone={canSubmit ? "info" : "warning"}>{canSubmit ? "Submissions on" : "Submissions off"}</Badge>
                          </div>
                        </td>
                        <td className="whitespace-nowrap text-xs text-[var(--app-muted)]">{formatDate(student.created_at)}</td>
                        <td>
                          <div className="flex flex-wrap justify-end gap-1">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openDetail(student)}>View</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(student)}>Edit</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNewPassword(""); setResetError(""); setResetTarget(student); }}>Reset password</button>
                            <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === student.user_id} onClick={() => void toggleStatus(student)}>
                              {student.status === "ACTIVE" ? "Deactivate" : "Activate"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm !text-red-300 hover:!bg-red-400/10"
                              onClick={() => setDeleteTarget(student)}
                            >
                              Delete
                            </button>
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
              <p className="text-xs text-[var(--app-muted)]">Page {safePage} of {totalPages} · {filtered.length} students</p>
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
          title="Create a student account"
          description="The student signs in with this email and temporary password."
          wide
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)} disabled={creating}>Cancel</button>
              <button type="submit" form="admin-create-student" className="btn btn-primary" disabled={creating}>{creating ? "Creating…" : "Create student"}</button>
            </>
          }
        >
          <form id="admin-create-student" onSubmit={createStudent} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="a-name">Full name *</label>
              <input id="a-name" className="input" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="a-email">Email *</label>
              <input id="a-email" type="email" className="input" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="a-age">Age (6–21)</label>
              <input id="a-age" type="number" min={6} max={21} className="input" value={form.age} onChange={(event) => setForm({ ...form, age: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="a-pass">Temporary password *</label>
              <input id="a-pass" type="password" minLength={8} autoComplete="new-password" className="input" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required placeholder="At least 8 characters" />
            </div>
            <div>
              <label className="label" htmlFor="a-mun">MUN experience</label>
              <input id="a-mun" className="input" value={form.mun_experience} onChange={(event) => setForm({ ...form, mun_experience: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="a-debate">Debate experience</label>
              <input id="a-debate" className="input" value={form.debate_experience} onChange={(event) => setForm({ ...form, debate_experience: event.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="a-goals">Goals</label>
              <textarea id="a-goals" rows={2} className="textarea" value={form.goals} onChange={(event) => setForm({ ...form, goals: event.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <p className="label">Assign to classes (optional)</p>
              {renderClassChecks(createClasses, setCreateClasses)}
            </div>
            {formError && <div className="sm:col-span-2"><InlineAlert tone="error">{formError}</InlineAlert></div>}
          </form>
        </Modal>

        <Modal
          open={Boolean(editTarget)}
          onClose={savingEdit ? () => {} : () => setEditTarget(null)}
          title="Edit student"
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
              <label className="label" htmlFor="e-name">Full name *</label>
              <input id="e-name" className="input" value={editForm.full_name} onChange={(event) => setEditForm({ ...editForm, full_name: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="e-email">Email *</label>
              <input id="e-email" type="email" className="input" value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="e-age">Age (6–21)</label>
              <input id="e-age" type="number" min={6} max={21} className="input" value={editForm.age} onChange={(event) => setEditForm({ ...editForm, age: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="e-mun">MUN experience</label>
              <input id="e-mun" className="input" value={editForm.mun_experience} onChange={(event) => setEditForm({ ...editForm, mun_experience: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="e-debate">Debate experience</label>
              <input id="e-debate" className="input" value={editForm.debate_experience} onChange={(event) => setEditForm({ ...editForm, debate_experience: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="e-goals">Goals</label>
              <input id="e-goals" className="input" value={editForm.goals} onChange={(event) => setEditForm({ ...editForm, goals: event.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <p className="label">Classes</p>
              {renderClassChecks(editClasses, setEditClasses)}
            </div>
            <div className="sm:col-span-2">
              <p className="label">Permissions</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3 text-sm text-[var(--app-text)]">
                  Submit assignments
                  <input type="checkbox" checked={editPerms.can_submit_assignments} onChange={(event) => setEditPerms({ ...editPerms, can_submit_assignments: event.target.checked })} className="h-4 w-4 accent-[#7aa7ff]" />
                </label>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3 text-sm text-[var(--app-text)]">
                  View study materials
                  <input type="checkbox" checked={editPerms.can_view_resources} onChange={(event) => setEditPerms({ ...editPerms, can_view_resources: event.target.checked })} className="h-4 w-4 accent-[#7aa7ff]" />
                </label>
              </div>
            </div>
            {editError && <div className="sm:col-span-2"><InlineAlert tone="error">{editError}</InlineAlert></div>}
          </div>
        </Modal>

        <Modal
          open={Boolean(detail)}
          onClose={() => setDetail(null)}
          title={detail?.full_name ?? "Student profile"}
          description={detail ? `${detail.email}${detail.age ? ` · ${detail.age} years` : ""}` : ""}
          wide
          footer={<button type="button" className="btn btn-primary" onClick={() => setDetail(null)}>Close</button>}
        >
          {detail && (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-2">
                <Badge tone={detail.status === "ACTIVE" ? "success" : "neutral"}>{detail.status}</Badge>
                {(studentClasses.get(detail.user_id) ?? []).map((id) => <Badge key={id} tone="info">{classMap.get(id) ?? "Class"}</Badge>)}
                {(studentClasses.get(detail.user_id) ?? []).length === 0 && <Badge tone="warning">No class</Badge>}
              </div>
              {(detail.mun_experience || detail.debate_experience || detail.goals) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {detail.mun_experience && <div className="app-card-soft p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--app-faint)]">MUN experience</p><p className="mt-1 text-sm text-[var(--app-text)]">{detail.mun_experience}</p></div>}
                  {detail.debate_experience && <div className="app-card-soft p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--app-faint)]">Debate experience</p><p className="mt-1 text-sm text-[var(--app-text)]">{detail.debate_experience}</p></div>}
                  {detail.goals && <div className="app-card-soft p-3.5 sm:col-span-2"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--app-faint)]">Goals</p><p className="mt-1 text-sm leading-6 text-[var(--app-text)]">{detail.goals}</p></div>}
                </div>
              )}
              <div>
                <p className="label">Academic snapshot</p>
                {detailLoading ? (
                  <LoadingCard lines={2} />
                ) : detailMetrics ? (
                  <div className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                    <div className="flex flex-wrap items-center justify-center gap-8">
                      <Ring value={detailMetrics.averageScore ?? 0} label="Average score" size={82} tone={(detailMetrics.averageScore ?? 0) >= 70 ? "success" : "accent"} />
                      <Ring value={detailMetrics.attendancePct ?? 0} label="Attendance" size={82} tone={(detailMetrics.attendancePct ?? 0) >= 75 ? "success" : "warning"} />
                      <Ring value={detailMetrics.completionPct} label="Completion" size={82} />
                    </div>
                    <p className="mt-3 text-center text-xs text-[var(--app-muted)]">
                      Grade: {gradeLabel(detailMetrics.averageScore)} · {detailMetrics.submittedCount}/{detailMetrics.totalAssignments} assignments submitted · {detailMetrics.missingCount} missing
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--app-faint)]">No academic data available yet.</p>
                )}
              </div>
            </div>
          )}
        </Modal>

        <Modal
          open={Boolean(resetTarget)}
          onClose={resetBusy ? () => {} : () => setResetTarget(null)}
          title="Reset student password"
          description={resetTarget ? `Set a new temporary password for ${resetTarget.full_name}.` : ""}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setResetTarget(null)} disabled={resetBusy}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={() => void resetPassword()} disabled={resetBusy}>{resetBusy ? "Resetting…" : "Reset password"}</button>
            </>
          }
        >
          <label className="label" htmlFor="ar-pass">New password</label>
          <input id="ar-pass" type="password" minLength={8} autoComplete="new-password" className="input" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="At least 8 characters" />
          {resetError && <div className="mt-3"><InlineAlert tone="error">{resetError}</InlineAlert></div>}
        </Modal>

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Delete this student account?"
          text={deleteTarget ? `This permanently removes ${deleteTarget.full_name}'s login and profile, including class memberships, submissions and attendance records. This cannot be undone.` : ""}
          confirmLabel="Delete student"
          busy={busyId === deleteTarget?.user_id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void deleteStudent()}
        />
      </div>
    </AppShell>
  );
}
