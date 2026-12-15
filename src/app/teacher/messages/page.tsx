import AppShell from "@/components/app/AppShell";
import MessagesView from "@/components/features/MessagesView";

export default function TeacherMessagesPage() {
  return (
    <AppShell role="teacher">
      <MessagesView as="teacher" />
    </AppShell>
  );
}
