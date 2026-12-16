import AppShell from "@/components/app/AppShell";
import TeacherInboxView from "@/components/features/TeacherInboxView";

export default function TeacherInboxPage() {
  return (
    <AppShell role="teacher">
      <TeacherInboxView />
    </AppShell>
  );
}
