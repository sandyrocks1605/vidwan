"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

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
  StatCard,
} from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { WEEKDAYS, WEEKDAYS_SHORT, formatTime, isSafeUrl } from "@/lib/format";
import { fetchClasses, fetchTeacherProfiles, type ClassInfo } from "@/lib/data";
import type { TimetableSlot } from "@/lib/types";

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

type SlotForm = {
  id?: string;
  title: string;
  class_id: string;
  teacher_id: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  location: string;
  meeting_link: string;
};

function blankSlot(): SlotForm {
  return {
    title: "",
    class_id: "",
    teacher_id: "",
    day_of_week: "1",
    start_time: "16:00",
    end_time: "17:00",
    location: "",
    meeting_link: "",
  };
}

export default function TimetableView({ isAdmin = false }: { isAdmin?: boolean }) {
  const { userId, role } = useAppSession();
  const toast = useToast();
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [teachers, setTeachers] = useState<Array<{ user_id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<SlotForm>(blankSlot());
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TimetableSlot | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [slotResult, classList] = await Promise.all([
        supabase.from("timetable_slots").select("*").order("start_time", { ascending: true }),
        fetchClasses(supabase),
      ]);
      if (slotResult.error) throw slotResult.error;
      setSlots((slotResult.data ?? []) as TimetableSlot[]);
      setClasses(classList);
      if (isAdmin) {
        const profiles = await fetchTeacherProfiles(supabase);
        setTeachers(profiles.map((profile) => ({ user_id: profile.user_id, name: profile.name })));
      }
    } catch {
      setError("The timetable could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);
  const teacherMap = useMemo(() => new Map(teachers.map((item) => [item.user_id, item.name])), [teachers]);

  const today = new Date().getDay();
  const todaySlots = slots.filter((slot) => slot.day_of_week === today);

  const openCreate = () => {
    setForm({ ...blankSlot(), teacher_id: isAdmin ? teachers[0]?.user_id ?? "" : userId });
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (slot: TimetableSlot) => {
    setForm({
      id: slot.id,
      title: slot.title,
      class_id: slot.class_id ?? "",
      teacher_id: slot.teacher_id,
      day_of_week: String(slot.day_of_week),
      start_time: slot.start_time.slice(0, 5),
      end_time: slot.end_time.slice(0, 5),
      location: slot.location ?? "",
      meeting_link: slot.meeting_link ?? "",
    });
    setFormError("");
    setModalOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return setFormError("A lesson title is required.");
    if (form.end_time <= form.start_time) return setFormError("The end time must be after the start time.");
    if (form.meeting_link.trim() && !isSafeUrl(form.meeting_link.trim())) {
      return setFormError("The meeting link must start with http:// or https://.");
    }
    setSaving(true);
    setFormError("");
    try {
      const supabase = getSupabaseClient();
      const teacherId = isAdmin ? form.teacher_id || userId : userId;
      const payload = {
        title: form.title.trim(),
        class_id: form.class_id || null,
        teacher_id: teacherId,
        day_of_week: Number(form.day_of_week),
        start_time: form.start_time,
        end_time: form.end_time,
        location: form.location.trim() || null,
        meeting_link: form.meeting_link.trim() || null,
      };
      if (form.id) {
        const { error: updateError } = await supabase.from("timetable_slots").update(payload).eq("id", form.id);
        if (updateError) throw updateError;
        toast.push("Timetable updated.");
      } else {
        const { error: insertError } = await supabase.from("timetable_slots").insert({ ...payload, created_by: userId });
        if (insertError) throw insertError;
        toast.push("Lesson added to the weekly timetable.");
      }
      setModalOpen(false);
      await load();
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : "The lesson could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const { error: deleteError } = await getSupabaseClient().from("timetable_slots").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      toast.push("Lesson removed.");
      setDeleteTarget(null);
      await load();
    } catch {
      toast.push("The lesson could not be removed.", "error");
    } finally {
      setSaving(false);
    }
  };

  const teacherMode = role === "teacher" || isAdmin;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Weekly schedule"
        title="Timetable"
        description="Plan recurring lessons, attach a class or meeting link and see each week at a glance."
        actions={
          teacherMode ? (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={16} /> Add lesson
            </button>
          ) : undefined
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Weekly lessons" value={slots.length} icon="calendar" tone="accent" />
        <StatCard label="Today" value={todaySlots.length} icon="clock" hint={WEEKDAYS[today]} />
        <StatCard label="Classes scheduled" value={new Set(slots.map((slot) => slot.class_id).filter(Boolean)).size} icon="cap" />
      </div>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((item) => <LoadingCard key={item} />)}</div>
      ) : slots.length === 0 ? (
        <EmptyState
          icon="calendar"
          title="No weekly lessons yet"
          text={teacherMode ? "Add your first recurring lesson so students know when your class meets." : "Your teachers have not published a weekly timetable yet."}
          action={
            teacherMode ? (
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={15} /> Add lesson
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 lg:grid-cols-7">
          {DAY_ORDER.map((day) => {
            const daySlots = slots.filter((slot) => slot.day_of_week === day);
            return (
              <section
                key={day}
                className={`app-card flex min-h-[160px] flex-col p-3 ${day === today ? "!border-[#7aa7ff]/40" : ""}`}
              >
                <div className="flex items-center justify-between px-1 pb-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--app-faint)]">
                    <span className="sm:hidden">{WEEKDAYS[day]}</span>
                    <span className="hidden sm:inline">{WEEKDAYS_SHORT[day]}</span>
                  </p>
                  {day === today && <Badge tone="info">Today</Badge>}
                </div>
                <div className="space-y-2">
                  {daySlots.length === 0 && (
                    <p className="rounded-lg border border-dashed border-[var(--app-line)] px-2 py-4 text-center text-[10px] text-[var(--app-faint)]">Free</p>
                  )}
                  {daySlots.map((slot) => (
                    <article key={slot.id} className="rounded-xl border border-[var(--app-line)] bg-white/[0.03] p-3">
                      <p className="text-[11px] font-medium text-[#9dc0ff]">
                        {formatTime(slot.start_time)} – {formatTime(slot.end_time)}
                      </p>
                      <p className="mt-1 text-xs font-semibold leading-5 text-[var(--app-text)]">{slot.title}</p>
                      {slot.class_id && (
                        <p className="mt-1 truncate text-[10px] text-[var(--app-faint)]">{classMap.get(slot.class_id)?.name ?? "Class"}</p>
                      )}
                      {isAdmin && teacherMap.get(slot.teacher_id) && (
                        <p className="mt-0.5 truncate text-[10px] text-[var(--app-faint)]">{teacherMap.get(slot.teacher_id)}</p>
                      )}
                      {slot.location && <p className="mt-1 truncate text-[10px] text-[var(--app-muted)]">{slot.location}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        {slot.meeting_link && isSafeUrl(slot.meeting_link) && (
                          <a href={slot.meeting_link} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm !min-h-7 !px-2 !text-[10px]">
                            Join
                          </a>
                        )}
                        {teacherMode && (
                          <>
                            <button type="button" className="btn btn-ghost btn-sm !min-h-7 !px-2 !text-[10px]" onClick={() => openEdit(slot)} aria-label={`Edit ${slot.title}`}>
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm !min-h-7 !px-2 !text-[10px] !text-red-300/70 hover:!text-red-200"
                              onClick={() => setDeleteTarget(slot)}
                              aria-label={`Delete ${slot.title}`}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {teacherMode && (
        <>
          <Modal
            open={modalOpen}
            onClose={saving ? () => {} : () => setModalOpen(false)}
            title={form.id ? "Edit lesson" : "Add weekly lesson"}
            description="This lesson repeats every week on the chosen day."
            wide
            footer={
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
                <button type="submit" form="slot-form" className="btn btn-primary" disabled={saving}>
                  {saving ? "Saving…" : form.id ? "Save changes" : "Add lesson"}
                </button>
              </>
            }
          >
            <form id="slot-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label" htmlFor="slot-title">Lesson title *</label>
                <input
                  id="slot-title"
                  className="input"
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  placeholder="e.g. Debate practice"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="slot-day">Day *</label>
                <select
                  id="slot-day"
                  className="select"
                  value={form.day_of_week}
                  onChange={(event) => setForm({ ...form, day_of_week: event.target.value })}
                >
                  {DAY_ORDER.map((day) => <option key={day} value={day}>{WEEKDAYS[day]}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="slot-class">Class</label>
                <select
                  id="slot-class"
                  className="select"
                  value={form.class_id}
                  onChange={(event) => setForm({ ...form, class_id: event.target.value })}
                >
                  <option value="">No specific class</option>
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
                  ))}
                </select>
              </div>
              {isAdmin && (
                <div>
                  <label className="label" htmlFor="slot-teacher">Teacher</label>
                  <select
                    id="slot-teacher"
                    className="select"
                    value={form.teacher_id}
                    onChange={(event) => setForm({ ...form, teacher_id: event.target.value })}
                  >
                    <option value="">Me (administrator)</option>
                    {teachers.map((teacher) => (
                      <option key={teacher.user_id} value={teacher.user_id}>{teacher.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="slot-start">Start *</label>
                  <input
                    id="slot-start"
                    type="time"
                    className="input"
                    value={form.start_time}
                    onChange={(event) => setForm({ ...form, start_time: event.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="label" htmlFor="slot-end">End *</label>
                  <input
                    id="slot-end"
                    type="time"
                    className="input"
                    value={form.end_time}
                    onChange={(event) => setForm({ ...form, end_time: event.target.value })}
                    required
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="slot-location">Location</label>
                <input
                  id="slot-location"
                  className="input"
                  value={form.location}
                  onChange={(event) => setForm({ ...form, location: event.target.value })}
                  placeholder="Room 4 / Online"
                />
              </div>
              <div>
                <label className="label" htmlFor="slot-link">Meeting link (optional)</label>
                <input
                  id="slot-link"
                  type="url"
                  className="input"
                  value={form.meeting_link}
                  onChange={(event) => setForm({ ...form, meeting_link: event.target.value })}
                  placeholder="https://meet.google.com/…"
                />
              </div>
              {formError && <div className="sm:col-span-2"><InlineAlert tone="error">{formError}</InlineAlert></div>}
            </form>
          </Modal>

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            title="Remove this lesson?"
            text={deleteTarget ? `"${deleteTarget.title}" will be removed from the weekly timetable.` : ""}
            confirmLabel="Remove lesson"
            busy={saving}
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => void remove()}
          />
        </>
      )}
    </div>
  );
}
