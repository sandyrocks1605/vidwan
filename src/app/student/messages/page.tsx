import AppShell from "@/components/app/AppShell";
import MessagesView from "@/components/features/MessagesView";

export default function StudentMessagesPage() {
  return (
    <AppShell role="student">
      <MessagesView as="student" />
    </AppShell>
  );
}
