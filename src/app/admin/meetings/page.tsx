import AppShell from "@/components/app/AppShell";
import MeetingsView from "@/components/features/MeetingsView";

export default function AdminMeetingsPage() {
  return (
    <AppShell role="admin">
      <MeetingsView />
    </AppShell>
  );
}
