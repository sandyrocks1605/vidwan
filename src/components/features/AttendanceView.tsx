"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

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
import { ProgressBar } from "@/components/ui/Charts";
import { Icon } from "@/lib/ui";
import { downloadCsv, formatDate, todayISO } from "@/lib/format";
import { fetchClasses, fetchRoster, type ClassInfo, type RosterStudent } from "@/lib/data";

type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE";
type AttendanceRecord = {
  id: string;
  class_id: string;
  student_id: string;
  date: string;
  status: AttendanceStatus;
  note: string | null;
};

export default function AttendanceView() {
  const { userId } = useAppSession();
  const toast = useToast();

  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [classId, setClassId] = useState("");
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingClass, setLoadingClass] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"mark" | "records">("mark");
  const [date, setDate] = useState(todayISO());
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [recordSearch, setRecordSearch] = useState("");

  const loadClasses = useCallback(async () => {
    try {
      const list = await fetchClasses(getSupabaseClient());
      const active = list.filter((item) => !item.is_archived);
      setClasses(active);
      if (active.length > 0) setClassId((current) => current || active[0].id);
    } catch {
      setError("Classes could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadClasses);
  }, [loadClasses]);

  const loadClassData = useCallback(async () => {
    if (!classId) {
      setRoster([]);
      setRecords([]);
      return;
    }
    setLoadingClass(true);
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [rosterList, attendanceResult] = await Promise.all([
        fetchRoster(supabase, classId),
        supabase
          .from("attendance")
          .select("*")
          .eq("class_id", classId)
          .order("date", { ascending: false })
          .limit(5000),
      ]);
      if (attendanceResult.error) throw attendanceResult.error;
      setRoster(rosterList);
      setRecords((attendanceResult.data ?? []) as AttendanceRecord[]);
    } catch {
      setError("Attendance could not be loaded. If you just updated Vidwan, run supabase/2026_platform_upgrade.sql first.");
    } finally {
      setLoadingClass(false);
    }
  }, [classId]);

  useEffect(() => {
    void Promise.resolve().then(loadClassData);
  }, [loadClassData]);

  useEffect(() => {
    const dayRecords = records.filter((record) => record.date === date);
    const nextMarks: Record<string, AttendanceStatus> = {};
    const nextNotes: Record<string, string> = {};
    dayRecords.forEach((record) => {
      nextMarks[record.student_id] = record.status;
      nextNotes[record.student_id] = record.note ?? "";
    });
    void Promise.resolve().then(() => {
      setMarks(nextMarks);
      setNotes(nextNotes);
    });
  }, [records, date]);

  const markedCount = roster.filter((student) => marks[student.student_id]).length;
  const presentToday = roster.filter((student) => marks[student.student_id] === "PRESENT").length;
  const lateToday = roster.filter((student) => marks[student.student_id] === "LATE").length;
  const absentToday = roster.filter((student) => marks[student.student_id] === "ABSENT").length;
  const alreadySaved = records.some((record) => record.date === date);

  const setMark = (studentId: string, status: AttendanceStatus) => {
    setMarks((current) => ({ ...current, [studentId]: status }));
  };

  const markAll = (status: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    roster.forEach((student) => {
      next[student.student_id] = status;
    });
    setMarks(next);
  };

  const saveAttendance = async () => {
    if (!classId) return;
    const rows = roster
      .filter((student) => marks[student.student_id])
      .map((student) => ({
        class_id: classId,
        student_id: student.student_id,
        date,
        status: marks[student.student_id],
        note: notes[student.student_id]?.trim() || null,
        marked_by: userId,
      }));
    if (rows.length === 0) {
      toast.push("Mark at least one student before saving.", "error");
      return;
    }
    setSaving(true);
    try {
      const { error: upsertError } = await getSupabaseClient()
        .from("attendance")
        .upsert(rows, { onConflict: "class_id,student_id,date" });
      if (upsertError) throw upsertError;
      toast.push(`Attendance saved for ${formatDate(date)} (${rows.length} student${rows.length === 1 ? "" : "s"}).`);
      await loadClassData();
    } catch (saveError) {
      toast.push(saveError instanceof Error ? saveError.message : "Attendance could not be saved.", "error");
    } finally {
      setSaving(false);
    }
  };

  const monthRecords = useMemo(
    () => records.filter((record) => record.date.startsWith(month)),
    [records, month]
  );

  const summary = useMemo(() => {
    const map = new Map<string, { present: number; late: number; absent: number }>();
    monthRecords.forEach((record) => {
      const entry = map.get(record.student_id) ?? { present: 0, late: 0, absent: 0 };
      if (record.status === "PRESENT") entry.present += 1;
      else if (record.status === "LATE") entry.late += 1;
      else entry.absent += 1;
      map.set(record.student_id, entry);
    });
    return roster.map((student) => {
      const entry = map.get(student.student_id) ?? { present: 0, late: 0, absent: 0 };
      const total = entry.present + entry.late + entry.absent;
      const pct = total > 0 ? Math.round(((entry.present + entry.late) / total) * 100) : null;
      return { student, ...entry, total, pct };
    });
  }, [monthRecords, roster]);

  const filteredRecords = useMemo(() => {
    const term = recordSearch.trim().toLowerCase();
    if (!term) return monthRecords.slice(0, 200);
    const rosterMap = new Map(roster.map((student) => [student.student_id, student]));
    return monthRecords
      .filter((record) => {
        const student = rosterMap.get(record.student_id);
        return (
          record.date.includes(term) ||
          record.status.toLowerCase().includes(term) ||
          (student?.full_name ?? "").toLowerCase().includes(term)
        );
      })
      .slice(0, 200);
  }, [monthRecords, recordSearch, roster]);

  const exportSummary = () => {
    const className = classes.find((item) => item.id === classId)?.name ?? "class";
    const rows: Array<Array<string | number | null>> = [
      ["Student", "Email", "Present", "Late", "Absent", "Rate %"],
      ...summary.map((item) => [
        item.student.full_name,
        item.student.email,
        item.present,
        item.late,
        item.absent,
        item.pct ?? "",
      ]),
    ];
    downloadCsv(`vidwan-attendance-${className.replace(/\s+/g, "-").toLowerCase()}-${month}.csv`, rows);
  };

  const exportRecords = () => {
    const className = classes.find((item) => item.id === classId)?.name ?? "class";
    const rosterMap = new Map(roster.map((student) => [student.student_id, student]));
    const rows: Array<Array<string | number | null>> = [
      ["Date", "Student", "Status", "Note"],
      ...monthRecords.map((record) => [
        record.date,
        rosterMap.get(record.student_id)?.full_name ?? record.student_id,
        record.status,
        record.note ?? "",
      ]),
    ];
    downloadCsv(`vidwan-attendance-records-${className.replace(/\s+/g, "-").toLowerCase()}-${month}.csv`, rows);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <LoadingCard lines={2} />
        <LoadingCard lines={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Daily register"
        title="Attendance"
        description="Mark present, absent or late for each class, correct records and export reports."
      />

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {classes.length === 0 ? (
        <EmptyState
          icon="checkSquare"
          title="No active classes yet"
          text="Create a class and add students before taking attendance."
          action={<Link href="/teacher/classes" className="btn btn-primary">Open classes</Link>}
        />
      ) : (
        <>
          <div className="app-card flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:p-5">
            <div className="sm:w-72">
              <label className="label" htmlFor="att-class">Class</label>
              <select id="att-class" className="select" value={classId} onChange={(event) => setClassId(event.target.value)}>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ""}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="att-date">Date</label>
              <input id="att-date" type="date" className="input" value={date} onChange={(event) => setDate(event.target.value)} />
            </div>
            <div className="flex flex-1 flex-wrap gap-2 sm:justify-end">
              <button
                type="button"
                className={`btn ${tab === "mark" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setTab("mark")}
              >
                Mark attendance
              </button>
              <button
                type="button"
                className={`btn ${tab === "records" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setTab("records")}
              >
                Monthly report
              </button>
            </div>
          </div>

          {tab === "mark" && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Marked" value={`${markedCount}/${roster.length}`} icon="users" tone="accent" />
                <StatCard label="Present" value={presentToday} icon="checkCircle" tone="success" />
                <StatCard label="Late" value={lateToday} icon="clock" tone="warning" />
                <StatCard label="Absent" value={absentToday} icon="alert" tone={absentToday > 0 ? "danger" : "default"} />
              </div>

              <section className="app-card overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-[var(--app-line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div>
                    <h2 className="app-section-title">{formatDate(date)} register</h2>
                    <p className="mt-1 text-xs text-[var(--app-muted)]">
                      {alreadySaved ? "Attendance was saved for this date. You can edit and save again." : "No attendance saved for this date yet."}
                    </p>
                  </div>
                  {roster.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => markAll("PRESENT")}>All present</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => markAll("ABSENT")}>All absent</button>
                    </div>
                  )}
                </div>

                {loadingClass ? (
                  <div className="p-5"><LoadingCard /></div>
                ) : roster.length === 0 ? (
                  <div className="p-5">
                    <EmptyState icon="users" title="No students in this class" text="Add students to the class roster before taking attendance." />
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-[var(--app-line)]">
                      {roster.map((student) => {
                        const status = marks[student.student_id];
                        return (
                          <div key={student.student_id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#7aa7ff]/25 bg-[#1c3560]/60 text-[11px] font-semibold text-[#b9d2ff]">
                                {student.full_name.slice(0, 2).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-[var(--app-text)]">{student.full_name}</p>
                                <p className="truncate text-xs text-[var(--app-faint)]">{student.email}</p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                className="input !w-40 !py-1.5 text-xs"
                                value={notes[student.student_id] ?? ""}
                                onChange={(event) => setNotes((current) => ({ ...current, [student.student_id]: event.target.value }))}
                                placeholder="Note (optional)"
                                aria-label={`Note for ${student.full_name}`}
                              />
                              {(["PRESENT", "LATE", "ABSENT"] as const).map((option) => (
                                <button
                                  key={option}
                                  type="button"
                                  onClick={() => setMark(student.student_id, option)}
                                  className={`btn btn-sm ${
                                    status === option
                                      ? option === "PRESENT"
                                        ? "!border-emerald-300/40 !bg-emerald-400/15 !text-emerald-100"
                                        : option === "LATE"
                                          ? "!border-amber-300/40 !bg-amber-400/15 !text-amber-100"
                                          : "!border-red-300/40 !bg-red-400/15 !text-red-100"
                                      : "btn-secondary"
                                  }`}
                                  aria-pressed={status === option}
                                >
                                  {option.charAt(0) + option.slice(1).toLowerCase()}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex flex-col gap-3 border-t border-[var(--app-line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                      <p className="text-xs text-[var(--app-muted)]">
                        {markedCount === roster.length ? "Everyone has a status." : `${roster.length - markedCount} student(s) still need a status.`}
                      </p>
                      <button type="button" className="btn btn-primary" onClick={() => void saveAttendance()} disabled={saving || markedCount === 0}>
                        <Icon name="save" size={15} /> {saving ? "Saving…" : alreadySaved ? "Update attendance" : "Save attendance"}
                      </button>
                    </div>
                  </>
                )}
              </section>
            </>
          )}

          {tab === "records" && (
            <>
              <div className="app-card flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
                <div>
                  <label className="label" htmlFor="att-month">Month</label>
                  <input id="att-month" type="month" className="input sm:w-56" value={month} onChange={(event) => setMonth(event.target.value)} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={exportSummary} disabled={summary.length === 0}>
                    <Icon name="download" size={13} /> Export summary
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={exportRecords} disabled={monthRecords.length === 0}>
                    <Icon name="download" size={13} /> Export records
                  </button>
                </div>
              </div>

              {loadingClass ? (
                <LoadingCard />
              ) : roster.length === 0 ? (
                <EmptyState icon="users" title="No students in this class" text="Add students to view attendance reports." />
              ) : (
                <>
                  <section className="app-card overflow-hidden">
                    <div className="border-b border-[var(--app-line)] p-4 sm:p-5">
                      <h2 className="app-section-title">Monthly summary</h2>
                      <p className="mt-1 text-xs text-[var(--app-muted)]">Present and late both count as attended. Target: 75% or higher.</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Student</th>
                            <th>Present</th>
                            <th>Late</th>
                            <th>Absent</th>
                            <th>Attendance</th>
                            <th className="w-40">Rate</th>
                          </tr>
                        </thead>
                        <tbody>
                          {summary.map((item) => (
                            <tr key={item.student.student_id}>
                              <td>
                                <p className="font-medium text-[var(--app-text)]">{item.student.full_name}</p>
                                <p className="text-xs text-[var(--app-faint)]">{item.student.email}</p>
                              </td>
                              <td>{item.present}</td>
                              <td>{item.late}</td>
                              <td>{item.absent}</td>
                              <td>
                                {item.pct === null ? (
                                  <Badge>No records</Badge>
                                ) : item.pct >= 75 ? (
                                  <Badge tone="success">{item.pct}%</Badge>
                                ) : (
                                  <Badge tone="warning">{item.pct}%</Badge>
                                )}
                              </td>
                              <td>
                                <ProgressBar
                                  value={item.pct ?? 0}
                                  tone={item.pct === null ? "accent" : item.pct >= 75 ? "success" : item.pct >= 50 ? "warning" : "danger"}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="app-card overflow-hidden">
                    <div className="flex flex-col gap-3 border-b border-[var(--app-line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                      <div>
                        <h2 className="app-section-title">Daily records</h2>
                        <p className="mt-1 text-xs text-[var(--app-muted)]">{monthRecords.length} record(s) in {month}. Showing up to 200.</p>
                      </div>
                      <SearchInput value={recordSearch} onChange={setRecordSearch} placeholder="Filter by student, date or status…" className="sm:w-64" />
                    </div>
                    {filteredRecords.length === 0 ? (
                      <p className="p-8 text-center text-sm text-[var(--app-muted)]">No attendance records for this month.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Student</th>
                              <th>Status</th>
                              <th>Note</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredRecords.map((record) => (
                              <tr key={record.id}>
                                <td className="whitespace-nowrap">{formatDate(record.date)}</td>
                                <td>{roster.find((student) => student.student_id === record.student_id)?.full_name ?? "Student"}</td>
                                <td>
                                  <Badge tone={record.status === "PRESENT" ? "success" : record.status === "LATE" ? "warning" : "danger"}>
                                    {record.status}
                                  </Badge>
                                </td>
                                <td className="text-[var(--app-muted)]">{record.note || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
