import { NextResponse } from "next/server";
import { Resend } from "resend";
import { resolveStaff } from "@/lib/auth-server";
import { getSupabaseAdmin } from "@/lib/supabase/server";

type InboxItemRow = {
  id: string;
  type: "NOTE" | "PDF" | "MESSAGE" | "TASK";
  title: string;
  body: string;
  due_at: string | null;
  recipient_id: string | null;
  publish_at: string;
  notified_at: string | null;
  emailed_at: string | null;
};

type TeacherRow = { user_id: string; email: string; name: string; status: string };
type StatusRow = { item_id: string; teacher_id: string; completed_at: string | null; reminder_sent_at: string | null };

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const typeLabel = (type: InboxItemRow["type"]) =>
  type === "TASK" ? "task" : type === "PDF" ? "PDF" : type === "NOTE" ? "note" : "message";

function emailHtml({
  title,
  body,
  dueAt,
  link,
  heading,
}: {
  title: string;
  body: string;
  dueAt?: string | null;
  link: string;
  heading: string;
}) {
  const due = dueAt
    ? `<p style="margin:16px 0 0;color:#f5c26b;font-size:14px">Due: ${escapeHtml(new Date(dueAt).toLocaleString("en-IN"))}</p>`
    : "";
  return `
    <div style="margin:0;background:#071321;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#f8fbff">
      <div style="max-width:600px;margin:0 auto;border:1px solid #21476f;border-radius:20px;background:#0a1b2e;padding:32px">
        <p style="margin:0;color:#78b8ff;font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase">VIDWAN</p>
        <h1 style="margin:16px 0 8px;font-size:24px;line-height:1.2;color:#ffffff">${escapeHtml(heading)}</h1>
        <p style="margin:0 0 16px;font-size:17px;font-weight:600;color:#ffffff">${escapeHtml(title)}</p>
        ${body ? `<p style="margin:0;white-space:pre-wrap;color:#d8e7f5;font-size:15px;line-height:1.6">${escapeHtml(body)}</p>` : ""}
        ${due}
        <p style="margin:24px 0 0">
          <a href="${escapeHtml(link)}" style="display:inline-block;background:#e9f1ff;color:#0b1628;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:10px">Open Vidwan</a>
        </p>
      </div>
    </div>
  `;
}

async function isAuthorized(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authorization = request.headers.get("Authorization") ?? "";
  if (cronSecret && authorization === `Bearer ${cronSecret}`) return true;

  // Vercel Cron sends x-vercel-cron with the vercel-cron user agent.
  const userAgent = (request.headers.get("user-agent") ?? "").toLowerCase();
  if (request.headers.get("x-vercel-cron") && userAgent.includes("vercel-cron")) return true;

  const staff = await resolveStaff(request);
  if (staff.error) return false;
  return staff.role === "admin";
}

async function handle(request: Request) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: "You don't have access to this action." }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });
  }

  const { data: dispatched, error: dispatchError } = await admin.rpc("dispatch_due_teacher_inbox");
  if (dispatchError) {
    console.error("Dispatch due teacher inbox failed:", dispatchError.message);
    return NextResponse.json({ error: "Scheduled inbox items could not be dispatched." }, { status: 500 });
  }

  // Publish scheduled materials and announcements that are now due.
  const { data: published, error: publicationError } = await admin.rpc("dispatch_due_publications");
  if (publicationError) {
    console.error("Dispatch due publications failed:", publicationError.message);
  }
  const publishedCount = publicationError ? 0 : (published ?? 0);

  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !fromEmail) {
    return NextResponse.json({
      success: true,
      dispatched: dispatched ?? 0,
      published: publishedCount,
      emailed: 0,
      reminders: 0,
      skipped: "email_not_configured",
    });
  }

  const resend = new Resend(apiKey);
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
  const link = `${siteUrl}/teacher/inbox`;
  const nowIso = new Date().toISOString();

  const { data: teacherData } = await admin
    .from("teacher_profiles")
    .select("user_id, email, name, status")
    .eq("is_teacher", true)
    .eq("status", "ACTIVE");
  const teachers = (teacherData ?? []) as TeacherRow[];
  const teacherById = new Map(teachers.map((teacher) => [teacher.user_id, teacher]));
  const allTeacherEmails = teachers.map((teacher) => teacher.email).filter(Boolean);

  const { data: itemData } = await admin
    .from("teacher_inbox_items")
    .select("id, type, title, body, due_at, recipient_id, publish_at, notified_at, emailed_at")
    .not("notified_at", "is", null)
    .is("emailed_at", null)
    .lte("publish_at", nowIso);
  const items = (itemData ?? []) as InboxItemRow[];

  let emailed = 0;
  for (const item of items) {
    const recipients = item.recipient_id
      ? [teacherById.get(item.recipient_id)?.email].filter((value): value is string => Boolean(value))
      : allTeacherEmails;
    if (recipients.length === 0) continue;

    try {
      const { error } = await resend.emails.send({
        from: fromEmail,
        to: recipients,
        subject: `Vidwan ${typeLabel(item.type)} from admin: ${item.title}`,
        html: emailHtml({
          heading: `New ${typeLabel(item.type)} from the administrator`,
          title: item.title,
          body: item.body,
          dueAt: item.type === "TASK" ? item.due_at : null,
          link,
        }),
      });
      if (error) {
        console.error("Teacher inbox email failed:", error.message);
        continue;
      }
      await admin.from("teacher_inbox_items").update({ emailed_at: new Date().toISOString() }).eq("id", item.id);
      emailed += 1;
    } catch (error) {
      console.error("Teacher inbox email error:", error);
    }
  }

  // Task deadline reminders: open tasks due within 24 hours, sent once per teacher.
  const soonIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { data: statusData } = await admin
    .from("teacher_inbox_status")
    .select("item_id, teacher_id, completed_at, reminder_sent_at")
    .is("completed_at", null)
    .is("reminder_sent_at", null);
  const openStatuses = (statusData ?? []) as StatusRow[];

  let reminders = 0;
  if (openStatuses.length > 0) {
    const itemIds = Array.from(new Set(openStatuses.map((row) => row.item_id)));
    const { data: taskData } = await admin
      .from("teacher_inbox_items")
      .select("id, type, title, body, due_at, recipient_id, publish_at, notified_at, emailed_at")
      .in("id", itemIds)
      .eq("type", "TASK")
      .not("due_at", "is", null)
      .not("notified_at", "is", null)
      .lte("due_at", soonIso);
    const taskMap = new Map(((taskData ?? []) as InboxItemRow[]).map((item) => [item.id, item]));

    for (const status of openStatuses) {
      const item = taskMap.get(status.item_id);
      if (!item) continue;
      const teacher = teacherById.get(status.teacher_id);
      if (!teacher?.email) continue;
      try {
        const { error } = await resend.emails.send({
          from: fromEmail,
          to: teacher.email,
          subject: `Vidwan task reminder: ${item.title}`,
          html: emailHtml({
            heading: "Task deadline reminder",
            title: item.title,
            body: item.body,
            dueAt: item.due_at,
            link,
          }),
        });
        if (error) {
          console.error("Task reminder email failed:", error.message);
          continue;
        }
        await admin
          .from("teacher_inbox_status")
          .update({ reminder_sent_at: new Date().toISOString() })
          .eq("item_id", status.item_id)
          .eq("teacher_id", status.teacher_id);
        reminders += 1;
      } catch (error) {
        console.error("Task reminder email error:", error);
      }
    }
  }

  return NextResponse.json({
    success: true,
    dispatched: dispatched ?? 0,
    published: publishedCount,
    emailed,
    reminders,
  });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
