import AppShell from "@/components/app/AppShell";
import ClassesView from "@/components/features/ClassesView";

export default function AdminClassesPage() {
  return (
    <AppShell role="admin">
      <ClassesView isAdmin />
    </AppShell>
  );
}
