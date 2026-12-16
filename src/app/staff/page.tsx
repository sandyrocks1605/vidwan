import type { CSSProperties } from "react";
import Link from "next/link";

import PointerEffects from "@/components/PointerEffects";

const workspaces = [
  {
    number: "01",
    label: "Teaching team",
    title: "Teacher portal",
    description: "Meetings, students, announcements and the teacher workspace.",
    href: "/teacher/login",
    action: "Open workspace",
  },
  {
    number: "02",
    label: "Owner access",
    title: "Owner workspace",
    description: "Students, teachers and the running of the Vidwan platform.",
    href: "/admin/login",
    action: "Open workspace",
  },
];

export default function StaffAccessPage() {
  return (
    <main className="relative min-h-[100dvh] overflow-hidden bg-[#07111f] text-[#f4f7fc]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[600px]"
        style={{
          background:
            "radial-gradient(ellipse 50% 60% at 70% 0%, rgba(71,123,250,0.12), transparent 70%)",
        }}
      />

      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[1180px] flex-col px-6 sm:px-10">
        <header className="flex h-20 shrink-0 items-center justify-between gap-6 border-b border-white/[0.08]">
          <Link
            href="/"
            aria-label="Vidwan home"
            className="inline-flex items-center text-[12.5px] font-medium tracking-[0.38em]"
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

        <div className="grid flex-1 content-center gap-12 py-16 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-24">
          <div className="public-enter">
            <p className="flex items-center gap-3 font-mono text-[9.2px] uppercase tracking-[0.22em] text-[#91a2b8]">
              <span aria-hidden="true" className="h-px w-6 bg-[#477bfa]" />
              Restricted access
            </p>

            <h1 className="mt-7 text-[2.9rem] font-normal leading-[0.96] tracking-[-0.048em] sm:text-[3.6rem]">
              Staff
              <span className="block text-white/40">access.</span>
            </h1>

            <p className="mt-7 max-w-[36ch] text-[14.6px] leading-[1.75] text-[#91a2b8]">
              Select the Vidwan workspace you are authorised to enter.
            </p>

            <p className="mt-12 max-w-[32ch] font-mono text-[8.4px] uppercase leading-[1.9] tracking-[0.16em] text-[#91a2b8]/45">
              Access is controlled by Vidwan authorisation
            </p>
          </div>

          <div className="border-t border-white/[0.08]">
            {workspaces.map((workspace, index) => (
              <Link
                key={workspace.number}
                href={workspace.href}
                className="group public-enter grid grid-cols-[32px_1fr_auto] items-start gap-x-4 gap-y-3 border-b border-white/[0.08] py-7 text-inherit no-underline sm:grid-cols-[40px_1fr_auto] sm:gap-x-6 sm:py-8"
                style={{ "--enter-delay": `${160 + index * 90}ms` } as CSSProperties}
              >
                <span className="pt-1 font-mono text-[8.6px] tracking-[0.16em] text-[#91a2b8]/50 transition group-hover:text-[#477bfa]">
                  {workspace.number}
                </span>

                <span>
                  <span className="font-mono text-[8.2px] uppercase tracking-[0.18em] text-[#91a2b8]/55">
                    {workspace.label}
                  </span>
                  <span className="mt-2 block text-[1.5rem] font-normal leading-tight tracking-[-0.03em] sm:text-[1.75rem]">
                    {workspace.title}
                  </span>
                  <span className="mt-2 block max-w-[38ch] text-[13.4px] leading-[1.7] text-[#91a2b8]">
                    {workspace.description}
                  </span>
                  <span className="mt-5 inline-flex items-center gap-2 border-b border-white/[0.14] pb-1 text-[12.4px] text-white/80 transition group-hover:border-[#477bfa] group-hover:text-white">
                    {workspace.action}
                    <span aria-hidden="true" className="transition group-hover:translate-x-0.5">
                      →
                    </span>
                  </span>
                </span>

                <span
                  aria-hidden="true"
                  className="pt-1 text-sm text-[#91a2b8]/40 transition group-hover:translate-x-0.5 group-hover:text-[#477bfa]"
                >
                  ↗
                </span>
              </Link>
            ))}
          </div>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] py-5 font-mono text-[8.2px] uppercase tracking-[0.18em] text-[#91a2b8]/45">
          <span>Think · Speak · Lead</span>
          <span>Vidwan · Staff</span>
        </footer>
      </div>

      <PointerEffects />
    </main>
  );
}
