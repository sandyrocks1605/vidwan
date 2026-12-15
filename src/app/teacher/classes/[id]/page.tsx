import AppShell from "@/components/app/AppShell";
import ClassDetailView from "@/components/features/ClassDetailView";

export default function TeacherClassDetailPage() {
  return (
    <AppShell role="teacher">
      <ClassDetailView />
    </AppShell>
  );
}
