"use client";

import { type FormEvent, useRef, useState } from "react";
import Link from "next/link";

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
  "mt-2.5 h-12 w-full rounded-xl border border-[#D6D0C9] bg-white px-4 text-[15px] text-[#1E1919] outline-none transition placeholder:text-[#9A938C] hover:border-[#B8B1A9] focus:border-[#0061FF] focus:ring-4 focus:ring-[#0061FF]/10";

const inputErrorClassName = "border-[#C8322B] focus:border-[#C8322B] focus:ring-[#C8322B]/10";

const labelClassName = "block text-[13px] font-semibold text-[#3B3632]";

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

function fieldClass(error?: string) {
  return `${inputClassName} ${error ? inputErrorClassName : ""}`;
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
      const notificationResponse = await fetch("/api/registration-notification", {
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
      });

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
    <main className="min-h-[100dvh] overflow-x-hidden bg-[#F7F5F2] text-[#1E1919] [color-scheme:light]">
      <div className="mx-auto w-full max-w-[1180px] px-5 pb-20 pt-5 sm:px-10 sm:pt-6">
        <header className="flex h-16 items-center justify-between gap-6 border-b border-[#E2DDD7]">
          <Link href="/" className="inline-flex items-center gap-2.5 text-[23px] font-extrabold tracking-[-0.045em] text-[#1E1919]" aria-label="Vidwan home">
            <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-[10px] bg-[#0061FF] text-[16px] font-extrabold leading-none text-white">
              V
            </span>
            Vidwan
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-full px-4 text-[14px] font-semibold text-[#3B3632] transition hover:bg-white hover:text-[#1E1919] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0061FF]"
          >
            ← Back to Vidwan
          </Link>
        </header>

        <div className="mt-12 grid gap-10 lg:mt-16 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-16">
          <div className="lg:sticky lg:top-10 lg:self-start">
            <p className="inline-flex items-center gap-2.5 text-[12px] font-bold uppercase tracking-[0.12em] text-[#0050D2]">
              <span aria-hidden="true" className="h-0.5 w-7 rounded-full bg-[#0061FF]" />
              Registration
            </p>

            <h1 className="mt-6 text-[clamp(2.8rem,6vw,4rem)] font-extrabold leading-[0.96] tracking-[-0.055em]">
              Your first MUN
              <span className="block text-[#0061FF]">starts here.</span>
            </h1>

            <p className="mt-6 max-w-[38ch] text-[17px] leading-[1.65] text-[#5A5551]">
              Tell us a little about yourself and we&apos;ll help you find the right starting point.
            </p>

            <ol className="mt-9 max-w-[36ch] overflow-hidden rounded-2xl border border-[#E2DDD7] bg-white">
              {[
                ["01", "Share the essentials"],
                ["02", "We suggest a track"],
                ["03", "Begin your first brief"],
              ].map(([number, label], index) => (
                <li
                  key={number}
                  className={`flex items-center gap-4 px-5 py-4 text-[15px] font-medium text-[#3B3632] ${
                    index < 2 ? "border-b border-[#E2DDD7]" : ""
                  }`}
                >
                  <span className="grid h-7 min-w-7 place-items-center rounded-full bg-[#DCE9FF] px-2 text-[11px] font-bold tracking-[0.06em] text-[#0050D2]">
                    {number}
                  </span>
                  {label}
                </li>
              ))}
            </ol>
          </div>

          <section aria-labelledby="registration-title">
            {isSubmitted ? (
              <div className="rounded-[28px] border border-[#E2DDD7] bg-white px-7 py-14 shadow-[0_20px_60px_rgba(30,25,25,0.06)] sm:px-12 sm:py-20">
                <span aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-[#0061FF] text-2xl font-bold text-white">
                  ✓
                </span>

                <p className="mt-7 text-[12px] font-bold uppercase tracking-[0.12em] text-[#0050D2]">
                  Registration received
                </p>

                <h2 className="mt-3 text-[clamp(2.2rem,4.5vw,3.2rem)] font-extrabold leading-[1] tracking-[-0.05em]">
                  You&apos;re in.
                </h2>

                <p className="mt-5 max-w-sm text-[16px] leading-[1.65] text-[#5A5551]">
                  Your journey starts now. We&apos;ve received your details and will be in touch
                  soon.
                </p>

                <div className="mt-9 flex flex-wrap gap-3">
                  <Link
                    href="/"
                    className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#0061FF] px-6 text-[15px] font-semibold text-white transition hover:bg-[#0050D2]"
                  >
                    Back to Vidwan
                  </Link>
                  <Link
                    href="/student/login"
                    className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#D6D0C9] px-6 text-[15px] font-semibold text-[#1E1919] transition hover:border-[#1E1919]"
                  >
                    Student sign in
                  </Link>
                </div>

                <div className="mt-12 border-t border-[#E2DDD7] pt-5 text-[12px] font-semibold uppercase tracking-[0.12em] text-[#8A837D]">
                  Think · Speak · Lead
                </div>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={handleSubmit}
                className="rounded-[28px] border border-[#E2DDD7] bg-white p-6 shadow-[0_20px_60px_rgba(30,25,25,0.06)] sm:p-9"
              >
                <div className="flex flex-col gap-3 border-b border-[#E2DDD7] pb-6 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#0050D2]">
                      About you
                    </p>
                    <h2
                      id="registration-title"
                      className="mt-2 text-[1.6rem] font-extrabold leading-[1.12] tracking-[-0.04em] sm:text-[1.85rem]"
                    >
                      Let&apos;s find your starting point.
                    </h2>
                  </div>

                  <p className="text-[12px] font-semibold text-[#8A837D]">* Required</p>
                </div>

                <div className="mt-7 grid gap-x-5 gap-y-5 sm:grid-cols-2">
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
                      className={fieldClass(errors.parentName)}
                    />
                    {errors.parentName && (
                      <span id="parent-name-error" className="mt-2 block text-[12.5px] text-[#B42318]">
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
                      className={fieldClass(errors.studentName)}
                    />
                    {errors.studentName && (
                      <span id="student-name-error" className="mt-2 block text-[12.5px] text-[#B42318]">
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
                      className={fieldClass(errors.age)}
                    />
                    {errors.age && (
                      <span id="age-error" className="mt-2 block text-[12.5px] text-[#B42318]">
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
                      className={fieldClass(errors.track)}
                    >
                      <option value="">Select a track</option>
                      <option value="beginner-mun">Beginner MUN</option>
                      <option value="intermediate-mun">Intermediate MUN</option>
                      <option value="advanced-mun">Advanced MUN</option>
                      <option value="mun-debate">MUN + Debate</option>
                      <option value="unsure">I&apos;m not sure yet</option>
                    </select>
                    {errors.track && (
                      <span id="track-error" className="mt-2 block text-[12.5px] text-[#B42318]">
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
                      className={fieldClass(errors.email)}
                    />
                    {errors.email && (
                      <span id="email-error" className="mt-2 block text-[12.5px] text-[#B42318]">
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
                      className={fieldClass(errors.phone)}
                    />
                    {errors.phone && (
                      <span id="phone-error" className="mt-2 block text-[12.5px] text-[#B42318]">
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
                      className={fieldClass(errors.experience)}
                    >
                      <option value="">Select experience</option>
                      <option value="none">None — this will be my first</option>
                      <option value="one-to-two">1–2 conferences</option>
                      <option value="three-to-five">3–5 conferences</option>
                      <option value="five-plus">5+ conferences</option>
                    </select>
                    {errors.experience && (
                      <span id="experience-error" className="mt-2 block text-[12.5px] text-[#B42318]">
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

                <div className="mt-8 flex flex-col gap-4 border-t border-[#E2DDD7] pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <p aria-live="polite" className="max-w-sm text-[13px] leading-6 text-[#5A5551]">
                    {submitError || "We'll use these details only to guide your Vidwan journey."}
                  </p>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#0061FF] px-7 text-[15px] font-semibold text-white transition hover:bg-[#0050D2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0061FF] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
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
    </main>
  );
}
