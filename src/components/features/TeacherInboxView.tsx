"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { getSupabaseClient } from "@/lib/supabase/client";
import { useAppSession } from "@/components/app/AppShell";
import { useToast } from "@/components/ui/Toast";
import {
  Badge,
  EmptyState,
  InlineAlert,
  LoadingCard,
  PageHeader,
  SearchInput,
  StatCard,
} from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatBytes, formatDateTime } from "@/lib/format";
import { downloadFile, getSignedUrl } from "@/lib/storage";
import type { TeacherInboxItem, TeacherInboxReply, TeacherInboxStatus } from "@/lib/types";

type InboxType = TeacherInboxItem["type"];

const TYPE_OPTIONS: Array<{ value: InboxType; label: string; icon: string }> = [
  { value: "MESSAGE", label: "Message", icon: "message" },
  { value: "NOTE", label: "Note", icon: "book" },
  { value: "PDF", label: "PDF document", icon: "file" },
  { value: "TASK", label: "Task", icon: "clipboard" },
];

function typeMeta(type: InboxType) {
  return TYPE_OPTIONS.find((option) => option.value === type) ?? TYPE_OPTIONS[0];
}

export default function TeacherInboxView() {
  const { userId } = useAppSession();
  const toast = useToast();

  const [items, setItems] = useState<TeacherInboxItem[]>([]);
  const [statuses, setStatuses] = useState<Map<string, TeacherInboxStatus>>(new Map());
  const [replies, setReplies] = useState<TeacherInboxReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [now, setNow] = useState(0);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState("");

  const load = useCallback(async () => {
    if (!userId) return;
    setError("");
    try {
      const supabase = getSupabaseClient();
      const nowIso = new Date().toISOString();
      const [itemRes, statusRes, replyRes] = await Promise.all([
        supabase
          .from("teacher_inbox_items")
          .select("*")
          .or(`recipient_id.is.null,recipient_id.eq.${userId}`)
          .lte("publish_at", nowIso)
          .order("created_at", { ascending: false }),
        supabase.from("teacher_inbox_status").select("*").eq("teacher_id", userId),
        supabase.from("teacher_inbox_replies").select("*").order("created_at", { ascending: true }),
      ]);
      if (itemRes.error) throw itemRes.error;
      if (statusRes.error) throw statusRes.error;
      if (replyRes.error) throw replyRes.error;
      setItems((itemRes.data ?? []) as TeacherInboxItem[]);
      const map = new Map<string, TeacherInboxStatus>();
      ((statusRes.data ?? []) as TeacherInboxStatus[]).forEach((row) => map.set(row.item_id, row));
      setStatuses(map);
      setReplies((replyRes.data ?? []) as TeacherInboxReply[]);
      setNow(Date.now());
    } catch {
      setError("Your admin inbox could not be loaded. Run supabase/admin_teacher_inbox.sql and supabase/2026_teacher_inbox_upgrade.sql in Supabase first.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const repliesByItem = useMemo(() => {
    const map = new Map<string, TeacherInboxReply[]>();
    replies.forEach((row) => {
      const list = map.get(row.item_id) ?? [];
      list.push(row);
      map.set(row.item_id, list);
    });
    return map;
  }, [replies]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter && item.type !== typeFilter) return false;
      if (unreadOnly && statuses.get(item.id)?.read_at) return false;
      if (!term) return true;
      return [item.title, item.body, item.file_name ?? ""].some((value) => value.toLowerCase().includes(term));
    });
  }, [items, search, typeFilter, unreadOnly, statuses]);

  const unreadCount = items.filter((item) => !statuses.get(item.id)?.read_at).length;
  const openTasks = items.filter((item) => item.type === "TASK" && !statuses.get(item.id)?.completed_at).length;
  const overdueTasks = items.filter(
    (item) =>
      item.type === "TASK" &&
      !statuses.get(item.id)?.completed_at &&
      item.due_at &&
      new Date(item.due_at).getTime() < now
  ).length;

  const saveStatus = async (item: TeacherInboxItem, patch: { read_at?: string | null; completed_at?: string | null }) => {
    if (!userId) return;
    const current = statuses.get(item.id);
    const next: TeacherInboxStatus = {
      item_id: item.id,
      teacher_id: userId,
      read_at: patch.read_at !== undefined ? patch.read_at : current?.read_at ?? null,
      completed_at: patch.completed_at !== undefined ? patch.completed_at : current?.completed_at ?? null,
      reminder_sent_at: current?.reminder_sent_at ?? null,
    };
    const { error: upsertError } = await getSupabaseClient()
      .from("teacher_inbox_status")
      .upsert(next, { onConflict: "item_id,teacher_id" });
    if (upsertError) throw upsertError;
    setStatuses((prev) => {
      const map = new Map(prev);
      map.set(item.id, next);
      return map;
    });
  };

  const markRead = async (item: TeacherInboxItem) => {
    if (statuses.get(item.id)?.read_at) return;
    try {
      await saveStatus(item, { read_at: new Date().toISOString() });
    } catch {
      toast.push("Could not mark this item as read.", "error");
    }
  };

  const toggleComplete = async (item: TeacherInboxItem) => {
    setBusyId(item.id);
    try {
      const current = statuses.get(item.id);
      const nowIso = new Date().toISOString();
      const completedAt = current?.completed_at ? null : nowIso;
      await saveStatus(item, {
        completed_at: completedAt,
        read_at: current?.read_at ?? nowIso,
      });
      toast.push(completedAt ? "Task marked complete." : "Task reopened.");
    } catch {
      toast.push("Could not update this task.", "error");
    } finally {
      setBusyId("");
    }
  };

  const sendReply = async (item: TeacherInboxItem) => {
    if (!userId) return;
    const body = (replyDrafts[item.id] ?? "").trim();
    if (!body) return;
    setReplyBusyId(item.id);
    try {
      await markRead(item);
      const { error: insertError } = await getSupabaseClient().from("teacher_inbox_replies").insert({
        item_id: item.id,
        author_id: userId,
        author_role: "teacher",
        body,
      });
      if (insertError) throw insertError;
      setReplyDrafts((current) => ({ ...current, [item.id]: "" }));
      await load();
    } catch (replyError) {
      toast.push(replyError instanceof Error ? replyError.message : "The reply could not be sent.", "error");
    } finally {
      setReplyBusyId("");
    }
  };

  const openFile = async (item: TeacherInboxItem) => {
    if (!item.file_path) return;
    setBusyId(item.id);
    try {
      await markRead(item);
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
      await markRead(item);
      await downloadFile(getSupabaseClient(), item.file_path, item.file_name ?? undefined);
    } catch (downloadError) {
      toast.push(downloadError instanceof Error ? downloadError.message : "The file could not be downloaded.", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communication"
        title="From admin"
        description="Notes, PDFs, messages and tasks sent to you by the administrator. Reply to ask a question or confirm a task."
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total items" value={items.length} icon="mail" tone="accent" />
        <StatCard label="Unread" value={unreadCount} icon="bell" tone={unreadCount > 0 ? "warning" : "success"} />
        <StatCard label="Open tasks" value={openTasks} icon="clipboard" />
        <StatCard label="Overdue tasks" value={overdueTasks} icon="alert" tone={overdueTasks > 0 ? "danger" : "default"} />
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto]">
        <SearchInput value={search} onChange={setSearch} placeholder="Search title, message or file…" />
        <select className="select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by type">
          <option value="">All types</option>
          {TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <button
          type="button"
          className={`btn ${unreadOnly ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setUnreadOnly((value) => !value)}
          aria-pressed={unreadOnly}
        >
          Unread only
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="mail"
          title={items.length === 0 ? "Your inbox is empty" : "No items match your filters"}
          text="When the administrator sends you a note, PDF, message or task, it will appear here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const meta = typeMeta(item.type);
            const status = statuses.get(item.id);
            const unread = !status?.read_at;
            const completed = Boolean(status?.completed_at);
            const overdue =
              item.type === "TASK" && !completed && item.due_at && new Date(item.due_at).getTime() < now;
            const itemReplies = repliesByItem.get(item.id) ?? [];
            return (
              <article key={item.id} className={`app-card app-card-hover p-5 ${unread ? "border-[#7aa7ff]/30" : ""}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">{meta.label}</Badge>
                      {unread && <Badge tone="warning">New</Badge>}
                      {item.type === "TASK" && completed && <Badge tone="success">Completed</Badge>}
                      {item.type === "TASK" && item.due_at && (
                        <Badge tone={overdue ? "danger" : "warning"}>
                          {overdue ? "Overdue" : "Due"} {formatDateTime(item.due_at)}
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
                      Received {formatDateTime(item.publish_at)}
                      {completed && status?.completed_at ? ` · Completed ${formatDateTime(status.completed_at)}` : ""}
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
                    {item.type === "TASK" && (
                      <button
                        type="button"
                        className={`btn btn-sm ${completed ? "btn-ghost" : "btn-primary"}`}
                        onClick={() => void toggleComplete(item)}
                        disabled={busyId === item.id}
                      >
                        <Icon name={completed ? "refresh" : "checkCircle"} size={13} />
                        {completed ? "Reopen" : "Mark complete"}
                      </button>
                    )}
                    {unread && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void markRead(item)}>
                        <Icon name="checkSquare" size={13} /> Mark read
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-[var(--app-line)] pt-4">
                  {itemReplies.length > 0 && (
                    <div className="mb-3 space-y-2">
                      {itemReplies.map((reply) => (
                        <div
                          key={reply.id}
                          className={`rounded-xl border px-3.5 py-2.5 ${
                            reply.author_role === "admin"
                              ? "border-[#7aa7ff]/25 bg-[#7aa7ff]/[0.08]"
                              : "border-[var(--app-line)] bg-white/[0.02]"
                          }`}
                        >
                          <p className="text-[11px] text-[var(--app-faint)]">
                            {reply.author_role === "admin" ? "Administrator" : "You"} · {formatDateTime(reply.created_at)}
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[var(--app-text)]">{reply.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className="input flex-1"
                      value={replyDrafts[item.id] ?? ""}
                      onChange={(event) => setReplyDrafts((current) => ({ ...current, [item.id]: event.target.value }))}
                      placeholder="Write a reply to the administrator…"
                      aria-label={`Reply to ${item.title}`}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={replyBusyId === item.id || !(replyDrafts[item.id] ?? "").trim()}
                      onClick={() => void sendReply(item)}
                    >
                      <Icon name="send" size={13} /> Reply
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
