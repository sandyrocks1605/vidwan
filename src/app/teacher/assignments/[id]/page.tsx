import AppShell from "@/components/app/AppShell";
import AssignmentDetailView from "@/components/features/AssignmentDetailView";

export default function TeacherAssignmentDetailPage() {
  return (
    <AppShell role="teacher">
      <AssignmentDetailView />
    </AppShell>
  );
}
