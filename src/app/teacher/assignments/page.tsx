import AppShell from "@/components/app/AppShell";
import AssignmentsView from "@/components/features/AssignmentsView";

export default function TeacherAssignmentsPage() {
  return (
    <AppShell role="teacher">
      <AssignmentsView />
    </AppShell>
  );
}
