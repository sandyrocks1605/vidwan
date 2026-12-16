"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import AppShell from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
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
import { formatDateTime, formatTimeAgo } from "@/lib/format";

type AuditRow = {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  detail: { label?: string | null } | null;
  created_at: string;
};

const PAGE_SIZE = 20;

const ENTITY_LABELS: Record<string, string> = {
  classes: "Class",
  class_students: "Class roster",
  assignments: "Assignment",
  submissions: "Submission",
  resources: "Study material",
  meetings: "Meeting",
  announcements: "Announcement",
  teacher_inbox_items: "Teacher inbox item",
  subjects: "Subject",
  academic_terms: "Academic term",
  platform_settings: "Setting",
  student_profiles: "Student",
  teacher_profiles: "Teacher",
};

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [logRes, studentRes, teacherRes] = await Promise.all([
        supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(500),
        supabase.from("student_profiles").select("user_id, full_name"),
        supabase.from("teacher_profiles").select("user_id, name"),
      ]);
      if (logRes.error) throw logRes.error;
      setLogs((logRes.data ?? []) as AuditRow[]);
      const map = new Map<string, string>();
      ((studentRes.data ?? []) as Array<{ user_id: string; full_name: string }>).forEach((row) => map.set(row.user_id, row.full_name));
      ((teacherRes.data ?? []) as Array<{ user_id: string; name: string }>).forEach((row) => map.set(row.user_id, row.name));
      setNames(map);
    } catch {
      setError("Audit logs could not be loaded. Make sure the database upgrade has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const entities = useMemo(() => Array.from(new Set(logs.map((row) => row.entity_type))).sort(), [logs]);
  const actions = useMemo(() => Array.from(new Set(logs.map((row) => row.action))).sort(), [logs]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return logs.filter((row) => {
      if (actionFilter && row.action !== actionFilter) return false;
      if (entityFilter && row.entity_type !== entityFilter) return false;
      if (!term) return true;
      const actorName = row.actor_id ? names.get(row.actor_id) ?? "" : "";
      return [row.actor_role ?? "", actorName, row.entity_type, row.detail?.label ?? "", row.entity_id ?? "", row.action]
        .some((value) => value.toLowerCase().includes(term));
    });
  }, [logs, search, actionFilter, entityFilter, names]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, actionFilter, entityFilter]);

  const actionTone = (action: string) => (action === "insert" ? "success" : action === "delete" ? "danger" : "info");

  const counts = useMemo(() => {
    const today = new Date().toDateString();
    return {
      total: logs.length,
      today: logs.filter((row) => new Date(row.created_at).toDateString() === today).length,
      admins: logs.filter((row) => row.actor_role === "admin").length,
      teachers: logs.filter((row) => row.actor_role === "teacher").length,
    };
  }, [logs]);

  return (
    <AppShell role="admin">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Security & activity"
          title="Audit log"
          description="Every change to classes, rosters, assignments, submissions, materials, meetings and accounts is recorded automatically."
          actions={
            <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
              <Icon name="refresh" size={15} /> Refresh
            </button>
          }
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Recorded events" value={counts.total} hint="Latest 500 shown" icon="layers" tone="accent" />
          <StatCard label="Today" value={counts.today} icon="clock" />
          <StatCard label="Admin actions" value={counts.admins} icon="shield" />
          <StatCard label="Teacher actions" value={counts.teachers} icon="cap" />
        </div>

        <div className="grid gap-3 lg:grid-cols-[150px_170px_1fr]">
          <select className="select" value={actionFilter} onChange={(event) => setActionFilter(event.target.value)} aria-label="Filter by action">
            <option value="">All actions</option>
            {actions.map((action) => <option key={action} value={action}>{action}</option>)}
          </select>
          <select className="select" value={entityFilter} onChange={(event) => setEntityFilter(event.target.value)} aria-label="Filter by record type">
            <option value="">All record types</option>
            {entities.map((entity) => <option key={entity} value={entity}>{ENTITY_LABELS[entity] ?? entity}</option>)}
          </select>
          <SearchInput value={search} onChange={setSearch} placeholder="Search by person, record or label…" />
        </div>

        {loading ? (
          <LoadingCard lines={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="shield"
            title={logs.length === 0 ? "No activity recorded yet" : "No events match your filters"}
            text={logs.length === 0 ? "Once people start using Vidwan, their changes will be logged here automatically." : "Try a different search, action or record type."}
          />
        ) : (
          <>
            <div className="app-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Who</th>
                      <th>Action</th>
                      <th>Record</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => (
                      <tr key={row.id}>
                        <td className="whitespace-nowrap">
                          <p className="text-xs text-[var(--app-text)]">{formatTimeAgo(row.created_at)}</p>
                          <p className="text-[11px] text-[var(--app-faint)]">{formatDateTime(row.created_at)}</p>
                        </td>
                        <td>
                          <p className="text-xs font-medium text-[var(--app-text)]">
                            {row.actor_id ? names.get(row.actor_id) ?? "Account removed" : "System"}
                          </p>
                          <p className="text-[11px] capitalize text-[var(--app-faint)]">{row.actor_role || "user"}</p>
                        </td>
                        <td><Badge tone={actionTone(row.action)}>{row.action}</Badge></td>
                        <td className="whitespace-nowrap text-xs text-[var(--app-muted)]">{ENTITY_LABELS[row.entity_type] ?? row.entity_type}</td>
                        <td>
                          <p className="max-w-[320px] truncate text-xs text-[var(--app-text)]" title={row.detail?.label ?? ""}>{row.detail?.label || "—"}</p>
                          {row.entity_id && <p className="max-w-[200px] truncate text-[10px] text-[var(--app-faint)]" title={row.entity_id}>{row.entity_id}</p>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--app-faint)]">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} events
              </p>
              <div className="flex items-center gap-1.5">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={safePage <= 1}>
                  <Icon name="chevronLeft" size={14} /> Previous
                </button>
                <span className="px-2 text-xs text-[var(--app-muted)]">Page {safePage} of {totalPages}</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={safePage >= totalPages}>
                  Next <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
