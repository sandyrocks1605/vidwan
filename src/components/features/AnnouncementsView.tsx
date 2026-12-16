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
  SearchInput,
  StatCard,
} from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatDateTime, isSafeUrl, toInputDateTime } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Announcement } from "@/lib/types";

type FormState = {
  id?: string;
  title: string;
  message: string;
  link: string;
  is_published: boolean;
  class_id: string;
  publish_at: string;
};

function freshForm(): FormState {
  return {
    title: "",
    message: "",
    link: "",
    is_published: true,
    class_id: "",
    publish_at: toInputDateTime(new Date()),
  };
}

export default function AnnouncementsView() {
  const { userId, role, permissions } = useAppSession();
  const toast = useToast();
  const canPublish = role === "admin" || permissions.can_publish_announcements !== false;
  const [items, setItems] = useState<Announcement[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "published" | "draft">("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(freshForm());
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [toggleId, setToggleId] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [announcementResult, classList] = await Promise.all([
        supabase.from("announcements").select("*").order("created_at", { ascending: false }),
        fetchClasses(supabase),
      ]);
      if (announcementResult.error) throw announcementResult.error;
      setItems((announcementResult.data ?? []) as Announcement[]);
      setClasses(classList);
      setNow(Date.now());
    } catch {
      setError("Announcements could not be loaded. Make sure the database upgrade has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classNames = useMemo(() => new Map(classes.map((item) => [item.id, item.name])), [classes]);

  const isPublishedNow = (item: Announcement) =>
    item.is_published && new Date(item.publish_at).getTime() <= now;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "published" && !item.is_published) return false;
      if (filter === "draft" && item.is_published) return false;
      if (!term) return true;
      return [item.title, item.message].some((value) => value.toLowerCase().includes(term));
    });
  }, [items, filter, search]);

  const publishedCount = items.filter((item) => item.is_published).length;

  const openCreate = () => {
    setForm(freshForm());
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (item: Announcement) => {
    setForm({
      id: item.id,
      title: item.title,
      message: item.message,
      link: item.link ?? "",
      is_published: item.is_published,
      class_id: item.class_id ?? "",
      publish_at: toInputDateTime(new Date(item.publish_at)),
    });
    setFormError("");
    setModalOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim() || !form.message.trim()) {
      setFormError("A title and message are required.");
      return;
    }
    if (form.link.trim() && !isSafeUrl(form.link.trim())) {
      setFormError("The link must start with http:// or https://.");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const publishAt = form.publish_at ? new Date(form.publish_at).toISOString() : new Date().toISOString();
      const payload = {
        title: form.title.trim(),
        message: form.message.trim(),
        link: form.link.trim() || null,
        is_published: form.is_published,
        class_id: form.class_id || null,
        publish_at: publishAt,
      };
      const supabase = getSupabaseClient();
      if (form.id) {
        const { error: updateError } = await supabase.from("announcements").update(payload).eq("id", form.id);
        if (updateError) throw updateError;
        toast.push("Announcement updated.");
      } else {
        const { error: insertError } = await supabase
          .from("announcements")
          .insert({ ...payload, created_by: userId });
        if (insertError) throw insertError;
        toast.push(form.is_published ? "Announcement saved." : "Draft saved.");
      }
      setModalOpen(false);
      await load();
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : "The announcement could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (item: Announcement) => {
    setToggleId(item.id);
    try {
      const { error: updateError } = await getSupabaseClient()
        .from("announcements")
        .update({ is_published: !item.is_published })
        .eq("id", item.id);
      if (updateError) throw updateError;
      toast.push(item.is_published ? "Announcement moved to drafts." : "Announcement published.");
      await load();
    } catch {
      toast.push("The announcement could not be updated.", "error");
    } finally {
      setToggleId("");
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const { error: deleteError } = await getSupabaseClient()
        .from("announcements")
        .delete()
        .eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      toast.push("Announcement deleted.");
      setDeleteTarget(null);
      await load();
    } catch {
      toast.push("The announcement could not be deleted.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communication"
        title="Announcements"
        description="Share updates with an entire class or with every active student on Vidwan."
        actions={
          canPublish ? (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={16} /> New announcement
            </button>
          ) : undefined
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {!canPublish && (
        <InlineAlert tone="warning">
          Publishing announcements is disabled for your teacher account by the administrator. You can still read announcements.
        </InlineAlert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total announcements" value={items.length} icon="bell" tone="accent" />
        <StatCard label="Published" value={publishedCount} icon="checkCircle" tone="success" />
        <StatCard label="Drafts" value={items.length - publishedCount} icon="file" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1">
          {(["all", "published", "draft"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                filter === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Search announcements…" className="sm:w-72" />
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="bell"
          title={search ? "No announcements match your search" : "No announcements yet"}
          text="Publish a class update, a deadline reminder or an important notice for students."
          action={
            !search && canPublish ? (
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={15} /> New announcement
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const scheduled = item.is_published && new Date(item.publish_at).getTime() > now;
            return (
              <article key={item.id} className="app-card app-card-hover p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.is_published ? (
                        <Badge>Draft</Badge>
                      ) : scheduled ? (
                        <Badge tone="warning">Scheduled {formatDateTime(item.publish_at)}</Badge>
                      ) : (
                        <Badge tone="success">Published</Badge>
                      )}
                      <Badge tone="info">
                        {item.class_id ? classNames.get(item.class_id) ?? "Class" : "All students"}
                      </Badge>
                    </div>
                    <h3 className="mt-2.5 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)]">{item.title}</h3>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-[var(--app-muted)]">{item.message}</p>
                    {item.link && isSafeUrl(item.link) && (
                      <a href={item.link} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#9dc0ff] hover:text-white">
                        <Icon name="external" size={13} /> {item.link}
                      </a>
                    )}
                    <p className="mt-2 text-[11px] text-[var(--app-faint)]">
                      {isPublishedNow(item) ? `Published ${formatDateTime(item.publish_at)}` : `Created ${formatDateTime(item.created_at)}`}
                    </p>
                  </div>
                  {canPublish && (
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(item)}>
                        <Icon name="edit" size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void togglePublish(item)}
                        disabled={toggleId === item.id}
                      >
                        {item.is_published ? "Unpublish" : "Publish"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm !text-red-300/70 hover:!text-red-200"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete ${item.title}`}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={busy ? () => {} : () => setModalOpen(false)}
        title={form.id ? "Edit announcement" : "New announcement"}
        description="Students receive a notification when the announcement is published."
        wide
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="submit" form="announcement-form" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving…" : form.is_published ? "Save announcement" : "Save draft"}
            </button>
          </>
        }
      >
        <form id="announcement-form" onSubmit={submit} className="grid gap-4">
          <div>
            <label className="label" htmlFor="ann-title">Title *</label>
            <input
              id="ann-title"
              className="input"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="e.g. Debate practice moved to 5 PM"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="ann-message">Message *</label>
            <textarea
              id="ann-message"
              className="textarea"
              rows={5}
              value={form.message}
              onChange={(event) => setForm({ ...form, message: event.target.value })}
              placeholder="Write the announcement students should see."
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ann-class">Audience</label>
              <select
                id="ann-class"
                className="select"
                value={form.class_id}
                onChange={(event) => setForm({ ...form, class_id: event.target.value })}
              >
                <option value="">All active students</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ann-publish">Publish time</label>
              <input
                id="ann-publish"
                type="datetime-local"
                className="input"
                value={form.publish_at}
                onChange={(event) => setForm({ ...form, publish_at: event.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="ann-link">Link (optional)</label>
            <input
              id="ann-link"
              type="url"
              className="input"
              value={form.link}
              onChange={(event) => setForm({ ...form, link: event.target.value })}
              placeholder="https://…"
            />
          </div>
          <label className="flex items-center gap-2.5 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3 text-sm text-[var(--app-text)]">
            <input
              type="checkbox"
              checked={form.is_published}
              onChange={(event) => setForm({ ...form, is_published: event.target.checked })}
              className="h-4 w-4 accent-[#7aa7ff]"
            />
            Publish this announcement (untick to keep it as a draft)
          </label>
          {formError && <InlineAlert tone="error">{formError}</InlineAlert>}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this announcement?"
        text={deleteTarget ? `"${deleteTarget.title}" will be removed for everyone. This cannot be undone.` : ""}
        confirmLabel="Delete announcement"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
