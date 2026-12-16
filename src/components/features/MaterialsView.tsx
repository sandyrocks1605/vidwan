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
import { formatBytes, formatDateTime, isSafeUrl, toInputDateTime } from "@/lib/format";
import { downloadFile, getSignedUrl, removeFile, sanitizeFileName, uploadFile, validateFile } from "@/lib/storage";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Resource } from "@/lib/types";

type ResourceType = Resource["type"];

type ResourceForm = {
  id?: string;
  class_id: string;
  title: string;
  description: string;
  type: ResourceType;
  subject: string;
  chapter: string;
  external_url: string;
  publish_at: string;
};

const TYPE_OPTIONS: Array<{ value: ResourceType; label: string; icon: string }> = [
  { value: "PDF", label: "PDF document", icon: "file" },
  { value: "SLIDES", label: "Presentation", icon: "layers" },
  { value: "DOCUMENT", label: "Document", icon: "file" },
  { value: "IMAGE", label: "Image", icon: "eye" },
  { value: "LINK", label: "External link", icon: "link" },
  { value: "NOTE", label: "Learning note", icon: "book" },
];

const TYPE_RULES: Record<ResourceType, string[]> = {
  PDF: [".pdf", "application/pdf"],
  SLIDES: [".ppt", ".pptx", ".pdf"],
  DOCUMENT: [".doc", ".docx", ".txt", ".pdf"],
  IMAGE: ["image/*"],
  LINK: [],
  NOTE: [],
};

function blankForm(classId = ""): ResourceForm {
  return {
    class_id: classId,
    title: "",
    description: "",
    type: "PDF",
    subject: "",
    chapter: "",
    external_url: "",
    publish_at: toInputDateTime(new Date()),
  };
}

function typeMeta(type: ResourceType) {
  return TYPE_OPTIONS.find((option) => option.value === type) ?? TYPE_OPTIONS[0];
}

export default function MaterialsView() {
  const { userId } = useAppSession();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [resources, setResources] = useState<Resource[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ResourceForm>(blankForm());
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Resource | null>(null);
  const [busyId, setBusyId] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [resourceResult, classList] = await Promise.all([
        supabase.from("resources").select("*").order("created_at", { ascending: false }),
        fetchClasses(supabase),
      ]);
      if (resourceResult.error) throw resourceResult.error;
      setResources((resourceResult.data ?? []) as Resource[]);
      setClasses(classList);
      setNow(Date.now());
    } catch {
      setError("Study materials could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classNames = useMemo(() => new Map(classes.map((item) => [item.id, item.name])), [classes]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return resources.filter((item) => {
      if (classFilter && item.class_id !== classFilter) return false;
      if (typeFilter && item.type !== typeFilter) return false;
      if (!term) return true;
      return [item.title, item.description, item.subject ?? "", item.chapter ?? "", item.file_name ?? ""]
        .some((value) => value.toLowerCase().includes(term));
    });
  }, [resources, search, classFilter, typeFilter]);

  const liveCount = resources.filter((item) => new Date(item.publish_at).getTime() <= now).length;

  const openCreate = () => {
    setForm(blankForm(classFilter || classes[0]?.id || ""));
    setFile(null);
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (item: Resource) => {
    setForm({
      id: item.id,
      class_id: item.class_id,
      title: item.title,
      description: item.description,
      type: item.type,
      subject: item.subject ?? "",
      chapter: item.chapter ?? "",
      external_url: item.external_url ?? "",
      publish_at: toInputDateTime(new Date(item.publish_at)),
    });
    setFile(null);
    setFormError("");
    setModalOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return setFormError("A title is required.");
    if (!form.class_id) return setFormError("Choose the class that should see this material.");
    if (form.type === "LINK" && !isSafeUrl(form.external_url.trim())) {
      return setFormError("Enter a valid link starting with https://");
    }
    if (form.type === "NOTE" && !form.description.trim()) {
      return setFormError("Write the learning note content in the description.");
    }
    const needsFile = form.type !== "LINK" && form.type !== "NOTE";
    const previous = form.id ? resources.find((item) => item.id === form.id) : undefined;
    if (needsFile && !file && !previous?.file_path) {
      return setFormError("Choose a file to upload.");
    }
    if (file) {
      const fileError = validateFile(file, TYPE_RULES[form.type]);
      if (fileError) return setFormError(fileError);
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
        uploadedPath = `resources/${form.class_id}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;
        await uploadFile(supabase, uploadedPath, file);
        filePath = uploadedPath;
        fileName = file.name;
        fileSize = file.size;
      }

      const payload: Record<string, unknown> = {
        class_id: form.class_id,
        title: form.title.trim(),
        description: form.description.trim(),
        type: form.type,
        subject: form.subject.trim() || null,
        chapter: form.chapter.trim() || null,
        external_url: form.type === "LINK" ? form.external_url.trim() : null,
        publish_at: form.publish_at ? new Date(form.publish_at).toISOString() : new Date().toISOString(),
      };
      if (filePath !== undefined) {
        payload.file_path = filePath;
        payload.file_name = fileName;
        payload.file_size = fileSize;
      } else if (!needsFile && previous?.file_path) {
        // Switching a file material to a link or note clears its old file.
        payload.file_path = null;
        payload.file_name = null;
        payload.file_size = null;
      }

      if (form.id) {
        const { error: updateError } = await supabase.from("resources").update(payload).eq("id", form.id);
        if (updateError) throw updateError;
        if ((uploadedPath || !needsFile) && previous?.file_path && previous.file_path !== uploadedPath) {
          await removeFile(supabase, previous.file_path);
        }
        toast.push("Study material updated.");
      } else {
        const { error: insertError } = await supabase
          .from("resources")
          .insert({ ...payload, created_by: userId });
        if (insertError) throw insertError;
        toast.push(
          payload.publish_at && new Date(String(payload.publish_at)).getTime() > Date.now()
            ? "Material scheduled for publication."
            : "Study material shared with the class."
        );
      }
      setModalOpen(false);
      await load();
    } catch (submitError) {
      if (uploadedPath) await removeFile(getSupabaseClient(), uploadedPath);
      setFormError(submitError instanceof Error ? submitError.message : "The material could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const openResource = async (item: Resource) => {
    setBusyId(item.id);
    try {
      const supabase = getSupabaseClient();
      if (item.type === "LINK" && item.external_url && isSafeUrl(item.external_url)) {
        window.open(item.external_url, "_blank", "noopener,noreferrer");
      } else if (item.file_path) {
        const url = await getSignedUrl(supabase, item.file_path);
        window.open(url, "_blank", "noopener,noreferrer");
      }
    } catch (openError) {
      toast.push(openError instanceof Error ? openError.message : "The file could not be opened.", "error");
    } finally {
      setBusyId("");
    }
  };

  const download = async (item: Resource) => {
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
      const { error: deleteError } = await supabase.from("resources").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      if (deleteTarget.file_path) await removeFile(supabase, deleteTarget.file_path);
      toast.push("Material deleted.");
      setDeleteTarget(null);
      await load();
    } catch {
      toast.push("The material could not be deleted.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Learning resources"
        title="Study materials"
        description="Upload PDFs, presentations, documents and images, share links, organise by chapter and schedule publication."
        actions={
          <button type="button" className="btn btn-primary" onClick={openCreate} disabled={classes.length === 0}>
            <Icon name="upload" size={16} /> Upload material
          </button>
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {classes.length === 0 && !loading && (
        <InlineAlert tone="warning">Create a class first, then come back to share study materials.</InlineAlert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total materials" value={resources.length} icon="book" tone="accent" />
        <StatCard label="Live now" value={liveCount} icon="checkCircle" tone="success" />
        <StatCard label="Scheduled" value={resources.length - liveCount} icon="clock" />
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_200px_180px]">
        <SearchInput value={search} onChange={setSearch} placeholder="Search title, chapter or subject…" />
        <select className="select" value={classFilter} onChange={(event) => setClassFilter(event.target.value)} aria-label="Filter by class">
          <option value="">All classes</option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
          ))}
        </select>
        <select className="select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by type">
          <option value="">All types</option>
          {TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="book"
          title={search || classFilter || typeFilter ? "No materials match your filters" : "No study materials yet"}
          text="Upload a PDF, share a presentation or add a chapter-wise note for your class."
          action={
            classes.length > 0 ? (
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Icon name="upload" size={15} /> Upload material
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => {
            const meta = typeMeta(item.type);
            const scheduled = new Date(item.publish_at).getTime() > now;
            return (
              <article key={item.id} className="app-card app-card-hover flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-[#9dc0ff]">
                    <Icon name={meta.icon} size={18} />
                  </span>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <Badge tone="info">{meta.label}</Badge>
                    {scheduled ? <Badge tone="warning">Scheduled</Badge> : <Badge tone="success">Live</Badge>}
                  </div>
                </div>
                <h3 className="mt-3 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)]">{item.title}</h3>
                <p className="mt-1 text-xs text-[var(--app-faint)]">{classNames.get(item.class_id) ?? "Class"}</p>
                {item.description && (
                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-[var(--app-muted)]">{item.description}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {item.subject && <Badge>{item.subject}</Badge>}
                  {item.chapter && <Badge>Chapter: {item.chapter}</Badge>}
                </div>
                {item.file_name && (
                  <p className="mt-3 truncate text-xs text-[var(--app-muted)]">
                    <Icon name="file" size={12} className="mr-1 inline" />
                    {item.file_name} {item.file_size ? `· ${formatBytes(item.file_size)}` : ""}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-[var(--app-faint)]">
                  {scheduled ? `Publishes ${formatDateTime(item.publish_at)}` : `Shared ${formatDateTime(item.publish_at)}`}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[var(--app-line)] pt-4">
                  {(item.file_path || item.external_url) && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openResource(item)} disabled={busyId === item.id}>
                      <Icon name={item.type === "LINK" ? "external" : "eye"} size={13} /> Open
                    </button>
                  )}
                  {item.file_path && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void download(item)} disabled={busyId === item.id}>
                      <Icon name="download" size={13} /> Download
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(item)}>
                    <Icon name="edit" size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm ml-auto !text-red-300/70 hover:!text-red-200"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`Delete ${item.title}`}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={saving ? () => {} : () => setModalOpen(false)}
        title={form.id ? "Edit study material" : "Upload study material"}
        description="Students in the selected class receive a notification when the material goes live."
        wide
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" form="material-form" className="btn btn-primary" disabled={saving}>
              {saving ? "Uploading…" : form.id ? "Save changes" : "Share material"}
            </button>
          </>
        }
      >
        <form id="material-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="mat-title">Title *</label>
            <input
              id="mat-title"
              className="input"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="e.g. Research brief: Climate finance"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="mat-class">Class *</label>
            <select
              id="mat-class"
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
            <label className="label" htmlFor="mat-type">Material type *</label>
            <select
              id="mat-type"
              className="select"
              value={form.type}
              onChange={(event) => {
                setForm({ ...form, type: event.target.value as ResourceType });
                setFile(null);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              {TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="mat-subject">Subject</label>
            <input
              id="mat-subject"
              className="input"
              value={form.subject}
              onChange={(event) => setForm({ ...form, subject: event.target.value })}
              placeholder="e.g. International Relations"
            />
          </div>
          <div>
            <label className="label" htmlFor="mat-chapter">Chapter / unit</label>
            <input
              id="mat-chapter"
              className="input"
              value={form.chapter}
              onChange={(event) => setForm({ ...form, chapter: event.target.value })}
              placeholder="e.g. Chapter 2"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="mat-description">
              Description {form.type === "NOTE" ? "(note content) *" : ""}
            </label>
            <textarea
              id="mat-description"
              className="textarea"
              rows={form.type === "NOTE" ? 6 : 3}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder={form.type === "NOTE" ? "Write the learning note students should read…" : "A short summary of this material."}
              required={form.type === "NOTE"}
            />
          </div>

          {form.type === "LINK" ? (
            <div className="sm:col-span-2">
              <label className="label" htmlFor="mat-url">External link *</label>
              <input
                id="mat-url"
                type="url"
                className="input"
                value={form.external_url}
                onChange={(event) => setForm({ ...form, external_url: event.target.value })}
                placeholder="https://…"
                required
              />
            </div>
          ) : form.type !== "NOTE" ? (
            <div className="sm:col-span-2">
              <label className="label" htmlFor="mat-file">
                {form.id ? "Replace file (optional)" : "File *"}
              </label>
              <input
                ref={fileRef}
                id="mat-file"
                type="file"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                accept={
                  form.type === "PDF"
                    ? ".pdf,application/pdf"
                    : form.type === "SLIDES"
                      ? ".ppt,.pptx,.pdf"
                      : form.type === "DOCUMENT"
                        ? ".doc,.docx,.txt,.pdf"
                        : "image/*"
                }
                className="input file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:text-white"
              />
              <p className="mt-1.5 text-xs text-[var(--app-faint)]">
                Maximum 25 MB. {form.id && "Leave empty to keep the current file."}
                {file ? ` Selected: ${file.name} (${formatBytes(file.size)})` : ""}
              </p>
            </div>
          ) : null}

          <div className="sm:col-span-2">
            <label className="label" htmlFor="mat-publish">Publish time</label>
            <input
              id="mat-publish"
              type="datetime-local"
              className="input"
              value={form.publish_at}
              onChange={(event) => setForm({ ...form, publish_at: event.target.value })}
            />
            <p className="mt-1.5 text-xs text-[var(--app-faint)]">
              Choose a future time to schedule when students can see this material.
            </p>
          </div>
          {formError && <div className="sm:col-span-2"><InlineAlert tone="error">{formError}</InlineAlert></div>}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this material?"
        text={deleteTarget ? `"${deleteTarget.title}" and its file will be removed. Students will no longer see it.` : ""}
        confirmLabel="Delete material"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
