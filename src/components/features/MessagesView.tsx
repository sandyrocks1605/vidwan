"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getSupabaseClient } from "@/lib/supabase/client";
import { useAppSession } from "@/components/app/AppShell";
import { useToast } from "@/components/ui/Toast";
import {
  Avatar,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  LoadingCard,
  Modal,
  PageHeader,
  SearchInput,
} from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatDateTime, formatTimeAgo } from "@/lib/format";
import { fetchClasses, fetchStudentProfiles, type ClassInfo } from "@/lib/data";
import type { Conversation, Message, StudentProfile, TeacherProfile } from "@/lib/types";

export default function MessagesView({ as = "teacher" }: { as?: "teacher" | "student" }) {
  const { userId } = useAppSession();
  const toast = useToast();
  const isTeacherView = as === "teacher";

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [unreadByConversation, setUnreadByConversation] = useState<Map<string, number>>(new Map());
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [teachers, setTeachers] = useState<TeacherProfile[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState("");
  const [threadError, setThreadError] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newStudentId, setNewStudentId] = useState("");
  const [newClassId, setNewClassId] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [creating, setCreating] = useState(false);
  const [newError, setNewError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const column = isTeacherView ? "teacher_id" : "student_id";
      const { data, error: convError } = await supabase
        .from("conversations")
        .select("*")
        .eq(column, userId)
        .order("updated_at", { ascending: false });
      if (convError) throw convError;
      const list = (data ?? []) as Conversation[];
      setConversations(list);

      const unreadMap = new Map<string, number>();
      if (list.length > 0) {
        const { data: unread } = await supabase
          .from("messages")
          .select("id, conversation_id")
          .is("read_at", null)
          .neq("sender_id", userId)
          .in("conversation_id", list.map((item) => item.id));
        (unread ?? []).forEach((row: { conversation_id: string }) => {
          unreadMap.set(row.conversation_id, (unreadMap.get(row.conversation_id) ?? 0) + 1);
        });
      }
      setUnreadByConversation(unreadMap);

      if (isTeacherView) {
        const [studentList, classList] = await Promise.all([fetchStudentProfiles(supabase), fetchClasses(supabase)]);
        setStudents(studentList);
        setClasses(classList);
      } else {
        const { data: teacherData } = await supabase.from("teacher_profiles").select("*");
        setTeachers((teacherData ?? []) as TeacherProfile[]);
      }
    } catch {
      setError("Messages could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoading(false);
    }
  }, [isTeacherView, userId]);

  useEffect(() => {
    void Promise.resolve().then(loadConversations);
  }, [loadConversations]);

  const studentMap = useMemo(() => new Map(students.map((student) => [student.user_id, student])), [students]);
  const teacherMap = useMemo(() => new Map(teachers.map((teacher) => [teacher.user_id, teacher])), [teachers]);
  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const participantName = (conversation: Conversation) =>
    isTeacherView
      ? studentMap.get(conversation.student_id)?.full_name ?? "Student"
      : teacherMap.get(conversation.teacher_id)?.name ?? "Teacher";

  const loadMessages = useCallback(
    async (conversationId: string, markRead = true) => {
      if (!conversationId) return;
      const supabase = getSupabaseClient();
      const { data, error: msgError } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (msgError) {
        setThreadError("This conversation could not be loaded.");
        return;
      }
      const list = (data ?? []) as Message[];
      setMessages(list);
      setThreadError("");

      if (markRead) {
        const unreadIds = list.filter((message) => message.sender_id !== userId && !message.read_at).map((message) => message.id);
        if (unreadIds.length > 0) {
          await supabase
            .from("messages")
            .update({ read_at: new Date().toISOString() })
            .in("id", unreadIds);
          setConversations((current) =>
            current.map((item) => (item.id === conversationId ? { ...item } : item))
          );
          setUnreadByConversation((current) => {
            const next = new Map(current);
            next.delete(conversationId);
            return next;
          });
        }
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!selectedId) {
      void Promise.resolve().then(() => setMessages([]));
      return;
    }
    const init = async () => {
      await Promise.resolve();
      setLoadingThread(true);
      await loadMessages(selectedId);
      setLoadingThread(false);
      await loadConversations();
      window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
    };
    void init();
    const timer = window.setInterval(() => void loadMessages(selectedId, true), 7000);
    return () => window.clearInterval(timer);
  }, [selectedId, loadMessages, loadConversations]);

  const selected = conversations.find((item) => item.id === selectedId) ?? null;

  const filteredConversations = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return conversations;
    return conversations.filter((conversation) =>
      conversation.subject.toLowerCase().includes(term) ||
      participantName(conversation).toLowerCase().includes(term)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, search, studentMap, teacherMap, isTeacherView]);

  const totalUnread = Array.from(unreadByConversation.values()).reduce((sum, value) => sum + value, 0);

  const send = async () => {
    if (!selected || !draft.trim()) return;
    setSending(true);
    try {
      const body = draft.trim();
      const { error: insertError } = await getSupabaseClient()
        .from("messages")
        .insert({ conversation_id: selected.id, sender_id: userId, body });
      if (insertError) throw insertError;
      setDraft("");
      await loadMessages(selected.id, false);
      await loadConversations();
      window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 40);
    } catch (sendError) {
      toast.push(sendError instanceof Error ? sendError.message : "The message could not be sent.", "error");
    } finally {
      setSending(false);
    }
  };

  const startConversation = async () => {
    if (!newStudentId) {
      setNewError("Choose a student.");
      return;
    }
    setCreating(true);
    setNewError("");
    try {
      const supabase = getSupabaseClient();
      let query = supabase
        .from("conversations")
        .select("*")
        .eq("teacher_id", userId)
        .eq("student_id", newStudentId);
      if (newClassId) query = query.eq("class_id", newClassId);
      else query = query.is("class_id", null);
      const { data: existing } = await query.maybeSingle();

      let conversation = existing as Conversation | null;
      if (!conversation) {
        const { data, error: insertError } = await supabase
          .from("conversations")
          .insert({
            teacher_id: userId,
            student_id: newStudentId,
            class_id: newClassId || null,
            subject: newSubject.trim() || "Conversation",
          })
          .select("*")
          .single();
        if (insertError || !data) throw insertError ?? new Error("The conversation could not be started.");
        conversation = data as Conversation;
      }

      setNewOpen(false);
      setNewStudentId("");
      setNewClassId("");
      setNewSubject("");
      await loadConversations();
      setSelectedId(conversation.id);
    } catch (createError) {
      setNewError(createError instanceof Error ? createError.message : "The conversation could not be started.");
    } finally {
      setCreating(false);
    }
  };

  const removeConversation = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error: deleteError } = await getSupabaseClient().from("conversations").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      toast.push("Conversation deleted.");
      if (selectedId === deleteTarget.id) setSelectedId("");
      setDeleteTarget(null);
      await loadConversations();
    } catch {
      toast.push("The conversation could not be deleted.", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communication"
        title={isTeacherView ? "Messages" : "Messages"}
        description={
          isTeacherView
            ? "Have focused one-to-one conversations with students and keep every thread in one place."
            : "Message your teachers about classes, assignments and feedback."
        }
        actions={
          isTeacherView ? (
            <button type="button" className="btn btn-primary" onClick={() => { setNewError(""); setNewOpen(true); }}>
              <Icon name="plus" size={16} /> New conversation
            </button>
          ) : undefined
        }
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <LoadingCard lines={4} />
          <LoadingCard lines={6} />
        </div>
      ) : (
        <div className="grid min-h-[560px] gap-4 lg:grid-cols-[320px_1fr]">
          <section className="app-card flex flex-col overflow-hidden">
            <div className="border-b border-[var(--app-line)] p-3">
              <SearchInput value={search} onChange={setSearch} placeholder="Search conversations…" />
              <p className="mt-2 px-1 text-[11px] text-[var(--app-faint)]">
                {conversations.length} conversation{conversations.length === 1 ? "" : "s"}
                {totalUnread > 0 ? ` · ${totalUnread} unread` : ""}
              </p>
            </div>
            <div className="app-scrollbar max-h-[560px] flex-1 overflow-y-auto">
              {filteredConversations.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-[var(--app-text)]">
                    {conversations.length === 0 ? "No conversations yet" : "No matches"}
                  </p>
                  <p className="mt-1.5 text-xs leading-5 text-[var(--app-muted)]">
                    {isTeacherView
                      ? "Start a conversation with a student from the button above."
                      : "Your teachers can start a conversation with you. You can reply here."}
                  </p>
                </div>
              ) : (
                filteredConversations.map((conversation) => {
                  const unread = unreadByConversation.get(conversation.id) ?? 0;
                  const active = conversation.id === selectedId;
                  return (
                    <div key={conversation.id} className="relative">
                      <button
                        type="button"
                        onClick={() => setSelectedId(conversation.id)}
                        className={`flex w-full items-start gap-3 border-b border-[var(--app-line)] px-3.5 py-3 text-left transition ${
                          active ? "bg-[#7aa7ff]/[0.10]" : "hover:bg-white/[0.03]"
                        }`}
                      >
                        <Avatar name={participantName(conversation)} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-[var(--app-text)]">{participantName(conversation)}</span>
                            <span className="shrink-0 text-[10px] text-[var(--app-faint)]">{formatTimeAgo(conversation.updated_at)}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-[var(--app-muted)]">{conversation.subject}</span>
                        </span>
                        {unread > 0 && (
                          <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-[#7aa7ff] px-1 text-[9px] font-bold text-[#071021]">
                            {unread}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="app-card flex min-h-[560px] flex-col overflow-hidden">
            {!selected ? (
              <div className="grid flex-1 place-items-center p-6">
                <EmptyState
                  icon="message"
                  title="Select a conversation"
                  text="Choose a thread on the left to read messages and reply."
                />
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-[var(--app-line)] px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={participantName(selected)} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--app-text)]">{participantName(selected)}</p>
                      <p className="truncate text-xs text-[var(--app-faint)]">
                        {selected.subject}
                        {selected.class_id && classMap.get(selected.class_id) ? ` · ${classMap.get(selected.class_id)?.name}` : ""}
                      </p>
                    </div>
                  </div>
                  {isTeacherView && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm !text-red-300/70 hover:!text-red-200"
                      onClick={() => setDeleteTarget(selected)}
                      aria-label="Delete conversation"
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  )}
                </div>

                <div className="app-scrollbar flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
                  {loadingThread && messages.length === 0 && <p className="text-center text-xs text-[var(--app-faint)]">Loading messages…</p>}
                  {threadError && <InlineAlert tone="error">{threadError}</InlineAlert>}
                  {!loadingThread && messages.length === 0 && (
                    <p className="py-10 text-center text-xs text-[var(--app-faint)]">No messages yet. Write the first one below.</p>
                  )}
                  {messages.map((message) => {
                    const mine = message.sender_id === userId;
                    return (
                      <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${
                          mine
                            ? "rounded-br-md border border-[#7aa7ff]/25 bg-[#7aa7ff]/[0.14] text-white"
                            : "rounded-bl-md border border-[var(--app-line)] bg-white/[0.035] text-[var(--app-text)]"
                        }`}>
                          <p className="whitespace-pre-wrap break-words">{message.body}</p>
                          <p className={`mt-1 text-[10px] ${mine ? "text-white/45" : "text-[var(--app-faint)]"}`}>
                            {formatDateTime(message.created_at)}
                            {mine && message.read_at ? " · Read" : ""}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                <form
                  className="flex items-end gap-2 border-t border-[var(--app-line)] p-3 sm:p-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}
                >
                  <textarea
                    className="textarea !min-h-[44px] flex-1 !py-2.5"
                    rows={1}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={`Message ${participantName(selected)}…`}
                    aria-label="Message text"
                  />
                  <button type="submit" className="btn btn-primary" disabled={sending || !draft.trim()}>
                    <Icon name="send" size={15} /> <span className="hidden sm:inline">{sending ? "Sending…" : "Send"}</span>
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {isTeacherView && (
        <Modal
          open={newOpen}
          onClose={creating ? () => {} : () => setNewOpen(false)}
          title="New conversation"
          description="Start a one-to-one thread with a student. They can read and reply in their Messages page."
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setNewOpen(false)} disabled={creating}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={() => void startConversation()} disabled={creating}>
                {creating ? "Starting…" : "Start conversation"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="label" htmlFor="msg-student">Student *</label>
              <select id="msg-student" className="select" value={newStudentId} onChange={(event) => setNewStudentId(event.target.value)}>
                <option value="">Choose a student…</option>
                {students.map((student) => (
                  <option key={student.user_id} value={student.user_id}>
                    {student.full_name} · {student.email}{student.status !== "ACTIVE" ? " (inactive)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="msg-class">Related class (optional)</label>
              <select id="msg-class" className="select" value={newClassId} onChange={(event) => setNewClassId(event.target.value)}>
                <option value="">No specific class</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="msg-subject">Subject</label>
              <input
                id="msg-subject"
                className="input"
                value={newSubject}
                onChange={(event) => setNewSubject(event.target.value)}
                placeholder="e.g. Assignment feedback"
              />
            </div>
            {newError && <InlineAlert tone="error">{newError}</InlineAlert>}
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this conversation?"
        text={deleteTarget ? `All messages with ${participantName(deleteTarget)} in "${deleteTarget.subject}" will be deleted for both sides.` : ""}
        confirmLabel="Delete conversation"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void removeConversation()}
      />
    </div>
  );
}
