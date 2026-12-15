import AppShell from "@/components/app/AppShell";
import PerformanceView from "@/components/features/PerformanceView";

export default function TeacherPerformancePage() {
  return (
    <AppShell role="teacher">
      <PerformanceView />
    </AppShell>
  );
}
