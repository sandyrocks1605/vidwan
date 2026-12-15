import AppShell from "@/components/app/AppShell";
import AttendanceView from "@/components/features/AttendanceView";

export default function TeacherAttendancePage() {
  return (
    <AppShell role="teacher">
      <AttendanceView />
    </AppShell>
  );
}
