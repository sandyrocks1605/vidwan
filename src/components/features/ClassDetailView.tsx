"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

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
import {
  fetchClasses,
  fetchRoster,
  fetchStudentProfiles,
  type ClassInfo,
  type RosterStudent,
} from "@/lib/data";
import type { StudentProfile } from "@/lib/types";

export default function ClassDetailView() {
  const params = useParams<{ id: string }>();
  const classId = params?.id ?? "";
  const { role, permissions } = useAppSession();
  const canManageClasses = role === "admin" || permissions.can_manage_classes !== false;
  const toast = useToast();

  const [klass, setKlass] = useState<ClassInfo | null>(null);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [allStudents, setAllStudents] = useState<StudentProfile[]>([]);
  const [counts, setCounts] = useState({ assignments: 0, materials: 0, attendance: 0 });
  const [recentAssignments, setRecentAssignments] = useState<Array<{ id: string; title: string; due_at: string | null; type: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [addStudentId, setAddStudentId] = useState("");
  const [addGroup, setAddGroup] = useState("");
  const [busy, setBusy] = useState("");
  const [removeTarget, setRemoveTarget] = useState<RosterStudent | null>(null);
  const [moveTarget, setMoveTarget] = useState<RosterStudent | null>(null);
  const [moveClassId, setMoveClassId] = useState("");

  const load = useCallback(async () => {
    if (!classId) return;
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [classList, rosterList, students, assignmentCount, resourceCount, attendanceCount, assignments] =
        await Promise.all([
          fetchClasses(supabase),
          fetchRoster(supabase, classId),
          fetchStudentProfiles(supabase),
          supabase.from("assignments").select("id", { count: "exact", head: true }).eq("class_id", classId),
          supabase.from("resources").select("id", { count: "exact", head: true }).eq("class_id", classId),
          supabase.from("attendance").select("id", { count: "exact", head: true }).eq("class_id", classId),
          supabase
            .from("assignments")
            .select("id, title, due_at, type")
            .eq("class_id", classId)
            .order("created_at", { ascending: false })
            .limit(5),
        ]);
      const found = classList.find((item) => item.id === classId) ?? null;
      if (!found) {
        setError("This class was not found, or you do not have access to it.");
      }
      setKlass(found);
      setClasses(classList);
      setRoster(rosterList);
      setAllStudents(students);
      setCounts({
        assignments: assignmentCount.count ?? 0,
        materials: resourceCount.count ?? 0,
        attendance: attendanceCount.count ?? 0,
      });
      setRecentAssignments((assignments.data ?? []) as Array<{ id: string; title: string; due_at: string | null; type: string }>);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "The class could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [classId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const availableStudents = useMemo(() => {
    const memberIds = new Set(roster.map((item) => item.student_id));
    return allStudents.filter((student) => !memberIds.has(student.user_id));
  }, [allStudents, roster]);

  const filteredRoster = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return roster;
    return roster.filter((item) =>
      [item.full_name, item.email, item.group_name ?? ""].some((value) => value.toLowerCase().includes(term))
    );
  }, [roster, search]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    roster.forEach((item) => {
      if (item.group_name) set.add(item.group_name);
    });
    return Array.from(set).sort();
  }, [roster]);

  const addStudent = async () => {
    if (!addStudentId) {
      toast.push("Choose a student to add.", "error");
      return;
    }
    setBusy("add");
    try {
      const { error: insertError } = await getSupabaseClient().from("class_students").insert({
        class_id: classId,
        student_id: addStudentId,
        group_name: addGroup.trim() || null,
      });
      if (insertError) throw insertError;
      toast.push("Student added to the class.");
      setAddOpen(false);
      setAddStudentId("");
      setAddGroup("");
      await load();
    } catch (addError) {
      toast.push(addError instanceof Error ? addError.message : "The student could not be added.", "error");
    } finally {
      setBusy("");
    }
  };

  const updateGroup = async (row: RosterStudent, value: string) => {
    const next = value.trim() || null;
    setRoster((current) =>
      current.map((item) => (item.classStudentId === row.classStudentId ? { ...item, group_name: next } : item))
    );
    const { error: updateError } = await getSupabaseClient()
      .from("class_students")
      .update({ group_name: next })
      .eq("id", row.classStudentId);
    if (updateError) {
      toast.push("The group could not be saved.", "error");
      await load();
    }
  };

  const removeStudent = async () => {
    if (!removeTarget) return;
    setBusy("remove");
    try {
      const { error: deleteError } = await getSupabaseClient()
        .from("class_students")
        .delete()
        .eq("id", removeTarget.classStudentId);
      if (deleteError) throw deleteError;
      toast.push(`${removeTarget.full_name} removed from the class.`);
      setRemoveTarget(null);
      await load();
    } catch {
      toast.push("The student could not be removed.", "error");
    } finally {
      setBusy("");
    }
  };

  const moveStudent = async () => {
    if (!moveTarget || !moveClassId) return;
    setBusy("move");
    try {
      const supabase = getSupabaseClient();
      // Add the student to the new class first so a failed insert never removes them.
      const { error: insertError } = await supabase.from("class_students").insert({
        class_id: moveClassId,
        student_id: moveTarget.student_id,
        group_name: moveTarget.group_name,
      });
      if (insertError && insertError.code !== "23505") throw insertError;
      const { error: deleteError } = await supabase
        .from("class_students")
        .delete()
        .eq("id", moveTarget.classStudentId);
      if (deleteError) throw deleteError;
      toast.push(`${moveTarget.full_name} moved to the new class.`);
      setMoveTarget(null);
      setMoveClassId("");
      await load();
    } catch (moveError) {
      toast.push(moveError instanceof Error ? moveError.message : "The student could not be moved.", "error");
    } finally {
      setBusy("");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <LoadingCard lines={2} />
        <LoadingCard lines={4} />
      </div>
    );
  }

  if (!klass) {
    return (
      <EmptyState
        icon="cap"
        title="Class not available"
        text={error || "This class was not found, or you do not have access to it."}
        action={<Link href="/teacher/classes" className="btn btn-secondary">Back to classes</Link>}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Class workspace"
        title={klass.name}
        description={klass.description || "Manage the roster, groups and learning content for this class."}
        actions={
          <>
            <Link href="/teacher/classes" className="btn btn-secondary">
              <Icon name="arrowLeft" size={15} /> All classes
            </Link>
            <Link href={`/teacher/assignments?class=${klass.id}`} className="btn btn-primary">
              <Icon name="plus" size={15} /> New assignment
            </Link>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {klass.subject_name && <Badge tone="info">{klass.subject_name}</Badge>}
        {klass.section && <Badge>Section {klass.section}</Badge>}
        {klass.academic_year && <Badge>{klass.academic_year}</Badge>}
        {klass.room && <Badge>{klass.room}</Badge>}
        {klass.is_archived && <Badge tone="warning">Archived</Badge>}
        <span className="text-xs text-[var(--app-faint)]">· Teacher: {klass.teacher_name ?? "Unassigned"}</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Students" value={roster.length} icon="users" tone="accent" />
        <StatCard label="Groups" value={groups.length} icon="layers" />
        <StatCard label="Assignments" value={counts.assignments} icon="clipboard" />
        <StatCard label="Study materials" value={counts.materials} icon="book" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.45fr_0.55fr]">
        <section className="app-card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[var(--app-line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <h2 className="app-section-title">Class roster</h2>
              <p className="mt-1 text-xs text-[var(--app-muted)]">
                Add or remove students, organise them into groups, or move them to another class.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput value={search} onChange={setSearch} placeholder="Search roster…" className="w-full sm:w-48" />
              {canManageClasses && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setAddOpen(true)}
                  disabled={availableStudents.length === 0}
                >
                  <Icon name="plus" size={14} /> Add student
                </button>
              )}
            </div>
          </div>

          {roster.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon="users"
                title="No students in this class yet"
                text="Add students from your Vidwan student list to start assigning work and taking attendance."
                action={
                  canManageClasses ? (
                    <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
                      <Icon name="plus" size={15} /> Add first student
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : filteredRoster.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--app-muted)]">No students match “{search}”.</p>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Group / section</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoster.map((row) => (
                      <tr key={row.classStudentId}>
                        <td>
                          <p className="font-medium text-[var(--app-text)]">{row.full_name}</p>
                          <p className="text-xs text-[var(--app-faint)]">{row.email}</p>
                        </td>
                        <td>
                          <input
                            className="input !py-1.5 text-xs"
                            defaultValue={row.group_name ?? ""}
                            placeholder="e.g. Group A"
                            onBlur={(event) => {
                              const value = event.target.value;
                              if ((row.group_name ?? "") !== value.trim()) void updateGroup(row, value);
                            }}
                            disabled={!canManageClasses}
                            aria-label={`Group for ${row.full_name}`}
                          />
                        </td>
                        <td>
                          <Badge tone={row.status === "ACTIVE" ? "success" : "neutral"}>{row.status}</Badge>
                        </td>
                        <td>
                          {canManageClasses ? (
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => {
                                  setMoveTarget(row);
                                  setMoveClassId("");
                                }}
                              >
                                Move
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm !text-red-300/70 hover:!text-red-200"
                                onClick={() => setRemoveTarget(row)}
                              >
                                Remove
                              </button>
                            </div>
                          ) : (
                            <span className="block text-right text-xs text-[var(--app-faint)]">View only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 p-4 md:hidden">
                {filteredRoster.map((row) => (
                  <div key={row.classStudentId} className="app-card-soft p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--app-text)]">{row.full_name}</p>
                        <p className="truncate text-xs text-[var(--app-faint)]">{row.email}</p>
                      </div>
                      <Badge tone={row.status === "ACTIVE" ? "success" : "neutral"}>{row.status}</Badge>
                    </div>
                    <div className="mt-3">
                      <label className="label">Group / section</label>
                      <input
                        className="input"
                        defaultValue={row.group_name ?? ""}
                        placeholder="e.g. Group A"
                        onBlur={(event) => {
                          const value = event.target.value;
                          if ((row.group_name ?? "") !== value.trim()) void updateGroup(row, value);
                        }}
                        disabled={!canManageClasses}
                      />
                    </div>
                    {canManageClasses && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setMoveTarget(row);
                            setMoveClassId("");
                          }}
                        >
                          Move class
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm !text-red-300/80" onClick={() => setRemoveTarget(row)}>
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <div className="space-y-5">
          <section className="app-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="app-section-title">Recent assignments</h2>
              <Link href="/teacher/assignments" className="text-xs text-[#9dc0ff] hover:text-white">View all</Link>
            </div>
            <div className="mt-4 space-y-2">
              {recentAssignments.length === 0 && (
                <p className="text-xs leading-5 text-[var(--app-muted)]">No assignments for this class yet.</p>
              )}
              {recentAssignments.map((assignment) => (
                <Link
                  key={assignment.id}
                  href={`/teacher/assignments/${assignment.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--app-line)] bg-white/[0.02] px-3 py-2.5 transition hover:border-[#7aa7ff]/35"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-[var(--app-text)]">{assignment.title}</span>
                    <span className="block text-[10px] text-[var(--app-faint)]">
                      {assignment.type} · {assignment.due_at ? `Due ${formatDate(assignment.due_at)}` : "No deadline"}
                    </span>
                  </span>
                  <Icon name="chevronRight" size={14} className="shrink-0 text-[var(--app-faint)]" />
                </Link>
              ))}
            </div>
          </section>

          <section className="app-card p-5">
            <h2 className="app-section-title">Quick actions</h2>
            <div className="mt-4 grid gap-2">
              <Link href="/teacher/materials" className="btn btn-secondary !justify-start">
                <Icon name="upload" size={15} /> Share study material
              </Link>
              <Link href="/teacher/attendance" className="btn btn-secondary !justify-start">
                <Icon name="checkSquare" size={15} /> Mark attendance
              </Link>
              <Link href="/teacher/performance" className="btn btn-secondary !justify-start">
                <Icon name="chart" size={15} /> View performance
              </Link>
              <Link href="/teacher/messages" className="btn btn-secondary !justify-start">
                <Icon name="message" size={15} /> Message a student
              </Link>
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={addOpen && canManageClasses}
        onClose={() => setAddOpen(false)}
        title="Add students to this class"
        description="Choose a student and optionally place them in a group or section."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void addStudent()} disabled={busy === "add"}>
              {busy === "add" ? "Adding…" : "Add student"}
            </button>
          </>
        }
      >
        {availableStudents.length === 0 ? (
          <InlineAlert tone="info">Every student on Vidwan is already in this class. Create a new student account from the Students page.</InlineAlert>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="label" htmlFor="add-student">Student</label>
              <select id="add-student" className="select" value={addStudentId} onChange={(event) => setAddStudentId(event.target.value)}>
                <option value="">Choose a student…</option>
                {availableStudents.map((student) => (
                  <option key={student.user_id} value={student.user_id}>
                    {student.full_name} · {student.email}{student.status !== "ACTIVE" ? " (inactive)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="add-group">Group / section (optional)</label>
              <input
                id="add-group"
                className="input"
                value={addGroup}
                onChange={(event) => setAddGroup(event.target.value)}
                placeholder="e.g. Group A"
                list="existing-groups"
              />
              <datalist id="existing-groups">
                {groups.map((group) => <option key={group} value={group} />)}
              </datalist>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(moveTarget) && canManageClasses}
        onClose={() => setMoveTarget(null)}
        title="Move student to another class"
        description={moveTarget ? `Move ${moveTarget.full_name} from "${klass.name}" to another class.` : ""}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setMoveTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => void moveStudent()} disabled={!moveClassId || busy === "move"}>
              {busy === "move" ? "Moving…" : "Move student"}
            </button>
          </>
        }
      >
        <label className="label" htmlFor="move-class">Destination class</label>
        <select id="move-class" className="select" value={moveClassId} onChange={(event) => setMoveClassId(event.target.value)}>
          <option value="">Choose a class…</option>
          {classes
            .filter((item) => item.id !== classId && !item.is_archived)
            .map((item) => (
              <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
            ))}
        </select>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget) && canManageClasses}
        title="Remove student from this class?"
        text={removeTarget ? `${removeTarget.full_name} will lose access to this class's materials and assignments. Their account is not deleted.` : ""}
        confirmLabel="Remove from class"
        busy={busy === "remove"}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => void removeStudent()}
      />
    </div>
  );
}
