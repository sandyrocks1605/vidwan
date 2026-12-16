"use client";

import { type CSSProperties, type FormEvent, useRef, useState } from "react";
import Link from "next/link";

import PointerEffects from "@/components/PointerEffects";
import { getSupabaseClient } from "@/lib/supabase/client";

type FormValues = {
  parentName: string;
  studentName: string;
  age: string;
  track: string;
  email: string;
  phone: string;
  experience: string;
  referral: string;
  additionalInfo: string;
};

type FormErrors = Partial<Record<keyof FormValues, string>>;

const initialValues: FormValues = {
  parentName: "",
  studentName: "",
  age: "",
  track: "",
  email: "",
  phone: "",
  experience: "",
  referral: "",
  additionalInfo: "",
};

const inputClassName =
  "mt-3 h-11 w-full rounded-[5px] border border-white/10 bg-[#07111f] px-3.5 text-[14px] text-[#f4f7fc] outline-none transition placeholder:text-white/25 hover:border-white/20 focus:border-[#477bfa]";

const labelClassName =
  "block font-mono text-[8.6px] font-normal uppercase tracking-[0.18em] text-[#91a2b8]";

function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  const age = Number(values.age);
  const phoneDigits = values.phone.replace(/\D/g, "");

  if (!values.parentName.trim()) {
    errors.parentName = "Please enter the parent or guardian's name.";
  }

  if (!values.studentName.trim()) {
    errors.studentName = "Please enter the student's name.";
  }

  if (!Number.isInteger(age) || age < 6 || age > 21) {
    errors.age = "Please enter an age between 6 and 21.";
  }

  if (!values.track) {
    errors.track = "Please select a preferred track.";
  }

  if (!/^\S+@\S+\.\S+$/.test(values.email)) {
    errors.email = "Please enter a valid email address.";
  }

  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    errors.phone = "Please enter a valid phone or WhatsApp number.";
  }

  if (!values.experience) {
    errors.experience = "Please share the student's MUN experience.";
  }

  return errors;
}

export default function RegisterPage() {
  const [form, setForm] = useState<FormValues>(initialValues);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const submissionLock = useRef(false);

  const updateField = (field: keyof FormValues, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setSubmitError("");

    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: undefined }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submissionLock.current) {
      return;
    }

    const nextErrors = validate(form);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    submissionLock.current = true;
    setIsSubmitting(true);
    setSubmitError("");

    let error: Error | null = null;

    try {
      const response = await getSupabaseClient().from("registrations").insert({
        parent_name: form.parentName.trim(),
        student_name: form.studentName.trim(),
        student_age: Number(form.age),
        preferred_track: form.track,
        email: form.email.trim(),
        phone: form.phone.trim(),
        prior_mun_experience: form.experience,
        heard_from: form.referral || null,
        additional_info: form.additionalInfo.trim() || null,
      });

      error = response.error;
    } catch {
      error = new Error("Supabase configuration is unavailable.");
    } finally {
      setIsSubmitting(false);
      submissionLock.current = false;
    }

    if (error) {
      setSubmitError(
        "We couldn't submit your registration. Please check your connection and try again."
      );
      return;
    }

    try {
      console.info("Registration notification request starting.");
      const notificationResponse = await fetch(
        "/api/registration-notification",
        {
          method: "POST",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            parentName: form.parentName.trim(),
            studentName: form.studentName.trim(),
            age: Number(form.age),
            track: form.track,
            email: form.email.trim(),
            phone: form.phone.trim(),
            experience: form.experience,
            referral: form.referral || null,
            additionalInfo: form.additionalInfo.trim() || null,
          }),
        }
      );

      if (!notificationResponse.ok) {
        console.error("Registration notification request failed.");
      }
    } catch {
      console.error("Registration notification request failed.");
    }

    setForm(initialValues);
    setIsSubmitted(true);
  };

  return (
    <main className="relative min-h-[100dvh] overflow-x-hidden bg-[#07111f] text-[#f4f7fc]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[620px]"
        style={{
          background:
            "radial-gradient(ellipse 50% 60% at 60% 0%, rgba(71,123,250,0.12), transparent 70%)",
        }}
      />

      <div className="relative mx-auto w-full max-w-[1180px] px-6 pb-20 pt-6 sm:px-10">
        <header className="flex h-16 items-center justify-between gap-6 border-b border-white/[0.08]">
          <Link
            href="/"
            aria-label="Vidwan home"
            className="inline-flex items-center text-[12.5px] font-medium tracking-[0.38em] text-[#f4f7fc]"
          >
            VIDWAN
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-mono text-[9px] uppercase tracking-[0.2em] text-[#91a2b8] transition hover:text-white"
          >
            ← Back to Vidwan
          </Link>
        </header>

        <div className="mt-14 grid gap-12 lg:mt-20 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-20">
          <div className="public-enter lg:sticky lg:top-16 lg:self-start">
            <p className="flex items-center gap-3 font-mono text-[9.2px] uppercase tracking-[0.22em] text-[#91a2b8]">
              <span aria-hidden="true" className="h-px w-6 bg-[#477bfa]" />
              Registration
            </p>

            <h1 className="mt-7 text-[2.9rem] font-normal leading-[0.96] tracking-[-0.048em] sm:text-[3.6rem]">
              Your first MUN
              <span className="block text-white/40">starts here.</span>
            </h1>

            <p className="mt-7 max-w-[38ch] text-[14.6px] leading-[1.75] text-[#91a2b8]">
              Tell us a little about yourself and we&apos;ll help you find the right starting point.
            </p>

            <ol className="mt-10 max-w-[34ch] border-t border-white/[0.08]">
              {[
                ["01", "Share the essentials"],
                ["02", "We suggest a track"],
                ["03", "Begin your first brief"],
              ].map(([number, label]) => (
                <li
                  key={number}
                  className="flex items-baseline gap-4 border-b border-white/[0.08] py-3.5 text-[13px] text-white/70"
                >
                  <span className="font-mono text-[8.4px] tracking-[0.14em] text-[#91a2b8]/60">
                    {number}
                  </span>
                  {label}
                </li>
              ))}
            </ol>
          </div>

          <section
            aria-labelledby="registration-title"
            className="public-enter"
            style={{ "--enter-delay": "120ms" } as CSSProperties}
          >
            {isSubmitted ? (
              <div className="rounded-[4px] border border-white/[0.08] bg-[#0b192b] px-7 py-16 sm:px-12 sm:py-24">
                <p className="flex items-center gap-3 font-mono text-[9.2px] uppercase tracking-[0.22em] text-[#91a2b8]">
                  <span aria-hidden="true" className="h-px w-6 bg-[#477bfa]" />
                  Registration received
                </p>

                <h2 className="mt-7 text-4xl font-normal tracking-[-0.045em] sm:text-5xl">
                  You&apos;re in.
                </h2>

                <p className="mt-6 max-w-sm text-[14.6px] leading-[1.75] text-white/75">
                  Your journey starts now. We&apos;ve received your details and will be in touch
                  soon.
                </p>

                <div className="mt-10 flex flex-wrap gap-3">
                  <Link
                    href="/"
                    className="inline-flex h-11 items-center justify-center rounded-[5px] bg-[#f4f7fc] px-5 text-[13px] font-medium text-[#07111f] transition hover:bg-white"
                  >
                    Back to Vidwan
                  </Link>
                  <Link
                    href="/student/login"
                    className="inline-flex h-11 items-center justify-center rounded-[5px] border border-white/15 px-5 text-[13px] text-white/80 transition hover:border-white/25 hover:text-white"
                  >
                    Student sign in
                  </Link>
                </div>

                <div className="mt-12 border-t border-white/[0.08] pt-4 font-mono text-[8.2px] uppercase tracking-[0.18em] text-[#91a2b8]/45">
                  Think · Speak · Lead
                </div>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={handleSubmit}
                className="rounded-[4px] border border-white/[0.08] bg-[#0b192b] p-6 sm:p-9"
              >
                <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="font-mono text-[8.6px] uppercase tracking-[0.2em] text-[#91a2b8]">
                      About you
                    </p>
                    <h2
                      id="registration-title"
                      className="mt-3 text-[1.45rem] font-normal leading-[1.15] tracking-[-0.03em] sm:text-[1.7rem]"
                    >
                      Let&apos;s find your starting point.
                    </h2>
                  </div>

                  <p className="font-mono text-[8.2px] uppercase tracking-[0.16em] text-[#91a2b8]/60">
                    * Required
                  </p>
                </div>

                <div className="mt-7 grid gap-x-5 gap-y-6 sm:grid-cols-2">
                  <label className="block">
                    <span className={labelClassName}>Parent / guardian name *</span>
                    <input
                      type="text"
                      autoComplete="name"
                      value={form.parentName}
                      onChange={(event) => updateField("parentName", event.target.value)}
                      aria-invalid={Boolean(errors.parentName)}
                      aria-describedby={errors.parentName ? "parent-name-error" : undefined}
                      placeholder="Enter your name"
                      className={`${inputClassName} ${errors.parentName ? "border-red-300/60" : ""}`}
                    />
                    {errors.parentName && (
                      <span id="parent-name-error" className="mt-2 block text-xs text-red-200">
                        {errors.parentName}
                      </span>
                    )}
                  </label>

                  <label className="block">
                    <span className={labelClassName}>Student name *</span>
                    <input
                      type="text"
                      autoComplete="name"
                      value={form.studentName}
                      onChange={(event) => updateField("studentName", event.target.value)}
                      aria-invalid={Boolean(errors.studentName)}
                      aria-describedby={errors.studentName ? "student-name-error" : undefined}
                      placeholder="Enter student's name"
                      className={`${inputClassName} ${errors.studentName ? "border-red-300/60" : ""}`}
                    />
                    {errors.studentName && (
                      <span id="student-name-error" className="mt-2 block text-xs text-red-200">
                        {errors.studentName}
                      </span>
                    )}
                  </label>

                  <label className="block">
                    <span className={labelClassName}>Student age *</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="6"
                      max="21"
                      value={form.age}
                      onChange={(event) => updateField("age", event.target.value)}
                      aria-invalid={Boolean(errors.age)}
                      aria-describedby={errors.age ? "age-error" : undefined}
                      placeholder="Age"
                      className={`${inputClassName} ${errors.age ? "border-red-300/60" : ""}`}
                    />
                    {errors.age && (
                      <span id="age-error" className="mt-2 block text-xs text-red-200">
                        {errors.age}
                      </span>
                    )}
                  </label>

                  <label className="block">
                    <span className={labelClassName}>Preferred track *</span>
                    <select
                      value={form.track}
                      onChange={(event) => updateField("track", event.target.value)}
                      aria-invalid={Boolean(errors.track)}
                      aria-describedby={errors.track ? "track-error" : undefined}
                      className={`${inputClassName} ${errors.track ? "border-red-300/60" : ""}`}
                    >
                      <option value="">Select a track</option>
                      <option value="beginner-mun">Beginner MUN</option>
                      <option value="intermediate-mun">Intermediate MUN</option>
                      <option value="advanced-mun">Advanced MUN</option>
                      <option value="mun-debate">MUN + Debate</option>
                      <option value="unsure">I&apos;m not sure yet</option>
                    </select>
                    {errors.track && (
                      <span id="track-error" className="mt-2 block text-xs text-red-200">
                        {errors.track}
                      </span>
                    )}
                  </label>

                  <label className="block">
                    <span className={labelClassName}>Email *</span>
                    <input
                      type="email"
                      autoComplete="email"
                      value={form.email}
                      onChange={(event) => updateField("email", event.target.value)}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? "email-error" : undefined}
                      placeholder="you@example.com"
                      className={`${inputClassName} ${errors.email ? "border-red-300/60" : ""}`}
                    />
                    {errors.email && (
                      <span id="email-error" className="mt-2 block text-xs text-red-200">
                        {errors.email}
                      </span>
                    )}
                  </label>

                  <label className="block">
                    <span className={labelClassName}>Phone / WhatsApp *</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(event) => updateField("phone", event.target.value)}
                      aria-invalid={Boolean(errors.phone)}
                      aria-describedby={errors.phone ? "phone-error" : undefined}
                      placeholder="+91 XXXXX XXXXX"
                      className={`${inputClassName} ${errors.phone ? "border-red-300/60" : ""}`}
                    />
                    {errors.phone && (
                      <span id="phone-error" className="mt-2 block text-xs text-red-200">
                        {errors.phone}
                      </span>
                    )}
                  </label>

                  <label className="block">
                    <span className={labelClassName}>Prior MUN experience *</span>
                    <select
                      value={form.experience}
                      onChange={(event) => updateField("experience", event.target.value)}
                      aria-invalid={Boolean(errors.experience)}
                      aria-describedby={errors.experience ? "experience-error" : undefined}
                      className={`${inputClassName} ${errors.experience ? "border-red-300/60" : ""}`}
                    >
                      <option value="">Select experience</option>
                      <option value="none">None — this will be my first</option>
                      <option value="one-to-two">1–2 conferences</option>
                      <option value="three-to-five">3–5 conferences</option>
                      <option value="five-plus">5+ conferences</option>
                    </select>
                    {errors.experience && (
                      <span id="experience-error" className="mt-2 block text-xs text-red-200">
                        {errors.experience}
                      </span>
                    )}
                  </label>

                  <label className="block">
                    <span className={labelClassName}>How did you hear about us?</span>
                    <select
                      value={form.referral}
                      onChange={(event) => updateField("referral", event.target.value)}
                      className={inputClassName}
                    >
                      <option value="">Select an option</option>
                      <option value="instagram">Instagram</option>
                      <option value="friend">Friend</option>
                      <option value="school">School</option>
                      <option value="whatsapp">WhatsApp</option>
                      <option value="google">Google</option>
                      <option value="other">Other</option>
                    </select>
                  </label>

                  <label className="block sm:col-span-2">
                    <span className={labelClassName}>Anything we should know?</span>
                    <textarea
                      rows={4}
                      value={form.additionalInfo}
                      onChange={(event) => updateField("additionalInfo", event.target.value)}
                      placeholder="Prior MUN experience, preferred session times, questions..."
                      className={`${inputClassName} h-auto resize-y py-3`}
                    />
                  </label>
                </div>

                <div className="mt-8 flex flex-col gap-4 border-t border-white/[0.08] pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <p aria-live="polite" className="max-w-sm text-[12.4px] leading-6 text-[#91a2b8]">
                    {submitError ||
                      "We'll use these details only to guide your Vidwan journey."}
                  </p>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-[5px] bg-[#f4f7fc] px-6 text-[13px] font-medium text-[#07111f] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {isSubmitting ? "Submitting…" : "Start my journey"}
                    {!isSubmitting && <span aria-hidden="true">→</span>}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>

      <PointerEffects />
    </main>
  );
}
