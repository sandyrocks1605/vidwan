"use client";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { getSupabaseClient } from "@/lib/supabase/client";
import { formatTimeAgo } from "@/lib/format";
import { Icon } from "@/lib/ui";
import type { NotificationRow, Role } from "@/lib/types";
import { ToastProvider } from "@/components/ui/Toast";
import { PageSkeleton } from "@/components/ui/ui";
import { GlobalSearch } from "@/components/app/GlobalSearch";

type NavItem = { label: string; href: string; icon: string };

const NAV: Record<Role, NavItem[]> = {
  admin: [
    { label: "Overview", href: "/admin/dashboard", icon: "dashboard" },
    { label: "Students", href: "/admin/students", icon: "users" },
    { label: "Teachers", href: "/admin/teachers", icon: "user" },
    { label: "Classes", href: "/admin/classes", icon: "cap" },
    { label: "Academics", href: "/admin/academics", icon: "layers" },
    { label: "Meetings", href: "/admin/meetings", icon: "video" },
    { label: "Teacher inbox", href: "/admin/teacher-inbox", icon: "mail" },
    { label: "Announcements", href: "/admin/announcements", icon: "bell" },
    { label: "Reports", href: "/admin/reports", icon: "chart" },
    { label: "Audit log", href: "/admin/audit", icon: "shield" },
    { label: "Settings", href: "/admin/settings", icon: "settings" },
  ],
  teacher: [
    { label: "Overview", href: "/teacher/dashboard", icon: "dashboard" },
    { label: "Classes", href: "/teacher/classes", icon: "cap" },
    { label: "Study materials", href: "/teacher/materials", icon: "book" },
    { label: "Assignments", href: "/teacher/assignments", icon: "clipboard" },
    { label: "Attendance", href: "/teacher/attendance", icon: "checkSquare" },
    { label: "Students", href: "/teacher/students", icon: "users" },
    { label: "Performance", href: "/teacher/performance", icon: "chart" },
    { label: "Timetable", href: "/teacher/timetable", icon: "calendar" },
    { label: "Meetings", href: "/teacher/meetings", icon: "video" },
    { label: "Messages", href: "/teacher/messages", icon: "message" },
    { label: "From admin", href: "/teacher/inbox", icon: "mail" },
    { label: "Announcements", href: "/teacher/announcements", icon: "send" },
  ],
  student: [
    { label: "Overview", href: "/student/dashboard", icon: "dashboard" },
    { label: "Classes & materials", href: "/student/materials", icon: "bookOpen" },
    { label: "Assignments", href: "/student/assignments", icon: "clipboard" },
    { label: "Schedule", href: "/student/timetable", icon: "calendar" },
    { label: "Meetings", href: "/student/meetings", icon: "video" },
    { label: "Progress", href: "/student/progress", icon: "trending" },
    { label: "Messages", href: "/student/messages", icon: "message" },
    { label: "Notifications", href: "/student/notifications", icon: "bell" },
    { label: "Profile", href: "/student/profile", icon: "user" },
  ],
};

const LOGIN_PATH: Record<Role, string> = {
  admin: "/admin/login",
  teacher: "/teacher/login",
  student: "/student/login",
};

const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrator",
  teacher: "Teacher",
  student: "Student",
};

type SessionValue = {
  userId: string;
  email: string;
  name: string;
  role: Role;
  workspace: Role;
  permissions: Record<string, boolean>;
};

const EMPTY_SESSION: SessionValue = { userId: "", email: "", name: "", role: "student", workspace: "student", permissions: {} };
const SessionContext = createContext<SessionValue>(EMPTY_SESSION);

export function useAppSession() {
  return useContext(SessionContext);
}

export default function AppShell({ role, children }: { role: Role; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const [message, setMessage] = useState("");
  const [session, setSession] = useState<SessionValue | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;

    const run = async () => {
      try {
        const supabase = getSupabaseClient();
        const {
          data: { session: authSession },
        } = await supabase.auth.getSession();

        if (!authSession?.user) {
          window.location.replace(LOGIN_PATH[role]);
          return;
        }

        const user = authSession.user;

        if (role === "admin") {
          const { data: admin, error } = await supabase
            .from("admin_profiles")
            .select("is_active")
            .eq("user_id", user.id)
            .maybeSingle();
          if (!active) return;
          if (error) {
            setMessage("We couldn't verify your access right now. Please try again.");
            setStatus("error");
            return;
          }
          if (!admin?.is_active) {
            setStatus("denied");
            setMessage("This workspace is restricted to Vidwan administrators.");
            return;
          }
          setSession({
            userId: user.id,
            email: user.email ?? "",
            name: user.email?.split("@")[0] ?? "Administrator",
            role: "admin",
            workspace: "admin",
            permissions: {},
          });
          setStatus("ready");
          return;
        }

        if (role === "teacher") {
          const { data: teacher, error } = await supabase
            .from("teacher_profiles")
            .select("name, is_teacher, status, permissions")
            .eq("user_id", user.id)
            .maybeSingle();
          if (!active) return;
          if (error) {
            setMessage("We couldn't verify your access right now. Please try again.");
            setStatus("error");
            return;
          }
          if (teacher?.is_teacher && teacher.status === "ACTIVE") {
            setSession({
              userId: user.id,
              email: user.email ?? "",
              name: teacher.name || user.email?.split("@")[0] || "Teacher",
              role: "teacher",
              workspace: "teacher",
              permissions: (teacher.permissions ?? {}) as Record<string, boolean>,
            });
            setStatus("ready");
            return;
          }
          const { data: admin } = await supabase
            .from("admin_profiles")
            .select("is_active")
            .eq("user_id", user.id)
            .maybeSingle();
          if (!active) return;
          if (admin?.is_active) {
            setSession({
              userId: user.id,
              email: user.email ?? "",
              name: user.email?.split("@")[0] || "Administrator",
              role: "admin",
              workspace: "teacher",
              permissions: {},
            });
            setStatus("ready");
            return;
          }
          await supabase.auth.signOut();
          setStatus("denied");
          setMessage("This workspace is for active Vidwan teachers.");
          return;
        }

        const { data: profile, error } = await supabase
          .from("student_profiles")
          .select("full_name, status")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!active) return;
        if (error) {
          setMessage("We couldn't verify your account right now. Please try again.");
          setStatus("error");
          return;
        }
        if (!profile) {
          await supabase.auth.signOut();
          setStatus("denied");
          setMessage("This account is not set up as a Vidwan student. Please contact your teacher.");
          return;
        }
        if (profile.status !== "ACTIVE") {
          setStatus("denied");
          setMessage("Your student account is inactive. Please contact your teacher to restore access.");
          return;
        }
        setSession({
          userId: user.id,
          email: user.email ?? "",
          name: profile.full_name || user.email?.split("@")[0] || "Student",
          role: "student",
          workspace: "student",
          permissions: {},
        });
        setStatus("ready");
      } catch {
        if (active) {
          setMessage("We couldn't connect to Vidwan. Please check your connection and try again.");
          setStatus("error");
        }
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [role]);

  const loadNotifications = useCallback(async () => {
    if (!session) return;
    const supabase = getSupabaseClient();
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(15);
    setNotifications((data ?? []) as NotificationRow[]);
  }, [session]);

  useEffect(() => {
    if (status !== "ready" || !session) return;
    void Promise.resolve().then(loadNotifications);
    const timer = window.setInterval(() => void loadNotifications(), 45000);
    const onFocus = () => void loadNotifications();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [status, session, loadNotifications]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setMobileOpen(false);
      setBellOpen(false);
      setProfileOpen(false);
    });
  }, [pathname]);

  const unreadCount = useMemo(() => notifications.filter((item) => !item.read_at).length, [notifications]);

  const markRead = async (notification: NotificationRow) => {
    if (!notification.read_at) {
      const now = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) => (item.id === notification.id ? { ...item, read_at: now } : item))
      );
      await getSupabaseClient().from("notifications").update({ read_at: now }).eq("id", notification.id);
    }
    setBellOpen(false);
    if (notification.link) router.push(notification.link);
  };

  const markAllRead = async () => {
    const now = new Date().toISOString();
    setNotifications((current) => current.map((item) => (item.read_at ? item : { ...item, read_at: now })));
    await getSupabaseClient()
      .from("notifications")
      .update({ read_at: now })
      .is("read_at", null);
  };

  const logOut = async () => {
    await getSupabaseClient().auth.signOut();
    window.location.replace(LOGIN_PATH[role]);
  };

  const nav = NAV[role];
  const activeItem = useMemo(() => {
    const exact = nav.find((item) => item.href === pathname);
    if (exact) return exact;
    return nav.find((item) => pathname.startsWith(`${item.href}/`)) ?? nav[0];
  }, [nav, pathname]);

  if (status === "loading") {
    return (
      <div className="app-page flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-3xl">
          <PageSkeleton />
        </div>
      </div>
    );
  }

  if (status === "denied" || status === "error") {
    return (
      <div className="app-page flex min-h-[100dvh] items-center justify-center px-4 py-10">
        <section className="app-card w-full max-w-md p-7 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl border border-red-300/20 bg-red-300/[0.06] text-red-200">
            <Icon name="shield" size={22} />
          </span>
          <h1 className="mt-5 text-xl font-semibold tracking-[-0.03em] text-[var(--app-text)]">
            {status === "denied" ? "Access restricted" : "We couldn't load this workspace"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">{message}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {status === "error" && (
              <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                Try again
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => window.location.replace(LOGIN_PATH[role])}>
              Go to login
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!session) return null;

  const roleLabel = role === "admin" ? "Admin workspace" : role === "teacher" ? "Teacher workspace" : "Student workspace";

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04]">
          <Image src="/images/vidwan-logo.png" alt="" width={64} height={64} className="h-7 w-7 object-contain" />
        </span>
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold tracking-[0.2em] text-white">VIDWAN</span>
          <span className="block truncate text-[10px] uppercase tracking-[0.14em] text-[var(--app-faint)]">{roleLabel}</span>
        </span>
      </div>

      <nav aria-label="Workspace navigation" className="app-scrollbar flex-1 overflow-y-auto px-3 pb-4">
        <ul className="space-y-0.5">
          {nav.map((item) => {
            const active = item.href === pathname || (item.href !== `/${role}/dashboard` && pathname.startsWith(`${item.href}/`));
            return (
              <li key={item.href}>
                <button
                  type="button"
                  onClick={() => router.push(item.href)}
                  aria-current={active ? "page" : undefined}
                  className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium transition ${
                    active
                      ? "bg-[#7aa7ff]/[0.13] text-white shadow-[inset_0_0_0_1px_rgba(122,167,255,0.18)]"
                      : "text-[var(--app-muted)] hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon name={item.icon} size={17} className={active ? "text-[#9dc0ff]" : "text-[var(--app-faint)] group-hover:text-[var(--app-muted)]"} />
                  <span className="truncate">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-[var(--app-line)] p-3">
        <div className="flex items-center gap-3 rounded-xl bg-white/[0.025] px-3 py-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#7aa7ff]/25 bg-[#1c3560]/60 text-[11px] font-semibold text-[#b9d2ff]">
            {session.name.slice(0, 2).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium text-white">{session.name}</span>
            <span className="block truncate text-[10px] text-[var(--app-faint)]">{ROLE_LABEL[session.role]}</span>
          </span>
          <button type="button" onClick={logOut} className="btn btn-ghost btn-icon" aria-label="Log out" title="Log out">
            <Icon name="logout" size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <SessionContext.Provider value={session}>
      <ToastProvider>
        <div className="app-page lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-[#0d1526] focus:px-4 focus:py-2 focus:text-sm focus:text-white focus:shadow-lg"
          >
            Skip to main content
          </a>
          <aside className="sticky top-0 hidden h-[100dvh] border-r border-[var(--app-line)] bg-[#080e1a]/70 lg:block">
            {sidebar}
          </aside>

          {mobileOpen && (
            <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
              <button
                type="button"
                aria-label="Close navigation"
                className="absolute inset-0 bg-black/65 backdrop-blur-sm"
                onClick={() => setMobileOpen(false)}
              />
              <div className="app-enter absolute left-0 top-0 h-full w-[270px] border-r border-[var(--app-line-strong)] bg-[#080e1a]">
                {sidebar}
              </div>
            </div>
          )}

          <div className="flex min-h-[100dvh] min-w-0 flex-col">
            <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-[var(--app-line)] bg-[#070c16]/85 px-3 backdrop-blur-xl sm:gap-3 sm:px-6">
              <button
                type="button"
                className="btn btn-ghost btn-icon lg:hidden"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
              >
                <Icon name="menu" size={19} />
              </button>
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/[0.03] lg:hidden">
                <Image src="/images/vidwan-logo.png" alt="" width={48} height={48} className="h-6 w-6 object-contain" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--app-faint)]">
                  {roleLabel}
                </p>
                <p className="truncate text-sm font-medium text-[var(--app-text)]">{activeItem.label}</p>
              </div>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="btn btn-secondary hidden !justify-start gap-2 text-[var(--app-muted)] sm:flex sm:w-56"
                aria-label="Open global search"
              >
                <Icon name="search" size={15} />
                <span className="flex-1 text-left text-xs">Search…</span>
                <kbd className="rounded border border-[var(--app-line-strong)] px-1.5 py-0.5 text-[10px]">⌘K</kbd>
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="btn btn-ghost btn-icon sm:hidden"
                aria-label="Open global search"
              >
                <Icon name="search" size={18} />
              </button>

              <div className="relative" ref={bellRef}>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon relative"
                  onClick={() => {
                    setBellOpen((open) => !open);
                    setProfileOpen(false);
                    void loadNotifications();
                  }}
                  aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                  aria-expanded={bellOpen}
                >
                  <Icon name="bell" size={18} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#7aa7ff] px-1 text-[9px] font-bold text-[#071021]">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close notifications"
                      className="fixed inset-0 z-30 cursor-default"
                      onClick={() => setBellOpen(false)}
                    />
                    <div className="app-enter absolute right-0 z-40 mt-2 w-[min(360px,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-[var(--app-line-strong)] bg-[#0d1526] shadow-[0_24px_70px_rgba(0,0,0,0.55)]">
                      <div className="flex items-center justify-between border-b border-[var(--app-line)] px-4 py-3">
                        <p className="text-sm font-semibold text-[var(--app-text)]">Notifications</p>
                        {unreadCount > 0 && (
                          <button type="button" onClick={() => void markAllRead()} className="text-[11px] font-medium text-[#9dc0ff] hover:text-white">
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="app-scrollbar max-h-80 overflow-y-auto">
                        {notifications.length === 0 && (
                          <p className="px-4 py-8 text-center text-xs text-[var(--app-faint)]">You are all caught up.</p>
                        )}
                        {notifications.map((notification) => (
                          <button
                            key={notification.id}
                            type="button"
                            onClick={() => void markRead(notification)}
                            className={`flex w-full gap-3 border-b border-[var(--app-line)] px-4 py-3 text-left transition last:border-b-0 hover:bg-white/[0.04] ${
                              notification.read_at ? "opacity-70" : ""
                            }`}
                          >
                            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${notification.read_at ? "bg-transparent" : "bg-[#7aa7ff]"}`} />
                            <span className="min-w-0">
                              <span className="block text-xs font-medium text-[var(--app-text)]">{notification.title}</span>
                              {notification.body && <span className="mt-0.5 block line-clamp-2 text-[11px] leading-5 text-[var(--app-muted)]">{notification.body}</span>}
                              <span className="mt-1 block text-[10px] text-[var(--app-faint)]">{formatTimeAgo(notification.created_at)}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                      {role === "student" && (
                        <button
                          type="button"
                          onClick={() => {
                            setBellOpen(false);
                            router.push("/student/notifications");
                          }}
                          className="block w-full border-t border-[var(--app-line)] px-4 py-2.5 text-center text-[11px] font-medium text-[#9dc0ff] hover:bg-white/[0.03] hover:text-white"
                        >
                          Open notification centre
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((open) => !open);
                    setBellOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg p-1 pr-1.5 transition hover:bg-white/[0.05]"
                  aria-label="Open profile menu"
                  aria-expanded={profileOpen}
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full border border-[#7aa7ff]/25 bg-gradient-to-br from-[#1c3560] to-[#101d35] text-[11px] font-semibold text-[#b9d2ff]">
                    {session.name.slice(0, 2).toUpperCase()}
                  </span>
                  <Icon name="chevronDown" size={14} className="hidden text-[var(--app-faint)] sm:block" />
                </button>

                {profileOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close profile menu"
                      className="fixed inset-0 z-30 cursor-default"
                      onClick={() => setProfileOpen(false)}
                    />
                    <div className="app-enter absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-xl border border-[var(--app-line-strong)] bg-[#0d1526] shadow-[0_24px_70px_rgba(0,0,0,0.55)]">
                      <div className="border-b border-[var(--app-line)] px-4 py-3">
                        <p className="truncate text-sm font-medium text-[var(--app-text)]">{session.name}</p>
                        <p className="truncate text-xs text-[var(--app-faint)]">{session.email}</p>
                        <span className="badge badge-info mt-2">{ROLE_LABEL[session.role]}</span>
                      </div>
                      <div className="p-1.5">
                        {role === "student" && (
                          <button
                            type="button"
                            onClick={() => router.push("/student/profile")}
                            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-[var(--app-muted)] transition hover:bg-white/[0.05] hover:text-white"
                          >
                            <Icon name="user" size={15} /> View profile
                          </button>
                        )}
                        {role === "admin" && (
                          <button
                            type="button"
                            onClick={() => router.push("/admin/settings")}
                            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-[var(--app-muted)] transition hover:bg-white/[0.05] hover:text-white"
                          >
                            <Icon name="settings" size={15} /> Platform settings
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => router.push("/")}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-[var(--app-muted)] transition hover:bg-white/[0.05] hover:text-white"
                        >
                          <Icon name="globe" size={15} /> Vidwan website
                        </button>
                        <button
                          type="button"
                          onClick={logOut}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-red-200/80 transition hover:bg-red-300/[0.08] hover:text-red-100"
                        >
                          <Icon name="logout" size={15} /> Log out
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </header>

            <main id="main-content" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              <div className="app-enter">{children}</div>
            </main>
          </div>

          <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} role={session.role} />
        </div>
      </ToastProvider>
    </SessionContext.Provider>
  );
}
