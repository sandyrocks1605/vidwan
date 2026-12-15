"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import AppShell, { useAppSession } from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { Badge, InlineAlert, LoadingCard, PageHeader } from "@/components/ui/ui";
import { Avatar } from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatDate } from "@/lib/format";
import type { StudentProfile } from "@/lib/types";

export default function StudentProfilePage() {
  const { userId, email } = useAppSession();
  const toast = useToast();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ full_name: "", age: "", mun_experience: "", debate_experience: "", goals: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const { data, error: loadError } = await getSupabaseClient()
        .from("student_profiles")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (loadError) throw loadError;
      const row = (data as StudentProfile | null) ?? null;
      setProfile(row);
      if (row) {
        setForm({
          full_name: row.full_name ?? "",
          age: row.age !== null && row.age !== undefined ? String(row.age) : "",
          mun_experience: row.mun_experience ?? "",
          debate_experience: row.debate_experience ?? "",
          goals: row.goals ?? "",
        });
      }
    } catch {
      setError("Your profile could not be loaded. Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (!form.full_name.trim()) {
      setFormError("Your name cannot be empty.");
      return;
    }
    setSaving(true);
    try {
      const { error: updateError } = await getSupabaseClient()
        .from("student_profiles")
        .update({
          full_name: form.full_name.trim(),
          age: form.age === "" ? null : Number(form.age),
          mun_experience: form.mun_experience.trim() || null,
          debate_experience: form.debate_experience.trim() || null,
          goals: form.goals.trim() || null,
        })
        .eq("user_id", userId);
      if (updateError) throw updateError;
      toast.push("Profile updated.");
      await load();
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : "Your profile could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Account"
          title="Profile"
          description="Keep your personal details up to date. Your teachers see this information to support your learning."
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        {loading ? (
          <LoadingCard lines={5} />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
            <aside className="app-card p-6">
              <div className="flex flex-col items-center text-center">
                <Avatar name={profile?.full_name ?? email} size="lg" />
                <h2 className="mt-3 text-lg font-semibold tracking-[-0.02em] text-[var(--app-text)]">{profile?.full_name ?? "Student"}</h2>
                <p className="mt-0.5 break-all text-xs text-[var(--app-muted)]">{profile?.email ?? email}</p>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  <Badge tone={profile?.status === "ACTIVE" ? "success" : "neutral"}>{profile?.status ?? "ACTIVE"}</Badge>
                  <Badge tone="info">Student</Badge>
                </div>
              </div>
              <dl className="mt-6 space-y-3 border-t border-[var(--app-line)] pt-5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--app-muted)]">Age</dt>
                  <dd className="text-[var(--app-text)]">{profile?.age ?? "—"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--app-muted)]">MUN experience</dt>
                  <dd className="text-right text-[var(--app-text)]">{profile?.mun_experience || "—"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--app-muted)]">Debate experience</dt>
                  <dd className="text-right text-[var(--app-text)]">{profile?.debate_experience || "—"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--app-muted)]">Member since</dt>
                  <dd className="text-[var(--app-text)]">{formatDate(profile?.created_at)}</dd>
                </div>
              </dl>
            </aside>

            <section className="app-card p-5 sm:p-6">
              <h2 className="app-section-title">Edit profile</h2>
              <p className="mt-1 text-xs text-[var(--app-muted)]">Your email address is managed by the institution and cannot be changed here.</p>
              <form onSubmit={save} className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="pf-name">Full name *</label>
                  <input id="pf-name" className="input" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} required />
                </div>
                <div>
                  <label className="label" htmlFor="pf-age">Age (6–21)</label>
                  <input id="pf-age" type="number" min={6} max={21} className="input" value={form.age} onChange={(event) => setForm({ ...form, age: event.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="pf-mun">MUN experience</label>
                  <input id="pf-mun" className="input" value={form.mun_experience} onChange={(event) => setForm({ ...form, mun_experience: event.target.value })} placeholder="Beginner, intermediate…" />
                </div>
                <div>
                  <label className="label" htmlFor="pf-debate">Debate experience</label>
                  <input id="pf-debate" className="input" value={form.debate_experience} onChange={(event) => setForm({ ...form, debate_experience: event.target.value })} placeholder="School debates, none…" />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="pf-goals">Goals</label>
                  <textarea id="pf-goals" rows={4} className="textarea" value={form.goals} onChange={(event) => setForm({ ...form, goals: event.target.value })} placeholder="What do you want to achieve in your classes?" />
                </div>
                {formError && <div className="sm:col-span-2"><InlineAlert tone="error">{formError}</InlineAlert></div>}
                <div className="flex justify-end border-t border-[var(--app-line)] pt-4 sm:col-span-2">
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    <Icon name="check" size={15} /> {saving ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
