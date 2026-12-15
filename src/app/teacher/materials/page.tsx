import AppShell from "@/components/app/AppShell";
import MaterialsView from "@/components/features/MaterialsView";

export default function TeacherMaterialsPage() {
  return (
    <AppShell role="teacher">
      <MaterialsView />
    </AppShell>
  );
}
