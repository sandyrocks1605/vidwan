import AppShell from "@/components/app/AppShell";
import ClassesView from "@/components/features/ClassesView";

export default function TeacherClassesPage() {
  return (
    <AppShell role="teacher">
      <ClassesView />
    </AppShell>
  );
}
