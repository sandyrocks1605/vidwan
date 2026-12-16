"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase/client";
import { Icon } from "@/lib/ui";
import type { Role } from "@/lib/types";

type Result = { id: string; title: string; subtitle?: string; group: string; icon: string; href: string };

export function GlobalSearch({
  open,
  onClose,
  role,
}: {
  open: boolean;
  onClose: () => void;
  role: Role;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (!open) return;
    void Promise.resolve().then(() => {
      setQuery("");
      setResults([]);
      setError("");
    });
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const runSearch = useCallback(
    async (raw: string) => {
      const term = raw.trim().replace(/[(),%*"'\\]/g, " ").replace(/\s+/g, " ").trim();
      const myRequest = ++requestId.current;
      if (term.length < 2) {
        setResults([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      setError("");
      const supabase = getSupabaseClient();
      const like = `%${term}%`;
      const found: Result[] = [];

      try {
        const jobs: Promise<void>[] = [];

        jobs.push(
          Promise.resolve(
            supabase
              .from("classes")
              .select("id, name, section, subjects(name)")
              .ilike("name", like)
              .limit(5)
          ).then(({ data }) => {
            (data ?? []).forEach((row: Record<string, unknown>) => {
              const subject = row.subjects as { name?: string } | null;
              found.push({
                id: `class-${row.id}`,
                title: String(row.name),
                subtitle: [row.section, subject?.name].filter(Boolean).join(" · ") || "Class",
                group: "Classes",
                icon: "cap",
                href: role === "admin" ? "/admin/classes" : role === "teacher" ? "/teacher/classes" : "/student/materials",
              });
            });
          })
        );

        jobs.push(
          Promise.resolve(
            supabase
              .from("assignments")
              .select("id, title, type, due_at")
              .ilike("title", like)
              .limit(5)
          ).then(({ data }) => {
            (data ?? []).forEach((row: Record<string, unknown>) => {
              found.push({
                id: `assignment-${row.id}`,
                title: String(row.title),
                subtitle: `${row.type} · ${row.due_at ? "Due " + new Date(String(row.due_at)).toLocaleDateString("en-IN") : "No deadline"}`,
                group: "Assignments",
                icon: "clipboard",
                href: role === "student" ? `/student/assignments/${row.id}` : `/teacher/assignments/${row.id}`,
              });
            });
          })
        );

        jobs.push(
          Promise.resolve(
            supabase
              .from("resources")
              .select("id, title, type, subject")
              .ilike("title", like)
              .limit(5)
          ).then(({ data }) => {
            (data ?? []).forEach((row: Record<string, unknown>) => {
              found.push({
                id: `resource-${row.id}`,
                title: String(row.title),
                subtitle: [row.type, row.subject].filter(Boolean).join(" · "),
                group: "Study materials",
                icon: "book",
                href: role === "student" ? "/student/materials" : role === "admin" ? "/admin/classes" : "/teacher/materials",
              });
            });
          })
        );

        jobs.push(
          Promise.resolve(
            supabase
              .from("announcements")
              .select("id, title, created_at")
              .ilike("title", like)
              .limit(4)
          ).then(({ data }) => {
            (data ?? []).forEach((row: Record<string, unknown>) => {
              found.push({
                id: `announcement-${row.id}`,
                title: String(row.title),
                subtitle: "Announcement",
                group: "Announcements",
                icon: "bell",
                href: role === "student" ? "/student/notifications" : role === "admin" ? "/admin/announcements" : "/teacher/announcements",
              });
            });
          })
        );

        jobs.push(
          Promise.resolve(
            supabase
              .from("meetings")
              .select("id, title, date")
              .ilike("title", like)
              .limit(4)
          ).then(({ data }) => {
            (data ?? []).forEach((row: Record<string, unknown>) => {
              found.push({
                id: `meeting-${row.id}`,
                title: String(row.title),
                subtitle: `Meeting · ${String(row.date)}`,
                group: "Meetings",
                icon: "video",
                href: role === "student" ? "/student/meetings" : role === "admin" ? "/admin/meetings" : "/teacher/meetings",
              });
            });
          })
        );

        if (role === "admin" || role === "teacher") {
          jobs.push(
            Promise.resolve(
              supabase
                .from("student_profiles")
                .select("user_id, full_name, email")
                .or(`full_name.ilike.${like},email.ilike.${like}`)
                .limit(5)
            ).then(({ data }) => {
              (data ?? []).forEach((row: Record<string, unknown>) => {
                found.push({
                  id: `student-${row.user_id}`,
                  title: String(row.full_name),
                  subtitle: String(row.email),
                  group: "Students",
                  icon: "users",
                  href: role === "admin" ? "/admin/students" : "/teacher/students",
                });
              });
            })
          );
        }

        if (role === "admin" || role === "teacher") {
          jobs.push(
            Promise.resolve(
              supabase
                .from("teacher_inbox_items")
                .select("id, title, type")
                .ilike("title", like)
                .limit(4)
            ).then(({ data }) => {
              (data ?? []).forEach((row: Record<string, unknown>) => {
                found.push({
                  id: `inbox-${row.id}`,
                  title: String(row.title),
                  subtitle: `From admin · ${String(row.type)}`,
                  group: "From admin",
                  icon: "mail",
                  href: role === "admin" ? "/admin/teacher-inbox" : "/teacher/inbox",
                });
              });
            })
          );
        }

        if (role === "admin") {
          jobs.push(
            Promise.resolve(
              supabase
                .from("teacher_profiles")
                .select("user_id, name, email")
                .or(`name.ilike.${like},email.ilike.${like}`)
                .limit(5)
            ).then(({ data }) => {
              (data ?? []).forEach((row: Record<string, unknown>) => {
                found.push({
                  id: `teacher-${row.user_id}`,
                  title: String(row.name),
                  subtitle: String(row.email),
                  group: "Teachers",
                  icon: "user",
                  href: "/admin/teachers",
                });
              });
            })
          );
        }

        jobs.push(
          Promise.resolve(
            supabase
              .from("subjects")
              .select("id, name, code")
              .or(`name.ilike.${like},code.ilike.${like}`)
              .limit(4)
          ).then(({ data }) => {
            (data ?? []).forEach((row: Record<string, unknown>) => {
              found.push({
                id: `subject-${row.id}`,
                title: String(row.name),
                subtitle: [row.code, "Subject"].filter(Boolean).join(" · "),
                group: "Subjects",
                icon: "layers",
                href: role === "admin" ? "/admin/academics" : role === "teacher" ? "/teacher/classes" : "/student/materials",
              });
            });
          })
        );

        await Promise.all(jobs);
        if (myRequest !== requestId.current) return;
        setResults(found);
      } catch {
        if (myRequest !== requestId.current) return;
        setError("Search is unavailable right now. Please try again.");
      } finally {
        if (myRequest === requestId.current) setSearching(false);
      }
    },
    [role]
  );

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void runSearch(query), 220);
    return () => window.clearTimeout(timer);
  }, [query, open, runSearch]);

  const grouped = useMemo(() => {
    const map = new Map<string, Result[]>();
    results.forEach((result) => {
      const list = map.get(result.group) ?? [];
      list.push(result);
      map.set(result.group, list);
    });
    return Array.from(map.entries());
  }, [results]);

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-[#02060e]/75 px-3 pt-[10vh] backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        className="app-enter w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--app-line-strong)] bg-[#0d1526] shadow-[0_30px_100px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center gap-3 border-b border-[var(--app-line)] px-4">
          <Icon name="search" size={17} className="shrink-0 text-[var(--app-faint)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search classes, assignments, materials, people…"
            className="h-13 w-full bg-transparent py-4 text-sm text-[var(--app-text)] outline-none placeholder:text-[#56657d]"
            aria-label="Search Vidwan"
          />
          <kbd className="hidden shrink-0 rounded border border-[var(--app-line-strong)] px-1.5 py-0.5 text-[10px] text-[var(--app-faint)] sm:block">
            ESC
          </kbd>
        </div>

        <div className="app-scrollbar max-h-[60dvh] overflow-y-auto p-2">
          {query.trim().length < 2 && (
            <p className="px-3 py-6 text-center text-xs leading-6 text-[var(--app-faint)]">
              Type at least two letters. Search classes, assignments, study materials, announcements, meetings and people.
            </p>
          )}
          {searching && <p className="px-3 py-5 text-center text-xs text-[var(--app-faint)]">Searching…</p>}
          {!searching && error && <p className="px-3 py-5 text-center text-xs text-red-300">{error}</p>}
          {!searching && !error && query.trim().length >= 2 && results.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-[var(--app-faint)]">No matches for “{query.trim()}”.</p>
          )}
          {!searching &&
            grouped.map(([group, items]) => (
              <div key={group} className="mb-2">
                <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--app-faint)]">{group}</p>
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(item.href)}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-white/[0.05]"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[0.04] text-[var(--app-muted)]">
                      <Icon name={item.icon} size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-[var(--app-text)]">{item.title}</span>
                      {item.subtitle && <span className="block truncate text-xs text-[var(--app-faint)]">{item.subtitle}</span>}
                    </span>
                    <Icon name="chevronRight" size={14} className="shrink-0 text-[var(--app-faint)]" />
                  </button>
                ))}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
