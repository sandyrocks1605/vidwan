"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";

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
import { formatDate, formatTime, isSafeUrl, todayISO } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Meeting } from "@/lib/types";

type GoogleStatus = {
  configured: boolean;
  missing: string[];
  redirectUri: string;
  connected: boolean;
  googleEmail: string | null;
};

type MeetingForm = {
  title: string;
  description: string;
  date: string;
  start_time: string;
  duration: string;
  class_id: string;
  meeting_type: Meeting["meeting_type"];
  location: string;
  meeting_link: string;
};

const MEETING_TYPES: Meeting["meeting_type"][] = ["CLASS", "MUN TRAINING", "WORKSHOP", "MOCK MUN", "DEBATE", "OTHER"];

function blankForm(classId = ""): MeetingForm {
  return {
    title: "",
    description: "",
    date: todayISO(),
    start_time: "17:00",
    duration: "60",
    class_id: classId,
    meeting_type: "CLASS",
    location: "Google Meet",
    meeting_link: "",
  };
}

function endTimeFrom(start: string, durationMinutes: number) {
  const [hours, minutes] = start.split(":").map(Number);
  if (Number.isNaN(hours)) return "";
  const total = (hours * 60 + (minutes || 0) + (Number.isFinite(durationMinutes) ? durationMinutes : 60)) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function meetingStart(meeting: Pick<Meeting, "date" | "start_time">) {
  return new Date(`${meeting.date}T${meeting.start_time}`).getTime();
}

export default function MeetingsView() {
  const { userId, role, permissions } = useAppSession();
  const pathname = usePathname();
  const toast = useToast();
  const canCreateMeetings = role === "admin" || permissions.can_create_meetings !== false;

  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"upcoming" | "history" | "all">("upcoming");
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [googleChecked, setGoogleChecked] = useState(false);

  const [mode, setMode] = useState<"google" | "manual" | null>(null);
  const [editing, setEditing] = useState<Meeting | null>(null);
  const [form, setForm] = useState<MeetingForm>(blankForm());
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Meeting | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Meeting | null>(null);
  const [busyId, setBusyId] = useState("");
  const [remindingId, setRemindingId] = useState("");
  const [pageNotice, setPageNotice] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);
  const [now, setNow] = useState(0);

  const returnPath = pathname.startsWith("/admin/") ? "/admin/meetings" : "/teacher/meetings";
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const loadGoogle = useCallback(async () => {
    try {
      const response = await fetch("/api/google/status", { cache: "no-store" });
      if (!response.ok) throw new Error("status");
      setGoogle((await response.json()) as GoogleStatus);
    } catch {
      setGoogle(null);
    } finally {
      setGoogleChecked(true);
    }
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [meetingResult, classList] = await Promise.all([
        supabase.from("meetings").select("*").order("date", { ascending: true }).order("start_time", { ascending: true }),
        fetchClasses(supabase),
      ]);
      if (meetingResult.error) throw meetingResult.error;
      setMeetings((meetingResult.data ?? []) as Meeting[]);
      setClasses(classList);
      setNow(Date.now());
    } catch {
      setError("Meetings could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    void Promise.resolve().then(loadGoogle);
  }, [load, loadGoogle]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("google");
    if (!result) return;
    void Promise.resolve().then(() => {
      if (result === "connected") {
        setPageNotice({ tone: "success", text: "Google account connected. You can now create Google Meet classes." });
      } else if (result === "denied") {
        setPageNotice({ tone: "warning", text: "Google connection was cancelled." });
      } else if (result === "not_configured") {
        setPageNotice({ tone: "warning", text: "Google Meet is not configured on the server yet. Follow the setup steps below." });
        setSetupOpen(true);
      } else {
        setPageNotice({ tone: "error", text: "Google could not be connected. Please try again." });
      }
    });
    window.history.replaceState(null, "", pathname);
  }, [pathname]);

  const classNames = useMemo(() => new Map(classes.map((item) => [item.id, item.name])), [classes]);

  const upcoming = useMemo(
    () =>
      meetings
        .filter((item) => item.status === "UPCOMING" && meetingStart(item) >= now - 30 * 60 * 1000)
        .sort((a, b) => meetingStart(a) - meetingStart(b)),
    [meetings, now]
  );

  const history = useMemo(
    () =>
      meetings
        .filter((item) => item.status !== "UPCOMING" || meetingStart(item) < now - 30 * 60 * 1000)
        .sort((a, b) => meetingStart(b) - meetingStart(a)),
    [meetings, now]
  );

  const visible = useMemo(() => {
    const base = view === "upcoming" ? upcoming : view === "history" ? history : [...upcoming, ...history];
    const term = search.trim().toLowerCase();
    if (!term) return base;
    return base.filter((item) =>
      [item.title, item.description, item.location, classNames.get(item.class_id ?? "") ?? ""]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [view, upcoming, history, search, classNames]);

  const openGoogleFlow = () => {
    if (!canCreateMeetings) {
      toast.push("Creating meetings is disabled for your teacher account by the administrator.", "error");
      return;
    }
    if (!google) {
      void loadGoogle();
      toast.push("Checking your Google connection…", "info");
      return;
    }
    if (!google.configured) {
      setSetupOpen(true);
      return;
    }
    if (!google.connected) {
      window.location.href = new URL(`/api/google/connect?return=${encodeURIComponent(returnPath)}`, window.location.origin).toString();
      return;
    }
    setEditing(null);
    setForm(blankForm(classes[0]?.id ?? ""));
    setFormError("");
    setMode("google");
  };

  const openManualCreate = () => {
    if (!canCreateMeetings) {
      toast.push("Creating meetings is disabled for your teacher account by the administrator.", "error");
      return;
    }
    setEditing(null);
    setForm({ ...blankForm(classes[0]?.id ?? ""), location: "Vidwan Studio", meeting_link: "" });
    setFormError("");
    setMode("manual");
  };

  const openEdit = (meeting: Meeting) => {
    if (!canCreateMeetings) {
      toast.push("Editing meetings is disabled for your teacher account by the administrator.", "error");
      return;
    }
    setEditing(meeting);
    setForm({
      title: meeting.title,
      description: meeting.description,
      date: meeting.date,
      start_time: meeting.start_time.slice(0, 5),
      duration: String(meeting.duration_minutes || 60),
      class_id: meeting.class_id ?? "",
      meeting_type: meeting.meeting_type,
      location: meeting.location,
      meeting_link: meeting.meeting_link ?? "",
    });
    setFormError("");
    setMode(meeting.google_event_id ? "google" : "manual");
  };

  const submitGoogle = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return setFormError("A meeting title is required.");
    if (!form.class_id) return setFormError("Select the class that should join this meeting.");
    setSaving(true);
    setFormError("");
    try {
      const payload = {
        meeting_id: editing?.id,
        title: form.title.trim(),
        description: form.description.trim(),
        date: form.date,
        start_time: form.start_time,
        duration_minutes: Number(form.duration) || 60,
        class_id: form.class_id,
        meeting_type: form.meeting_type,
      };
      const response = await fetch("/api/google/meet", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
      if (!response.ok) {
        if (result.code === "GOOGLE_NOT_CONNECTED" || result.code === "GOOGLE_RECONNECT") {
          void loadGoogle();
        }
        throw new Error(result.error || "Google Meet could not be created.");
      }
      toast.push(editing ? "Google Meet updated." : "Google Meet created and shared with the class.");
      setMode(null);
      setEditing(null);
      await load();
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : "Google Meet could not be created.");
    } finally {
      setSaving(false);
    }
  };

  const submitManual = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return setFormError("A meeting title is required.");
    if (form.meeting_link.trim() && !isSafeUrl(form.meeting_link.trim())) {
      return setFormError("The meeting link must start with http:// or https://.");
    }
    setSaving(true);
    setFormError("");
    try {
      const supabase = getSupabaseClient();
      const duration = Number(form.duration) || 60;
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        date: form.date,
        start_time: form.start_time,
        end_time: endTimeFrom(form.start_time, duration) || null,
        duration_minutes: duration,
        meeting_type: form.meeting_type,
        location: form.location.trim() || "In person",
        meeting_link: form.meeting_link.trim() || null,
        class_id: form.class_id || null,
        status: "UPCOMING" as const,
      };
      if (editing) {
        const { error: updateError } = await supabase.from("meetings").update(payload).eq("id", editing.id);
        if (updateError) throw updateError;
        toast.push("Meeting updated.");
      } else {
        const { error: insertError } = await supabase
          .from("meetings")
          .insert({ ...payload, created_by: userId });
        if (insertError) throw insertError;
        toast.push("Meeting scheduled.");
      }
      setMode(null);
      setEditing(null);
      await load();
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : "The meeting could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const cancelMeeting = async () => {
    if (!cancelTarget) return;
    setBusyId(cancelTarget.id);
    try {
      if (cancelTarget.google_event_id) {
        const response = await fetch("/api/google/meet", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ meeting_id: cancelTarget.id, mode: "cancel" }),
        });
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(result.error || "The meeting could not be cancelled.");
      } else {
        const { error: updateError } = await getSupabaseClient()
          .from("meetings")
          .update({ status: "CANCELLED" })
          .eq("id", cancelTarget.id);
        if (updateError) throw updateError;
      }
      toast.push("Meeting cancelled. Students can see the change.");
      setCancelTarget(null);
      await load();
    } catch (cancelError) {
      toast.push(cancelError instanceof Error ? cancelError.message : "The meeting could not be cancelled.", "error");
    } finally {
      setBusyId("");
    }
  };

  const deleteMeeting = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      if (deleteTarget.google_event_id) {
        const response = await fetch("/api/google/meet", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ meeting_id: deleteTarget.id, mode: "delete" }),
        });
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(result.error || "The meeting could not be deleted.");
      } else {
        const { error: deleteError } = await getSupabaseClient().from("meetings").delete().eq("id", deleteTarget.id);
        if (deleteError) throw deleteError;
      }
      toast.push("Meeting deleted.");
      setDeleteTarget(null);
      await load();
    } catch (deleteError) {
      toast.push(deleteError instanceof Error ? deleteError.message : "The meeting could not be deleted.", "error");
    } finally {
      setBusyId("");
    }
  };

  const sendReminder = async (meeting: Meeting) => {
    setRemindingId(meeting.id);
    try {
      const response = await fetch("/api/notifications/remind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meeting_id: meeting.id }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; sent?: number };
      if (!response.ok) throw new Error(result.error || "Reminders could not be sent.");
      toast.push(
        result.sent
          ? `Reminder sent to ${result.sent} student${result.sent === 1 ? "" : "s"}.`
          : "No active students are in this audience yet."
      );
    } catch (remindError) {
      toast.push(remindError instanceof Error ? remindError.message : "Reminders could not be sent.", "error");
    } finally {
      setRemindingId("");
    }
  };

  const disconnectGoogle = async () => {
    try {
      const response = await fetch("/api/google/disconnect", { method: "POST" });
      if (!response.ok) throw new Error("disconnect");
      toast.push("Google account disconnected.");
      await loadGoogle();
    } catch {
      toast.push("Google could not be disconnected. Please try again.", "error");
    }
  };

  const activeModal = mode;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Online classes"
        title="Meetings"
        description="Create real Google Meet classes, schedule sessions and keep every student's calendar up to date."
        actions={
          canCreateMeetings ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={openManualCreate}>
                <Icon name="calendar" size={15} /> Schedule manually
              </button>
              <button type="button" className="btn btn-primary" onClick={openGoogleFlow}>
                <Icon name="video" size={16} /> Create Google Meet
              </button>
            </>
          ) : undefined
        }
      />

      {pageNotice && <InlineAlert tone={pageNotice.tone}>{pageNotice.text}</InlineAlert>}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {!canCreateMeetings && (
        <InlineAlert tone="warning">
          Creating and editing meetings is disabled for your teacher account by the administrator. You can still view and join meetings.
        </InlineAlert>
      )}

      <section className="app-card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                google?.connected
                  ? "border-emerald-300/25 bg-emerald-300/[0.07] text-emerald-200"
                  : google?.configured
                    ? "border-[#7aa7ff]/25 bg-[#7aa7ff]/[0.08] text-[#9dc0ff]"
                    : "border-amber-300/25 bg-amber-300/[0.07] text-amber-200"
              }`}
            >
              <Icon name="video" size={18} />
            </span>
            <div>
              <h2 className="app-section-title">Google Meet integration</h2>
              {!googleChecked && <p className="mt-1 text-xs text-[var(--app-muted)]">Checking Google configuration…</p>}
              {googleChecked && google?.configured && google.connected && (
                <p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">
                  Connected as <span className="font-medium text-[var(--app-text)]">{google.googleEmail || "Google account"}</span>. New meetings are created in Google Calendar with a real Meet link.
                </p>
              )}
              {googleChecked && google?.configured && !google.connected && (
                <p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">
                  Google is configured. Connect your Google account once, then create Meet classes in one click.
                </p>
              )}
              {googleChecked && google && !google.configured && (
                <p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">
                  Server setup is missing: {google.missing.join(", ")}. Manual scheduling still works, but Google Meet links cannot be created until this is configured.
                </p>
              )}
              {googleChecked && !google && (
                <p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">
                  We could not read the Google connection status. Check the server configuration.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {google?.configured && !google.connected && (
              <a href={`/api/google/connect?return=${encodeURIComponent(returnPath)}`} className="btn btn-primary btn-sm">
                <Icon name="link" size={14} /> Connect Google
              </a>
            )}
            {google?.configured && google.connected && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void disconnectGoogle()}>
                Disconnect Google
              </button>
            )}
            {google && !google.configured && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSetupOpen(true)}>
                <Icon name="settings" size={14} /> View setup steps
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Upcoming sessions" value={upcoming.length} icon="calendar" tone="accent" />
        <StatCard label="Google Meet classes" value={meetings.filter((item) => item.google_event_id).length} icon="video" />
        <StatCard label="Past & cancelled" value={history.length} icon="clock" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1">
          {(["upcoming", "history", "all"] as const).map((option) => (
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
        <SearchInput value={search} onChange={setSearch} placeholder="Search meetings…" className="sm:w-72" />
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon="video"
          title={search ? "No meetings match your search" : view === "history" ? "No past meetings yet" : "No upcoming classes"}
          text="Click “Create Google Meet” to generate a real Meet link and share it with a class automatically."
          action={
            !search && view !== "history" && canCreateMeetings ? (
              <button type="button" className="btn btn-primary" onClick={openGoogleFlow}>
                <Icon name="video" size={15} /> Create Google Meet
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {visible.map((meeting) => {
            const isUpcoming = meeting.status === "UPCOMING" && meetingStart(meeting) >= now - 30 * 60 * 1000;
            const className = meeting.class_id ? classNames.get(meeting.class_id) ?? "Class" : "All students";
            return (
              <article key={meeting.id} className={`app-card app-card-hover p-5 ${!isUpcoming ? "opacity-80" : ""}`}>
                <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 gap-4">
                    <div className="hidden h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-[var(--app-line)] bg-white/[0.03] sm:flex">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--app-faint)]">
                        {new Date(`${meeting.date}T12:00:00`).toLocaleDateString("en-IN", { month: "short" })}
                      </span>
                      <span className="text-lg font-semibold leading-none text-[#9dc0ff]">{meeting.date.slice(8, 10)}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="info">{meeting.meeting_type}</Badge>
                        <Badge>{className}</Badge>
                        {meeting.google_event_id && <Badge tone="success">Google Meet</Badge>}
                        {meeting.status === "CANCELLED" && <Badge tone="danger">Cancelled</Badge>}
                        {meeting.status === "COMPLETED" && <Badge>Completed</Badge>}
                        {meeting.status === "UPCOMING" && !isUpcoming && <Badge>Ended</Badge>}
                      </div>
                      <h3 className="mt-2.5 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)] sm:text-lg">
                        {meeting.title}
                      </h3>
                      {meeting.description && (
                        <p className="mt-1.5 max-w-2xl whitespace-pre-wrap text-sm leading-6 text-[var(--app-muted)]">{meeting.description}</p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[var(--app-muted)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="calendar" size={13} className="text-[var(--app-faint)]" />
                          {formatDate(meeting.date)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="clock" size={13} className="text-[var(--app-faint)]" />
                          {formatTime(meeting.start_time)}
                          {meeting.end_time ? ` – ${formatTime(meeting.end_time)}` : ""}
                        </span>
                        {meeting.location && (
                          <span className="inline-flex items-center gap-1.5">
                            <Icon name="globe" size={13} className="text-[var(--app-faint)]" />
                            {meeting.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--app-line)] pt-4 lg:max-w-xs lg:justify-end lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                    {isUpcoming && meeting.meeting_link && isSafeUrl(meeting.meeting_link) && (
                      <a href={meeting.meeting_link} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                        <Icon name="video" size={13} /> Join
                      </a>
                    )}
                    {meeting.calendar_link && isSafeUrl(meeting.calendar_link) && (
                      <a href={meeting.calendar_link} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                        <Icon name="external" size={13} /> Calendar
                      </a>
                    )}
                    {isUpcoming && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void sendReminder(meeting)}
                        disabled={remindingId === meeting.id}
                      >
                        <Icon name="bell" size={13} /> {remindingId === meeting.id ? "Sending…" : "Remind"}
                      </button>
                    )}
                    {canCreateMeetings && (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(meeting)}>
                          <Icon name="edit" size={13} /> Edit
                        </button>
                        {isUpcoming && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm !text-amber-200/80 hover:!text-amber-100"
                            onClick={() => setCancelTarget(meeting)}
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm !text-red-300/70 hover:!text-red-200"
                          onClick={() => setDeleteTarget(meeting)}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={activeModal !== null && canCreateMeetings}
        onClose={saving ? () => {} : () => setMode(null)}
        title={
          activeModal === "google"
            ? editing
              ? "Edit Google Meet"
              : "Create Google Meet"
            : editing
              ? "Edit meeting"
              : "Schedule a meeting"
        }
        description={
          activeModal === "google"
            ? "Vidwan creates a Google Calendar event with a Meet link and shares it with the selected class."
            : "Add the session details. Students in the selected class see it on their schedule."
        }
        wide
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setMode(null)} disabled={saving}>
              Cancel
            </button>
            <button
              type="submit"
              form="meeting-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving
                ? activeModal === "google"
                  ? "Talking to Google…"
                  : "Saving…"
                : activeModal === "google"
                  ? editing
                    ? "Update Google Meet"
                    : "Create Meet link"
                  : editing
                    ? "Save changes"
                    : "Schedule meeting"}
            </button>
          </>
        }
      >
        <form id="meeting-form" onSubmit={activeModal === "google" ? submitGoogle : submitManual} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="meeting-title">Meeting title *</label>
            <input
              id="meeting-title"
              className="input"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="e.g. MUN Research Session"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="meeting-class">Class *</label>
            <select
              id="meeting-class"
              className="select"
              value={form.class_id}
              onChange={(event) => setForm({ ...form, class_id: event.target.value })}
              required
            >
              <option value="">Choose a class…</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}{item.section ? ` · ${item.section}` : ""}
                </option>
              ))}
            </select>
            {classes.length === 0 && (
              <p className="mt-1.5 text-xs text-amber-200/80">Create a class first so students can be invited.</p>
            )}
          </div>
          <div>
            <label className="label" htmlFor="meeting-type">Meeting type</label>
            <select
              id="meeting-type"
              className="select"
              value={form.meeting_type}
              onChange={(event) => setForm({ ...form, meeting_type: event.target.value as Meeting["meeting_type"] })}
            >
              {MEETING_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="meeting-date">Date *</label>
            <input
              id="meeting-date"
              type="date"
              className="input"
              value={form.date}
              onChange={(event) => setForm({ ...form, date: event.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="meeting-start">Start time *</label>
              <input
                id="meeting-start"
                type="time"
                className="input"
                value={form.start_time}
                onChange={(event) => setForm({ ...form, start_time: event.target.value })}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="meeting-duration">Minutes *</label>
              <input
                id="meeting-duration"
                type="number"
                min={10}
                max={480}
                step={5}
                className="input"
                value={form.duration}
                onChange={(event) => setForm({ ...form, duration: event.target.value })}
                required
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="meeting-description">Description</label>
            <textarea
              id="meeting-description"
              className="textarea"
              rows={3}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="What will students prepare or discuss?"
            />
          </div>
          {activeModal === "manual" && (
            <>
              <div>
                <label className="label" htmlFor="meeting-location">Location</label>
                <input
                  id="meeting-location"
                  className="input"
                  value={form.location}
                  onChange={(event) => setForm({ ...form, location: event.target.value })}
                  placeholder="Vidwan Studio / Room 4"
                />
              </div>
              <div>
                <label className="label" htmlFor="meeting-link">Meeting link (optional)</label>
                <input
                  id="meeting-link"
                  type="url"
                  className="input"
                  value={form.meeting_link}
                  onChange={(event) => setForm({ ...form, meeting_link: event.target.value })}
                  placeholder="https://…"
                />
              </div>
            </>
          )}
          {formError && (
            <div className="sm:col-span-2 space-y-2">
              <InlineAlert tone="error">{formError}</InlineAlert>
              {(formError.toLowerCase().includes("reconnect") || formError.toLowerCase().includes("connect your google")) && (
                <a href={`/api/google/connect?return=${encodeURIComponent(returnPath)}`} className="btn btn-secondary btn-sm">
                  <Icon name="link" size={14} /> Reconnect Google
                </a>
              )}
            </div>
          )}
        </form>
      </Modal>

      <Modal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        title="Set up Google Meet"
        description="One-time setup in Google Cloud and your server environment. Until then, manual scheduling works and no meeting links are faked."
        wide
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setSetupOpen(false)}>Close</button>
        }
      >
        <div className="space-y-5 text-sm leading-6 text-[var(--app-muted)]">
          <ol className="space-y-4">
            <li>
              <p className="font-medium text-[var(--app-text)]">1. Create or select a Google Cloud project</p>
              <p className="mt-1">
                Open Google Cloud Console → APIs &amp; Services → Library → enable <strong className="text-[var(--app-text)]">Google Calendar API</strong>. In OAuth consent screen, add the Vidwan teacher Google accounts as test users while the app is in testing.
              </p>
            </li>
            <li>
              <p className="font-medium text-[var(--app-text)]">2. Create an OAuth 2.0 Client ID (Web application)</p>
              <p className="mt-1">Add this exact Authorized redirect URI:</p>
              <code className="mt-2 block break-all rounded-lg border border-[var(--app-line-strong)] bg-black/30 px-3 py-2 text-xs text-[#b9d2ff]">
                {google?.redirectUri || `${origin}/api/google/callback`}
              </code>
            </li>
            <li>
              <p className="font-medium text-[var(--app-text)]">3. Add server environment variables</p>
              <p className="mt-1">In Vercel → Project Settings → Environment Variables (or .env.local), add:</p>
              <code className="mt-2 block rounded-lg border border-[var(--app-line-strong)] bg-black/30 px-3 py-2 text-xs leading-6 text-[#b9d2ff]">
                GOOGLE_CLIENT_ID=…{"\n"}
                GOOGLE_CLIENT_SECRET=…{"\n"}
                GOOGLE_REDIRECT_URI={google?.redirectUri || `${origin}/api/google/callback`}
              </code>
              <p className="mt-1.5 text-xs">
                Optional: set <code>VIDWAN_TOKEN_KEY</code> to a long random string to encrypt stored Google tokens. Without it, Vidwan derives the encryption key from the server-only Supabase service role key. Never use the NEXT_PUBLIC_ prefix for these values.
              </p>
            </li>
            <li>
              <p className="font-medium text-[var(--app-text)]">4. Redeploy, then connect Google</p>
              <p className="mt-1">Return to this page and click Connect Google. Your tokens are stored only on the server and refreshed automatically.</p>
            </li>
          </ol>
          {google && !google.configured && (
            <InlineAlert tone="warning">Currently missing: {google.missing.join(", ")}</InlineAlert>
          )}
          <InlineAlert tone="info">
            Required Google API scopes: openid, email and https://www.googleapis.com/auth/calendar.events. Vidwan never stores your Google password and never exposes tokens to the browser.
          </InlineAlert>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel this class?"
        text={
          cancelTarget
            ? `"${cancelTarget.title}" will be marked as cancelled and students will be notified.${cancelTarget.google_event_id ? " The Google Calendar event will also be removed." : ""}`
            : ""
        }
        confirmLabel="Cancel meeting"
        busy={busyId === cancelTarget?.id}
        danger={false}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => void cancelMeeting()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this meeting?"
        text={
          deleteTarget
            ? `"${deleteTarget.title}" will be removed from Vidwan${deleteTarget.google_event_id ? " and from Google Calendar" : ""}. This cannot be undone.`
            : ""
        }
        confirmLabel="Delete meeting"
        busy={busyId === deleteTarget?.id}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void deleteMeeting()}
      />
    </div>
  );
}
