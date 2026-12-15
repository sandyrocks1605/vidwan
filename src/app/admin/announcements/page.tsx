import AppShell from "@/components/app/AppShell";
import AnnouncementsView from "@/components/features/AnnouncementsView";

export default function AdminAnnouncementsPage() {
  return (
    <AppShell role="admin">
      <AnnouncementsView />
    </AppShell>
  );
}
