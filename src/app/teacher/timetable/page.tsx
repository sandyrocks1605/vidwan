import AppShell from "@/components/app/AppShell";
import TimetableView from "@/components/features/TimetableView";

export default function TeacherTimetablePage() {
  return (
    <AppShell role="teacher">
      <TimetableView />
    </AppShell>
  );
}
