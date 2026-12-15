import AppShell from "@/components/app/AppShell";
import AnnouncementsView from "@/components/features/AnnouncementsView";

export default function TeacherAnnouncementsPage() {
  return (
    <AppShell role="teacher">
      <AnnouncementsView />
    </AppShell>
  );
}
