import AppShell from "@/components/app/AppShell";
import StudentsView from "@/components/features/StudentsView";

export default function TeacherStudentsPage() {
  return (
    <AppShell role="teacher">
      <StudentsView />
    </AppShell>
  );
}
