import AppShell from "@/components/app/AppShell";
import MeetingsView from "@/components/features/MeetingsView";

export default function TeacherMeetingsPage() {
  return (
    <AppShell role="teacher">
      <MeetingsView />
    </AppShell>
  );
}
