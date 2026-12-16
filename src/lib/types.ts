export type Role = "admin" | "teacher" | "student";

export type Subject = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  created_at: string;
};

export type AcademicTerm = {
  id: string;
  name: string;
  year_label: string | null;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
  created_at: string;
};

export type ClassRow = {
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
  subjects?: { name: string } | null;
  class_students?: { count: number }[];
};

export type ClassStudent = {
  id: string;
  class_id: string;
  student_id: string;
  group_name: string | null;
  joined_at: string;
};

export type Assignment = {
  id: string;
  class_id: string;
  created_by: string | null;
  title: string;
  description: string;
  instructions: string;
  type: "ASSIGNMENT" | "QUIZ" | "TEST";
  due_at: string | null;
  max_marks: number | null;
  allow_resubmit: boolean;
  reference_url: string | null;
  quiz_questions: QuizQuestion[];
  status: "DRAFT" | "PUBLISHED";
  created_at: string;
  updated_at: string;
};

export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correct: number;
  marks: number;
};

export type Submission = {
  id: string;
  assignment_id: string;
  student_id: string;
  content: string | null;
  answers: number[] | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  status: "SUBMITTED" | "GRADED" | "RETURNED";
  marks: number | null;
  feedback: string | null;
  submitted_at: string;
  updated_at: string;
  graded_at: string | null;
  graded_by: string | null;
};

export type Resource = {
  id: string;
  class_id: string;
  created_by: string | null;
  title: string;
  description: string;
  type: "PDF" | "SLIDES" | "DOCUMENT" | "IMAGE" | "LINK" | "NOTE";
  subject: string | null;
  chapter: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  external_url: string | null;
  publish_at: string;
  created_at: string;
  updated_at: string;
};

export type AttendanceRow = {
  id: string;
  class_id: string;
  student_id: string;
  date: string;
  status: "PRESENT" | "ABSENT" | "LATE";
  note: string | null;
  marked_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TimetableSlot = {
  id: string;
  class_id: string | null;
  teacher_id: string;
  title: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  location: string | null;
  meeting_link: string | null;
  created_at: string;
};

export type Meeting = {
  id: string;
  title: string;
  description: string;
  date: string;
  start_time: string;
  end_time: string | null;
  meeting_type: "CLASS" | "MUN TRAINING" | "WORKSHOP" | "MOCK MUN" | "DEBATE" | "OTHER";
  location: string;
  meeting_link: string | null;
  status: "UPCOMING" | "COMPLETED" | "CANCELLED";
  created_by: string;
  created_at: string;
  updated_at?: string;
  class_id: string | null;
  duration_minutes: number;
  google_event_id: string | null;
  calendar_link: string | null;
};

export type Announcement = {
  id: string;
  title: string;
  message: string;
  link: string | null;
  is_published: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  class_id: string | null;
  publish_at: string;
};

export type Conversation = {
  id: string;
  class_id: string | null;
  teacher_id: string;
  student_id: string;
  subject: string;
  created_at: string;
  updated_at: string;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  title: string;
  body: string | null;
  link: string | null;
  type: string;
  read_at: string | null;
  created_at: string;
};

export type StudentProfile = {
  id?: string;
  user_id: string;
  full_name: string;
  email: string;
  age: number | null;
  mun_experience: string | null;
  debate_experience: string | null;
  goals: string | null;
  status: string;
  created_at?: string;
  permissions?: { can_submit_assignments?: boolean; can_view_resources?: boolean };
};

export type TeacherInboxItem = {
  id: string;
  created_by: string | null;
  recipient_id: string | null;
  type: "NOTE" | "PDF" | "MESSAGE" | "TASK";
  title: string;
  body: string;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  due_at: string | null;
  publish_at: string;
  notified_at: string | null;
  emailed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TeacherInboxStatus = {
  item_id: string;
  teacher_id: string;
  read_at: string | null;
  completed_at: string | null;
  reminder_sent_at?: string | null;
};

export type TeacherInboxReply = {
  id: string;
  item_id: string;
  author_id: string;
  author_role: "admin" | "teacher";
  body: string;
  created_at: string;
};

export type TeacherInboxTemplate = {
  id: string;
  created_by: string | null;
  name: string;
  type: "NOTE" | "PDF" | "MESSAGE" | "TASK";
  title: string;
  body: string;
  created_at: string;
};

export type TeacherProfile = {
  id?: string;
  user_id: string;
  email: string;
  name: string;
  is_teacher: boolean;
  status: string;
  created_at?: string;
  subjects?: string[];
  permissions?: Record<string, boolean>;
};
