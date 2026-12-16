"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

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
import { formatBytes, formatDateTime, toInputDateTime } from "@/lib/format";
import { downloadFile, getSignedUrl, removeFile, sanitizeFileName, uploadFile, validateFile } from "@/lib/storage";
import { fetchTeacherProfiles } from "@/lib/data";
import type { TeacherInboxItem, TeacherInboxStatus, TeacherProfile } from "@/lib/types";

type InboxType = TeacherInboxItem["type"];

const TYPE_OPTIONS: Array<{ value: InboxType; label: string; icon: string }> = [
  { value: "MESSAGE", label: "Message", icon: "message" },
  { value: "NOTE", label: "Note", icon: "book" },
  { value: "PDF", label: "PDF document", icon: "file" },
  { value: "TASK", label: "Task", icon: "clipboard" },
];

const PDF_RULES = [".pdf", "application/pdf"];

type InboxForm = {
  id?: string;
  type: InboxType;
  title: string;
  body: string;
  due_at: string;
  recipientMode: "all" | "selected";
  recipientIds: string[];
};

function blankForm(): InboxForm {
  return {
    type: "MESSAGE",
    title: "",
    body: "",
    due_at: "",
    recipientMode: "all",
    recipientIds: [],
  };
}

function typeMeta(type: InboxType) {
  return TYPE_OPTIONS.find((option) => option.value === type) ?? TYPE_OPTIONS[0];
}

export default function AdminTeacherInboxView() {
  const { userId } = useAppSession();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<TeacherInboxItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherProfile[]>([]);
  const [statuses, setStatuses] = useState<TeacherInboxStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<InboxForm>(blankForm());
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TeacherInboxItem | null>(null);
  const [busyId, setBusyId] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [itemRes, teacherList, statusRes] = await Promise.all([
        supabase.from("teacher_inbox_items").select("*").order("created_at", { ascending: false }),
        fetchTeacherProfiles(supabase),
        supabase.from("teacher_inbox_status").select("*"),
      ]);
      if (itemRes.error) throw itemRes.error;
      if (statusRes.error) throw statusRes.error;
      setItems((itemRes.data ?? []) as TeacherInboxItem[]);
      setTeachers(teacherList);
      setStatuses((statusRes.data ?? []) as TeacherInboxStatus[]);
      setNow(Date.now());
    } catch {
      setError("Teacher inbox could not be loaded. Run supabase/admin_teacher_inbox.sql in Supabase first.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const teacherMap = useMemo(() => new Map(teachers.map((teacher) => [teacher.user_id, teacher])), [teachers]);
  const activeTeachers = useMemo(() => teachers.filter((teacher) => teacher.status === "ACTIVE"), [teachers]);

  const statusByItem = useMemo(() => {
    const map = new Map<string, TeacherInboxStatus[]>();
    statuses.forEach((row) => {
      const list = map.get(row.item_id) ?? [];
      list.push(row);
      map.set(row.item_id, list);
    });
    return map;
  }, [statuses]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter && item.type !== typeFilter) return false;
      if (!term) return true;
      return [item.title, item.body, item.file_name ?? ""].some((value) => value.toLowerCase().includes(term));
    });
  }, [items, search, typeFilter]);

  const taskCount = items.filter((item) => item.type === "TASK").length;
  const pdfCount = items.filter((item) => item.type === "PDF").length;
  const noteMessageCount = items.length - taskCount - pdfCount;

  const recipientLabel = (item: TeacherInboxItem) =>
    item.recipient_id ? teacherMap.get(item.recipient_id)?.name ?? "Teacher" : "All teachers";

  const recipientCount = (item: TeacherInboxItem) =>
    item.recipient_id ? 1 : Math.max(activeTeachers.length, 1);

  const openCreate = () => {
    setForm(blankForm());
    setFile(null);
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (item: TeacherInboxItem) => {
    setForm({
      id: item.id,
      type: item.type,
      title: item.title,
      body: item.body,
      due_at: item.due_at ? toInputDateTime(new Date(item.due_at)) : "",
      recipientMode: item.recipient_id ? "selected" : "all",
      recipientIds: item.recipient_id ? [item.recipient_id] : [],
    });
    setFile(null);
    setFormError("");
    setModalOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return setFormError("A title is required.");
    if (form.type !== "PDF" && !form.body.trim()) {
      return setFormError("Write the message, note or task details.");
    }
    if (form.type === "PDF" && !file && !form.id) {
      return setFormError("Choose a PDF file to send.");
    }
    if (form.type === "PDF" && !file && form.id) {
      const existing = items.find((item) => item.id === form.id);
      if (!existing?.file_path) return setFormError("Choose a PDF file to send.");
    }
    if (file) {
      const fileError = validateFile(file, PDF_RULES);
      if (fileError) return setFormError(fileError);
    }
    if (!form.id && form.recipientMode === "selected" && form.recipientIds.length === 0) {
      return setFormError("Choose at least one teacher.");
    }

    setSaving(true);
    setFormError("");
    let uploadedPath: string | null = null;
    try {
      const supabase = getSupabaseClient();
      let filePath: string | null | undefined;
      let fileName: string | null | undefined;
      let fileSize: number | null | undefined;

      if (file) {
        uploadedPath = `resources/teacher-inbox/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;
        await uploadFile(supabase, uploadedPath, file);
        filePath = uploadedPath;
        fileName = file.name;
        fileSize = file.size;
      }

      const payload: Record<string, unknown> = {
        type: form.type,
        title: form.title.trim(),
        body: form.body.trim(),
        due_at: form.type === "TASK" && form.due_at ? new Date(form.due_at).toISOString() : null,
      };
      if (filePath !== undefined) {
        payload.file_path = filePath;
        payload.file_name = fileName;
        payload.file_size = fileSize;
      }

      if (form.id) {
        const { error: updateError } = await supabase.from("teacher_inbox_items").update(payload).eq("id", form.id);
        if (updateError) throw updateError;
        const previous = items.find((item) => item.id === form.id);
        if (uploadedPath && previous?.file_path && previous.file_path !== uploadedPath) {
          await removeFile(supabase, previous.file_path);
        }
        toast.push("Inbox item updated.");
      } else if (form.recipientMode === "all") {
        const { error: insertError } = await supabase
          .from("teacher_inbox_items")
          .insert({ ...payload, created_by: userId, recipient_id: null });
        if (insertError) throw insertError;
        toast.push("Sent to all active teachers.");
      } else {
        const rows = form.recipientIds.map((recipientId) => ({
          ...payload,
          created_by: userId,
          recipient_id: recipientId,
        }));
        const { error: insertError } = await supabase.from("teacher_inbox_items").insert(rows);
        if (insertError) throw insertError;
        toast.push(`Sent to ${rows.length} teacher${rows.length === 1 ? "" : "s"}.`);
      }

      setModalOpen(false);
      await load();
    } catch (submitError) {
      if (uploadedPath) await removeFile(getSupabaseClient(), uploadedPath);
      setFormError(submitError instanceof Error ? submitError.message : "The item could not be sent.");
    } finally {
      setSaving(false);
    }
  };

  const openFile = async (item: TeacherInboxItem) => {
    if (!item.file_path) return;
    setBusyId(item.id);
    try {
      const url = await getSignedUrl(getSupabaseClient(), item.file_path);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (openError) {
      toast.push(openError instanceof Error ? openError.message : "The file could not be opened.", "error");
    } finally {
      setBusyId("");
    }
  };

  const download = async (item: TeacherInboxItem) => {
    if (!item.file_path) return;
    setBusyId(item.id);
    try {
      await downloadFile(getSupabaseClient(), item.file_path, item.file_name ?? undefined);
    } catch (downloadError) {
      toast.push(downloadError instanceof Error ? downloadError.message : "The file could not be downloaded.", "error");
    } finally {
      setBusyId("");
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error: deleteError } = await supabase.from("teacher_inbox_items").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      if (deleteTarget.file_path) await removeFile(supabase, deleteTarget.file_path);
      toast.push("Inbox item deleted.");
      setDeleteTarget(null);
      await load();
    } catch {
      toast.push("The inbox item could not be deleted.", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleRecipient = (teacherId: string) => {
    setForm((current) => ({
      ...current,
      recipientIds: current.recipientIds.includes(teacherId)
        ? current.recipientIds.filter((id) => id !== teacherId)
        : [...current.recipientIds, teacherId],
    }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communication"
        title="Teacher inbox"
        description="Send notes, PDFs, messages and tasks to all active teachers or to selected teachers."
        actions={
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> New item
          </button>
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sent items" value={items.length} icon="mail" tone="accent" />
        <StatCard label="Tasks" value={taskCount} icon="clipboard" />
        <StatCard label="PDFs" value={pdfCount} icon="file" />
        <StatCard label="Notes & messages" value={noteMessageCount} icon="message" tone="success" />
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <SearchInput value={search} onChange={setSearch} placeholder="Search title, message or file…" />
        <select className="select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by type">
          <option value="">All types</option>
          {TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="mail"
          title={items.length === 0 ? "No items sent yet" : "No items match your filters"}
          text="Send a note, a PDF, a message or a task to your teachers. They will see it in their From admin inbox."
          action={
            items.length === 0 ? (
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={15} /> New item
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const meta = typeMeta(item.type);
            const itemStatuses = statusByItem.get(item.id) ?? [];
            const readCount = itemStatuses.filter((row) => row.read_at).length;
            const completedCount = itemStatuses.filter((row) => row.completed_at).length;
            const totalRecipients = recipientCount(item);
            return (
              <article key={item.id} className="app-card app-card-hover p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">{meta.label}</Badge>
                      <Badge>{recipientLabel(item)}</Badge>
                      {item.type === "TASK" && item.due_at && (
                        <Badge tone={new Date(item.due_at).getTime() < now ? "danger" : "warning"}>
                          Due {formatDateTime(item.due_at)}
                        </Badge>
                      )}
                    </div>
                    <h3 className="mt-2.5 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)]">{item.title}</h3>
                    {item.body && (
                      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-[var(--app-muted)]">{item.body}</p>
                    )}
                    {item.file_name && (
                      <p className="mt-2 text-xs text-[var(--app-muted)]">
                        <Icon name="file" size={12} className="mr-1 inline" />
                        {item.file_name} {item.file_size ? `· ${formatBytes(item.file_size)}` : ""}
                      </p>
                    )}
                    <p className="mt-2 text-[11px] text-[var(--app-faint)]">
                      Sent {formatDateTime(item.created_at)} · Read by {readCount} of {totalRecipients}
                      {item.type === "TASK" ? ` · Completed by ${completedCount}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    {item.file_path && (
                      <>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openFile(item)} disabled={busyId === item.id}>
                          <Icon name="eye" size={13} /> Open
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void download(item)} disabled={busyId === item.id}>
                          <Icon name="download" size={13} /> Download
                        </button>
                      </>
                    )}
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
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={saving ? () => {} : () => setModalOpen(false)}
        title={form.id ? "Edit inbox item" : "Send to teachers"}
        description="Teachers receive a notification in Vidwan when you send an item."
        wide
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" form="teacher-inbox-form" className="btn btn-primary" disabled={saving}>
              {saving ? "Sending…" : form.id ? "Save changes" : "Send"}
            </button>
          </>
        }
      >
        <form id="teacher-inbox-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="inbox-type">Type *</label>
            <select
              id="inbox-type"
              className="select"
              value={form.type}
              onChange={(event) => {
                setForm({ ...form, type: event.target.value as InboxType });
                setFile(null);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              {TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="inbox-title">Title *</label>
            <input
              id="inbox-title"
              className="input"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="e.g. Submit your lesson plans"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="inbox-body">
              {form.type === "PDF" ? "Description (optional)" : form.type === "TASK" ? "Task details *" : form.type === "NOTE" ? "Note *" : "Message *"}
            </label>
            <textarea
              id="inbox-body"
              className="textarea"
              rows={5}
              value={form.body}
              onChange={(event) => setForm({ ...form, body: event.target.value })}
              placeholder={
                form.type === "TASK"
                  ? "Explain what the teacher needs to do."
                  : form.type === "PDF"
                    ? "A short note about this PDF."
                    : "Write the note or message teachers should read."
              }
              required={form.type !== "PDF"}
            />
          </div>

          {form.type === "TASK" && (
            <div>
              <label className="label" htmlFor="inbox-due">Due date (optional)</label>
              <input
                id="inbox-due"
                type="datetime-local"
                className="input"
                value={form.due_at}
                onChange={(event) => setForm({ ...form, due_at: event.target.value })}
              />
            </div>
          )}

          {form.type === "PDF" && (
            <div className="sm:col-span-2">
              <label className="label" htmlFor="inbox-file">
                {form.id ? "Replace PDF (optional)" : "PDF file *"}
              </label>
              <input
                ref={fileRef}
                id="inbox-file"
                type="file"
                accept=".pdf,application/pdf"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                className="input file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:text-white"
              />
              <p className="mt-1.5 text-xs text-[var(--app-faint)]">
                Maximum 25 MB. {form.id && "Leave empty to keep the current file."}
                {file ? ` Selected: ${file.name} (${formatBytes(file.size)})` : ""}
              </p>
            </div>
          )}

          {!form.id && (
            <div className="sm:col-span-2">
              <p className="label">Recipients</p>
              <div className="flex flex-wrap gap-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-line)] bg-white/[0.02] px-3 py-2 text-xs text-[var(--app-text)]">
                  <input
                    type="radio"
                    checked={form.recipientMode === "all"}
                    onChange={() => setForm({ ...form, recipientMode: "all" })}
                    className="h-3.5 w-3.5 accent-[#7aa7ff]"
                  />
                  All active teachers ({activeTeachers.length})
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-line)] bg-white/[0.02] px-3 py-2 text-xs text-[var(--app-text)]">
                  <input
                    type="radio"
                    checked={form.recipientMode === "selected"}
                    onChange={() => setForm({ ...form, recipientMode: "selected" })}
                    className="h-3.5 w-3.5 accent-[#7aa7ff]"
                  />
                  Selected teachers
                </label>
              </div>
              {form.recipientMode === "selected" && (
                <div className="mt-3 flex max-h-44 flex-wrap gap-2 overflow-y-auto rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-3">
                  {teachers.length === 0 && <span className="text-xs text-[var(--app-faint)]">No teachers yet.</span>}
                  {teachers.map((teacher) => (
                    <label
                      key={teacher.user_id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-line)] bg-white/[0.02] px-3 py-2 text-xs text-[var(--app-text)]"
                    >
                      <input
                        type="checkbox"
                        checked={form.recipientIds.includes(teacher.user_id)}
                        onChange={() => toggleRecipient(teacher.user_id)}
                        className="h-3.5 w-3.5 accent-[#7aa7ff]"
                      />
                      {teacher.name}
                      {teacher.status !== "ACTIVE" && <span className="text-[var(--app-faint)]">(inactive)</span>}
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          {formError && <div className="sm:col-span-2"><InlineAlert tone="error">{formError}</InlineAlert></div>}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this inbox item?"
        text={deleteTarget ? `"${deleteTarget.title}" and its file will be removed for teachers. This cannot be undone.` : ""}
        confirmLabel="Delete item"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
