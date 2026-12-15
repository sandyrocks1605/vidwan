"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

import AppShell, { useAppSession } from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { Badge, EmptyState, InlineAlert, LoadingCard, PageHeader } from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatDateTime, formatTimeAgo } from "@/lib/format";
import type { NotificationRow } from "@/lib/types";

function notificationIcon(type: string) {
  switch (type) {
    case "ASSIGNMENT":
      return "clipboard";
    case "GRADE":
      return "award";
    case "MATERIAL":
      return "book";
    case "MEETING":
      return "video";
    case "ANNOUNCEMENT":
      return "megaphone";
    case "MESSAGE":
      return "message";
    case "REMINDER":
      return "bell";
    default:
      return "bell";
  }
}

export default function StudentNotificationsPage() {
  const { userId } = useAppSession();
  const toast = useToast();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const { data, error: loadError } = await getSupabaseClient()
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (loadError) throw loadError;
      setItems((data ?? []) as NotificationRow[]);
    } catch {
      setError("Notifications could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const filtered = useMemo(
    () => (filter === "unread" ? items.filter((item) => !item.read_at) : items),
    [items, filter]
  );
  const unreadCount = items.filter((item) => !item.read_at).length;

  const markRead = async (item: NotificationRow) => {
    if (item.read_at) return;
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, read_at: new Date().toISOString() } : row)));
    const { error: updateError } = await getSupabaseClient()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", item.id);
    if (updateError) {
      toast.push("Could not mark the notification as read.", "error");
      await load();
    }
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    setBusy(true);
    const { error: updateError } = await getSupabaseClient()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", userId)
      .is("read_at", null);
    if (updateError) toast.push("Could not mark all notifications as read.", "error");
    else toast.push("All notifications marked as read.");
    await load();
    setBusy(false);
  };

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Updates"
          title="Notifications"
          description="New assignments, deadlines, study materials, announcements, meeting invitations and grades."
          actions={
            <button type="button" className="btn btn-secondary" onClick={() => void markAllRead()} disabled={busy || unreadCount === 0}>
              <Icon name="check" size={15} /> Mark all as read
            </button>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="flex items-center gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1 sm:w-fit">
          {(["all", "unread"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={`flex-1 rounded-lg px-4 py-1.5 text-xs font-medium transition sm:flex-none ${
                filter === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"
              }`}
            >
              {option === "all" ? `All (${items.length})` : `Unread (${unreadCount})`}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="bell"
            title={filter === "unread" ? "You are all caught up" : "No notifications yet"}
            text={filter === "unread" ? "There are no unread notifications right now." : "Updates about your classes, assignments and meetings will appear here."}
          />
        ) : (
          <div className="app-card divide-y divide-[var(--app-line)] overflow-hidden">
            {filtered.map((item) => (
              <article key={item.id} className={`flex items-start gap-3.5 p-4 transition sm:gap-4 sm:p-5 ${item.read_at ? "" : "bg-[#7aa7ff]/[0.04]"}`}>
                <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${item.read_at ? "bg-white/[0.04] text-[var(--app-muted)]" : "bg-[#7aa7ff]/10 text-[#9dc0ff]"}`}>
                  <Icon name={notificationIcon(item.type)} size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className={`text-sm ${item.read_at ? "font-medium text-[var(--app-muted)]" : "font-semibold text-[var(--app-text)]"}`}>{item.title}</h3>
                    {!item.read_at && <Badge tone="info">New</Badge>}
                  </div>
                  {item.body && <p className="mt-1 text-sm leading-6 text-[var(--app-muted)]">{item.body}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span className="text-[11px] text-[var(--app-faint)]" title={formatDateTime(item.created_at)}>{formatTimeAgo(item.created_at)}</span>
                    {item.link && item.link.startsWith("/") && (
                      <Link href={item.link} onClick={() => void markRead(item)} className="text-xs font-medium text-[#9dc0ff] hover:text-white">
                        Open
                      </Link>
                    )}
                  </div>
                </div>
                {!item.read_at && (
                  <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => void markRead(item)} title="Mark as read">
                    <Icon name="check" size={14} />
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
