"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

import AppShell, { useAppSession } from "@/components/app/AppShell";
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
import { formatDateTime } from "@/lib/format";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Assignment, Submission } from "@/lib/types";

type Row = { assignment: Assignment; submission: Submission | null; status: "PENDING" | "SUBMITTED" | "GRADED" | "RETURNED" | "OVERDUE" };

export default function StudentAssignmentsPage() {
  const { userId } = useAppSession();
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "submitted" | "graded">("all");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [classList, assignmentResult, submissionResult] = await Promise.all([
        fetchClasses(supabase),
        supabase.from("assignments").select("*").eq("status", "PUBLISHED").order("due_at", { ascending: true, nullsFirst: false }),
        supabase.from("submissions").select("*").eq("student_id", userId),
      ]);
      if (assignmentResult.error) throw assignmentResult.error;
      if (submissionResult.error) throw submissionResult.error;
      setClasses(classList);
      setAssignments((assignmentResult.data ?? []) as Assignment[]);
      setSubmissions((submissionResult.data ?? []) as Submission[]);
      setNow(Date.now());
    } catch {
      setError("Your assignments could not be loaded. Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const rows: Row[] = useMemo(() => {
    const subMap = new Map(submissions.map((item) => [item.assignment_id, item]));
    return assignments.map((assignment) => {
      const submission = subMap.get(assignment.id) ?? null;
      let status: Row["status"] = "PENDING";
      if (submission) {
        status = submission.status === "SUBMITTED" ? "SUBMITTED" : submission.status;
      } else if (assignment.due_at && new Date(assignment.due_at).getTime() < now) {
        status = "OVERDUE";
      }
      return { assignment, submission, status };
    });
  }, [assignments, submissions, now]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (classFilter && row.assignment.class_id !== classFilter) return false;
      if (statusFilter === "pending" && row.status !== "PENDING" && row.status !== "OVERDUE") return false;
      if (statusFilter === "submitted" && row.status !== "SUBMITTED") return false;
      if (statusFilter === "graded" && row.status !== "GRADED" && row.status !== "RETURNED") return false;
      if (!term) return true;
      return row.assignment.title.toLowerCase().includes(term) || row.assignment.description.toLowerCase().includes(term);
    });
  }, [rows, search, classFilter, statusFilter]);

  const pendingCount = rows.filter((row) => row.status === "PENDING" || row.status === "OVERDUE").length;
  const submittedCount = rows.filter((row) => row.status === "SUBMITTED").length;
  const gradedCount = rows.filter((row) => row.status === "GRADED" || row.status === "RETURNED").length;
  const dueSoon = rows.filter(
    (row) =>
      (row.status === "PENDING" || row.status === "OVERDUE") &&
      row.assignment.due_at &&
      new Date(row.assignment.due_at).getTime() > now &&
      new Date(row.assignment.due_at).getTime() < now + 72 * 3600 * 1000
  ).length;

  const statusLabel = (status: Row["status"]) => {
    if (status === "PENDING") return { label: "To do", tone: "warning" as const };
    if (status === "OVERDUE") return { label: "Overdue", tone: "danger" as const };
    if (status === "SUBMITTED") return { label: "Submitted", tone: "info" as const };
    if (status === "GRADED") return { label: "Graded", tone: "success" as const };
    return { label: "Feedback returned", tone: "neutral" as const };
  };

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Your work"
          title="Assignments"
          description="See everything due, upload your work and read teacher feedback in one place."
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="To do" value={pendingCount} icon="clipboard" tone={pendingCount > 0 ? "warning" : "success"} />
          <StatCard label="Awaiting grades" value={submittedCount} icon="clock" tone="accent" />
          <StatCard label="Graded" value={gradedCount} icon="award" tone="success" />
          <StatCard label="Due in 3 days" value={dueSoon} icon="alert" tone={dueSoon > 0 ? "warning" : "default"} />
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_200px_170px]">
          <SearchInput value={search} onChange={setSearch} placeholder="Search assignments…" />
          <select className="select" value={classFilter} onChange={(event) => setClassFilter(event.target.value)} aria-label="Filter by class">
            <option value="">All classes</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
            ))}
          </select>
          <select className="select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="pending">To do</option>
            <option value="submitted">Submitted</option>
            <option value="graded">Graded</option>
          </select>
        </div>

        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map((item) => <LoadingCard key={item} lines={2} />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="clipboard"
            title={rows.length === 0 ? "No assignments yet" : "No assignments match your filters"}
            text={rows.length === 0 ? "When your teachers publish assignments, they will appear here with deadlines and instructions." : "Try a different class, status or search term."}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map(({ assignment, submission, status }) => {
              const meta = statusLabel(status);
              const klass = classMap.get(assignment.class_id);
              const overdue = status === "OVERDUE";
              return (
                <article key={assignment.id} className="app-card app-card-hover p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={assignment.type === "QUIZ" ? "warning" : assignment.type === "TEST" ? "danger" : "info"}>{assignment.type}</Badge>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {klass && <Badge>{klass.name}{klass.section ? ` · ${klass.section}` : ""}</Badge>}
                      </div>
                      <h3 className="mt-2.5 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)] sm:text-lg">{assignment.title}</h3>
                      {assignment.description && (
                        <p className="mt-1 line-clamp-2 max-w-2xl text-sm leading-6 text-[var(--app-muted)]">{assignment.description}</p>
                      )}
                      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--app-muted)]">
                        <span className={`inline-flex items-center gap-1.5 ${overdue ? "text-red-300" : ""}`}>
                          <Icon name="clock" size={13} />
                          {assignment.due_at ? `Due ${formatDateTime(assignment.due_at)}` : "No deadline"}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="award" size={13} />
                          {assignment.max_marks !== null ? `${assignment.max_marks} marks` : "Completion"}
                        </span>
                        {submission?.marks !== null && submission?.marks !== undefined && (
                          <span className="font-medium text-emerald-200">
                            Score: {submission.marks}{assignment.max_marks !== null ? ` / ${assignment.max_marks}` : ""}
                          </span>
                        )}
                      </div>
                    </div>
                    <Link href={`/student/assignments/${assignment.id}`} className="btn btn-primary shrink-0">
                      {status === "PENDING" || status === "OVERDUE" ? "Open & submit" : "View submission"}
                      <Icon name="chevronRight" size={14} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
