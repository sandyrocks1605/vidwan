import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudentProfile, TeacherProfile } from "@/lib/types";

export type ClassInfo = {
  id: string;
  name: string;
  section: string | null;
  subject_id: string | null;
  teacher_id: string | null;
  description: string;
  room: string | null;
  academic_year: string | null;
  term_id: string | null;
  is_archived: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  subject_name: string | null;
  teacher_name: string | null;
  student_count: number;
};

export type RosterStudent = {
  classStudentId: string;
  class_id: string;
  student_id: string;
  group_name: string | null;
  joined_at: string;
  full_name: string;
  email: string;
  status: string;
};

export async function fetchClasses(supabase: SupabaseClient): Promise<ClassInfo[]> {
  const { data, error } = await supabase
    .from("classes")
    .select("*, subjects(name), class_students(count)")
    .order("is_archived", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw new Error("Classes could not be loaded.");

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const teacherIds = Array.from(
    new Set(rows.map((row) => row.teacher_id).filter((value): value is string => typeof value === "string"))
  );

  const teacherNames = new Map<string, string>();
  if (teacherIds.length > 0) {
    const { data: teachers } = await supabase
      .from("teacher_profiles")
      .select("user_id, name")
      .in("user_id", teacherIds);
    (teachers ?? []).forEach((teacher) => {
      teacherNames.set(String(teacher.user_id), String(teacher.name));
    });
  }

  return rows.map((row) => {
    const subject = row.subjects as { name?: string } | null;
    const counts = row.class_students as Array<{ count?: number }> | undefined;
    return {
      id: String(row.id),
      name: String(row.name),
      section: (row.section as string | null) ?? null,
      subject_id: (row.subject_id as string | null) ?? null,
      teacher_id: (row.teacher_id as string | null) ?? null,
      description: String(row.description ?? ""),
      room: (row.room as string | null) ?? null,
      academic_year: (row.academic_year as string | null) ?? null,
      term_id: (row.term_id as string | null) ?? null,
      is_archived: Boolean(row.is_archived),
      created_by: (row.created_by as string | null) ?? null,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      subject_name: subject?.name ?? null,
      teacher_name: row.teacher_id ? teacherNames.get(String(row.teacher_id)) ?? null : null,
      student_count: counts?.[0]?.count ?? 0,
    };
  });
}

export async function fetchStudentProfiles(supabase: SupabaseClient): Promise<StudentProfile[]> {
  const { data, error } = await supabase
    .from("student_profiles")
    .select("*")
    .order("full_name", { ascending: true });
  if (error) throw new Error("Students could not be loaded.");
  return (data ?? []) as StudentProfile[];
}

export async function fetchTeacherProfiles(supabase: SupabaseClient): Promise<TeacherProfile[]> {
  const { data, error } = await supabase
    .from("teacher_profiles")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw new Error("Teachers could not be loaded.");
  return (data ?? []) as TeacherProfile[];
}

export async function fetchRoster(supabase: SupabaseClient, classId: string): Promise<RosterStudent[]> {
  const { data, error } = await supabase
    .from("class_students")
    .select("*")
    .eq("class_id", classId)
    .order("joined_at", { ascending: true });
  if (error) throw new Error("The class roster could not be loaded.");

  const rows = (data ?? []) as Array<{
    id: string;
    class_id: string;
    student_id: string;
    group_name: string | null;
    joined_at: string;
  }>;
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.student_id);
  const { data: profiles } = await supabase
    .from("student_profiles")
    .select("user_id, full_name, email, status")
    .in("user_id", ids);
  const map = new Map(
    (profiles ?? []).map((profile) => [
      String(profile.user_id),
      { full_name: String(profile.full_name), email: String(profile.email), status: String(profile.status) },
    ])
  );

  return rows.map((row) => ({
    classStudentId: row.id,
    class_id: row.class_id,
    student_id: row.student_id,
    group_name: row.group_name,
    joined_at: row.joined_at,
    full_name: map.get(row.student_id)?.full_name ?? "Student",
    email: map.get(row.student_id)?.email ?? "",
    status: map.get(row.student_id)?.status ?? "ACTIVE",
  }));
}

export async function fetchStudentClassIds(supabase: SupabaseClient, studentId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("class_students")
    .select("class_id")
    .eq("student_id", studentId);
  if (error) throw new Error("Your classes could not be loaded.");
  return (data ?? []).map((row) => String(row.class_id));
}

export async function fetchSubjects(supabase: SupabaseClient) {
  const { data, error } = await supabase.from("subjects").select("*").order("name", { ascending: true });
  if (error) throw new Error("Subjects could not be loaded.");
  return ((data ?? []) as Array<{ id: string; name: string; code: string | null; description: string | null }>).map((row) => ({
    ...row,
    created_at: new Date().toISOString(),
  }));
}

export async function fetchTerms(supabase: SupabaseClient) {
  const { data, error } = await supabase.from("academic_terms").select("*").order("start_date", { ascending: false });
  if (error) throw new Error("Academic terms could not be loaded.");
  return (data ?? []) as Array<{
    id: string;
    name: string;
    year_label: string | null;
    start_date: string | null;
    end_date: string | null;
    is_current: boolean;
  }>;
}
