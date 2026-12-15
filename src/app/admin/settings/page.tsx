"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import AppShell, { useAppSession } from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import {
  Badge,
  ConfirmDialog,
  InlineAlert,
  LoadingCard,
  Modal,
  PageHeader,
  StatCard,
} from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatDate } from "@/lib/format";

type SettingsForm = {
  institution_name: string;
  tagline: string;
  timezone: string;
  meeting_reminders: boolean;
  public_registrations: boolean;
};

type AdminRow = { user_id: string; email: string; is_active: boolean; created_at: string };
type GoogleStatus = { configured: boolean; connected: boolean; google_email?: string | null; redirect_uri?: string; missing?: string[]; error?: string };

const defaults: SettingsForm = {
  institution_name: "Vidwan",
  tagline: "Think · Speak · Lead",
  timezone: "Asia/Kolkata",
  meeting_reminders: true,
  public_registrations: true,
};

export default function AdminSettingsPage() {
  const { userId } = useAppSession();
  const toast = useToast();
  const [tab, setTab] = useState<"institution" | "admins" | "integrations">("institution");

  const [settings, setSettings] = useState<SettingsForm>(defaults);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(false);
  const [adminsError, setAdminsError] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState("");
  const [removeTarget, setRemoveTarget] = useState<AdminRow | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const loadSettings = useCallback(async () => {
    setError("");
    try {
      const { data, error: loadError } = await getSupabaseClient().from("platform_settings").select("key, value");
      if (loadError) throw loadError;
      const map = new Map(((data ?? []) as Array<{ key: string; value: unknown }>).map((row) => [row.key, row.value]));
      setSettings({
        institution_name: typeof map.get("institution_name") === "string" ? (map.get("institution_name") as string) : defaults.institution_name,
        tagline: typeof map.get("tagline") === "string" ? (map.get("tagline") as string) : defaults.tagline,
        timezone: typeof map.get("timezone") === "string" ? (map.get("timezone") as string) : defaults.timezone,
        meeting_reminders: map.get("meeting_reminders") !== false,
        public_registrations: map.get("public_registrations") !== false,
      });
    } catch {
      setError("Settings could not be loaded. Make sure the database upgrade has been applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAdmins = useCallback(async () => {
    setAdminsLoading(true);
    setAdminsError("");
    try {
      const response = await fetch("/api/admin/admins");
      const result = (await response.json().catch(() => ({}))) as { admins?: AdminRow[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Administrators could not be loaded.");
      setAdmins(result.admins ?? []);
    } catch (adminError) {
      setAdminsError(adminError instanceof Error ? adminError.message : "Administrators could not be loaded.");
    } finally {
      setAdminsLoading(false);
    }
  }, []);

  const loadGoogle = useCallback(async () => {
    setGoogleLoading(true);
    try {
      const response = await fetch("/api/google/status");
      const result = (await response.json().catch(() => ({}))) as GoogleStatus;
      if (!response.ok) throw new Error(result.error || "Google status could not be checked.");
      setGoogle(result);
    } catch (googleError) {
      setGoogle({ configured: false, connected: false, error: googleError instanceof Error ? googleError.message : "Google status could not be checked." });
    } finally {
      setGoogleLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadSettings);
    void Promise.resolve().then(loadAdmins);
    void Promise.resolve().then(loadGoogle);
  }, [loadSettings, loadAdmins, loadGoogle]);

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (!settings.institution_name.trim()) {
      setFormError("The institution name cannot be empty.");
      return;
    }
    setSaving(true);
    try {
      const supabase = getSupabaseClient();
      const rows = [
        { key: "institution_name", value: JSON.stringify(settings.institution_name.trim()), updated_by: userId },
        { key: "tagline", value: JSON.stringify(settings.tagline.trim()), updated_by: userId },
        { key: "timezone", value: JSON.stringify(settings.timezone), updated_by: userId },
        { key: "meeting_reminders", value: JSON.stringify(settings.meeting_reminders), updated_by: userId },
        { key: "public_registrations", value: JSON.stringify(settings.public_registrations), updated_by: userId },
      ];
      const { error: upsertError } = await supabase.from("platform_settings").upsert(rows, { onConflict: "key" });
      if (upsertError) throw upsertError;
      toast.push("Platform settings saved.");
      await loadSettings();
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : "Settings could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const addAdmin = async () => {
    setAddError("");
    if (!newAdminEmail.trim()) {
      setAddError("Enter the email address of an existing account.");
      return;
    }
    setAddBusy(true);
    try {
      const response = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newAdminEmail.trim().toLowerCase() }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Administrator access could not be granted.");
      toast.push(`${newAdminEmail.trim().toLowerCase()} is now an administrator.`);
      setAddOpen(false);
      setNewAdminEmail("");
      await loadAdmins();
    } catch (addErr) {
      setAddError(addErr instanceof Error ? addErr.message : "Administrator access could not be granted.");
    } finally {
      setAddBusy(false);
    }
  };

  const removeAdmin = async () => {
    if (!removeTarget) return;
    setRemoveBusy(true);
    try {
      const response = await fetch(`/api/admin/admins?user_id=${encodeURIComponent(removeTarget.user_id)}`, { method: "DELETE" });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Administrator access could not be removed.");
      toast.push(`Administrator access removed for ${removeTarget.email}.`);
      setRemoveTarget(null);
      await loadAdmins();
    } catch (removeErr) {
      toast.push(removeErr instanceof Error ? removeErr.message : "Administrator access could not be removed.", "error");
    } finally {
      setRemoveBusy(false);
    }
  };

  return (
    <AppShell role="admin">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Platform"
          title="Settings"
          description="Institution identity, administrator access, roles and integrations."
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-1 sm:w-fit">
          {(["institution", "admins", "integrations"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setTab(option)}
              className={`flex-1 rounded-lg px-4 py-1.5 text-xs font-medium capitalize transition sm:flex-none ${tab === option ? "bg-white/[0.09] text-white" : "text-[var(--app-muted)] hover:text-white"}`}
            >
              {option === "institution" ? "Institution" : option === "admins" ? "Administrators" : "Integrations"}
            </button>
          ))}
        </div>

        {tab === "institution" && (
          loading ? (
            <LoadingCard lines={5} />
          ) : (
            <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
              <section className="app-card p-5 sm:p-6">
                <h2 className="app-section-title">Institution profile</h2>
                <p className="mt-1 text-xs text-[var(--app-muted)]">Used across the platform for identity and scheduling defaults.</p>
                <form onSubmit={saveSettings} className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="set-name">Institution name *</label>
                    <input id="set-name" className="input" value={settings.institution_name} onChange={(event) => setSettings({ ...settings, institution_name: event.target.value })} required />
                  </div>
                  <div>
                    <label className="label" htmlFor="set-tagline">Tagline</label>
                    <input id="set-tagline" className="input" value={settings.tagline} onChange={(event) => setSettings({ ...settings, tagline: event.target.value })} />
                  </div>
                  <div>
                    <label className="label" htmlFor="set-tz">Timezone</label>
                    <select id="set-tz" className="select" value={settings.timezone} onChange={(event) => setSettings({ ...settings, timezone: event.target.value })}>
                      <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                      <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                      <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
                      <option value="Europe/London">Europe/London (GMT/BST)</option>
                      <option value="America/New_York">America/New_York (ET)</option>
                      <option value="UTC">UTC</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2 space-y-2">
                    <label className="flex items-start gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3">
                      <input type="checkbox" checked={settings.meeting_reminders} onChange={(event) => setSettings({ ...settings, meeting_reminders: event.target.checked })} className="mt-0.5 h-4 w-4 accent-[#7aa7ff]" />
                      <span>
                        <span className="block text-sm text-[var(--app-text)]">Meeting reminders</span>
                        <span className="mt-0.5 block text-[11px] text-[var(--app-faint)]">Allow teachers to send reminder notifications to students before online classes.</span>
                      </span>
                    </label>
                    <label className="flex items-start gap-3 rounded-xl border border-[var(--app-line)] bg-white/[0.02] px-3.5 py-3">
                      <input type="checkbox" checked={settings.public_registrations} onChange={(event) => setSettings({ ...settings, public_registrations: event.target.checked })} className="mt-0.5 h-4 w-4 accent-[#7aa7ff]" />
                      <span>
                        <span className="block text-sm text-[var(--app-text)]">Public registration page</span>
                        <span className="mt-0.5 block text-[11px] text-[var(--app-faint)]">Keep the public student sign-up / registration form available. New registrations still need staff approval.</span>
                      </span>
                    </label>
                  </div>
                  {formError && <div className="sm:col-span-2"><InlineAlert tone="error">{formError}</InlineAlert></div>}
                  <div className="flex justify-end border-t border-[var(--app-line)] pt-4 sm:col-span-2">
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                      <Icon name="check" size={15} /> {saving ? "Saving…" : "Save settings"}
                    </button>
                  </div>
                </form>
              </section>

              <aside className="space-y-4">
                <section className="app-card p-5">
                  <h2 className="app-section-title">Roles &amp; permissions</h2>
                  <div className="mt-4 space-y-3 text-xs leading-5 text-[var(--app-muted)]">
                    <div>
                      <p className="font-medium text-[var(--app-text)]">Administrator</p>
                      <p>Full control: students, teachers, classes, academics, settings, reports and audit logs.</p>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--app-text)]">Teacher</p>
                      <p>Manages own classes, rosters, materials, assignments, attendance, timetable, Google Meet and messages. Individual permissions can be changed per teacher.</p>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--app-text)]">Student</p>
                      <p>Sees only assigned classes, receives materials and announcements, submits assignments and joins class meetings.</p>
                    </div>
                  </div>
                </section>
                <section className="app-card p-5">
                  <h2 className="app-section-title">Where things are managed</h2>
                  <ul className="mt-3 space-y-2 text-xs text-[var(--app-muted)]">
                    <li>· Student accounts → <span className="text-[var(--app-text)]">Students</span></li>
                    <li>· Teacher accounts &amp; permissions → <span className="text-[var(--app-text)]">Teachers</span></li>
                    <li>· Classes, rosters &amp; subjects → <span className="text-[var(--app-text)]">Classes</span> and <span className="text-[var(--app-text)]">Academics</span></li>
                    <li>· Meetings, announcements → their own pages</li>
                  </ul>
                </section>
              </aside>
            </div>
          )
        )}

        {tab === "admins" && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard label="Administrators" value={admins.length} hint="Active and inactive accounts with admin access" icon="shield" tone="accent" />
              <StatCard label="Active administrators" value={admins.filter((item) => item.is_active).length} icon="checkCircle" tone="success" />
            </div>
            <section className="app-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-line)] p-4 sm:p-5">
                <div>
                  <h2 className="app-section-title">Administrator access</h2>
                  <p className="mt-1 text-xs text-[var(--app-muted)]">Grant admin access to an existing Vidwan account by email, or remove it. At least one active admin is always kept.</p>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => { setNewAdminEmail(""); setAddError(""); setAddOpen(true); }}>
                  <Icon name="plus" size={14} /> Grant access
                </button>
              </div>
              {adminsError && <div className="p-4"><InlineAlert tone="error">{adminsError}</InlineAlert></div>}
              {adminsLoading ? (
                <div className="p-5"><LoadingCard lines={2} /></div>
              ) : admins.length === 0 ? (
                <p className="p-8 text-center text-sm text-[var(--app-muted)]">No administrator profiles found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Status</th>
                        <th>Admin since</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {admins.map((admin) => (
                        <tr key={admin.user_id}>
                          <td className="font-medium text-[var(--app-text)]">
                            {admin.email || "Unknown email"}{admin.user_id === userId && <span className="ml-2 text-[11px] text-[var(--app-faint)]">(you)</span>}
                          </td>
                          <td><Badge tone={admin.is_active ? "success" : "neutral"}>{admin.is_active ? "Active" : "Inactive"}</Badge></td>
                          <td className="text-xs text-[var(--app-muted)]">{formatDate(admin.created_at)}</td>
                          <td className="text-right">
                            <button type="button" className="btn btn-ghost btn-sm !text-red-300 hover:!bg-red-400/10" disabled={admin.user_id === userId} onClick={() => setRemoveTarget(admin)}>
                              Remove access
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "integrations" && (
          <div className="space-y-5">
            <section className="app-card p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-[#9dc0ff]">
                    <Icon name="video" size={20} />
                  </span>
                  <div>
                    <h2 className="app-section-title">Google Meet</h2>
                    <p className="mt-1 text-xs text-[var(--app-muted)]">Real Google OAuth 2.0 and Google Calendar API integration. Teachers connect their own Google account, and Vidwan creates Google Meet links on their calendar.</p>
                  </div>
                </div>
                {googleLoading ? (
                  <Badge>Checking…</Badge>
                ) : google?.configured ? (
                  <Badge tone="success">Configured</Badge>
                ) : (
                  <Badge tone="warning">Setup needed</Badge>
                )}
              </div>

              {google?.error && <div className="mt-4"><InlineAlert tone="error">{google.error}</InlineAlert></div>}

              {!googleLoading && google && (
                <div className="mt-5 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                    <p className="label">Server configuration</p>
                    {google.configured ? (
                      <div className="space-y-2 text-sm text-[var(--app-muted)]">
                        <p className="flex items-center gap-2 text-emerald-200"><Icon name="checkCircle" size={15} /> OAuth client credentials detected on the server.</p>
                        {google.redirect_uri && (
                          <p className="break-all text-xs">Authorised redirect URI: <span className="text-[var(--app-text)]">{google.redirect_uri}</span></p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3 text-sm text-[var(--app-muted)]">
                        <p className="flex items-start gap-2 text-amber-200"><Icon name="alert" size={15} className="mt-0.5 shrink-0" /> Google credentials are not set on the server yet.</p>
                        <p className="text-xs leading-5">
                          Add <code className="text-[var(--app-text)]">GOOGLE_CLIENT_ID</code> and <code className="text-[var(--app-text)]">GOOGLE_CLIENT_SECRET</code> to the deployment environment (and <code className="text-[var(--app-text)]">GOOGLE_REDIRECT_URI</code> if the callback URL differs). Until then the Connect button is disabled and no meeting links are created.
                        </p>
                        {google.missing && google.missing.length > 0 && (
                          <p className="text-xs text-[var(--app-faint)]">Missing: {google.missing.join(", ")}</p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                    <p className="label">Your connection</p>
                    {google.connected ? (
                      <p className="flex items-center gap-2 text-sm text-emerald-200"><Icon name="checkCircle" size={15} /> Connected{google.google_email ? ` as ${google.google_email}` : ""}.</p>
                    ) : (
                      <p className="text-sm leading-6 text-[var(--app-muted)]">Not connected yet. Open <span className="text-[var(--app-text)]">Meetings</span> in your workspace and select “Connect Google account” to authorise Vidwan.</p>
                    )}
                    <p className="mt-3 text-[11px] leading-4 text-[var(--app-faint)]">Tokens are stored encrypted on the server only. Access is limited to Calendar events created by Vidwan.</p>
                  </div>
                </div>
              )}

              <div className="mt-5 rounded-xl border border-[var(--app-line)] bg-white/[0.02] p-4">
                <p className="label">Setup checklist (Google Cloud Console)</p>
                <ol className="space-y-2 text-xs leading-5 text-[var(--app-muted)]">
                  <li><span className="text-[var(--app-text)]">1.</span> Create or open a project at Google Cloud Console and enable the <span className="text-[var(--app-text)]">Google Calendar API</span>.</li>
                  <li><span className="text-[var(--app-text)]">2.</span> Configure the OAuth consent screen (External is fine for a small institution; add teacher emails as test users while in testing mode).</li>
                  <li><span className="text-[var(--app-text)]">3.</span> Create an OAuth 2.0 Client ID of type <span className="text-[var(--app-text)]">Web application</span>.</li>
                  <li><span className="text-[var(--app-text)]">4.</span> Add the authorised redirect URI shown above: <span className="break-all text-[var(--app-text)]">{google?.redirect_uri || "https://your-domain/api/google/callback"}</span>.</li>
                  <li><span className="text-[var(--app-text)]">5.</span> Add <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, <code>GOOGLE_REDIRECT_URI</code> and (recommended) <code>VIDWAN_TOKEN_KEY</code> to your Vercel environment variables, then redeploy.</li>
                </ol>
              </div>
            </section>
          </div>
        )}
      </div>

      <Modal
        open={addOpen}
        onClose={addBusy ? () => {} : () => setAddOpen(false)}
        title="Grant administrator access"
        description="Enter the email of an existing Vidwan account (teacher or student). They will keep their current workspace too."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAddOpen(false)} disabled={addBusy}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => void addAdmin()} disabled={addBusy}>{addBusy ? "Granting…" : "Grant access"}</button>
          </>
        }
      >
        <label className="label" htmlFor="admin-email">Account email</label>
        <input id="admin-email" type="email" className="input" value={newAdminEmail} onChange={(event) => setNewAdminEmail(event.target.value)} placeholder="name@example.com" />
        {addError && <div className="mt-3"><InlineAlert tone="error">{addError}</InlineAlert></div>}
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove administrator access?"
        text={removeTarget ? `${removeTarget.email} will lose access to this admin workspace. Their teacher or student account is not deleted.` : ""}
        confirmLabel="Remove access"
        busy={removeBusy}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => void removeAdmin()}
      />
    </AppShell>
  );
}
