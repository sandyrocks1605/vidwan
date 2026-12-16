import Link from "next/link";

const workspaces = [
  {
    number: "01",
    label: "Teaching team",
    title: "Teacher portal",
    description: "Meetings, students, announcements and the teacher workspace.",
    href: "/teacher/login",
    action: "Open workspace",
    tone: "blue",
  },
  {
    number: "02",
    label: "Owner access",
    title: "Owner workspace",
    description: "Students, teachers and the running of the Vidwan platform.",
    href: "/admin/login",
    action: "Open workspace",
    tone: "coral",
  },
];

const toneClasses: Record<string, string> = {
  blue: "bg-[#0061FF] text-white",
  coral: "bg-[#FF8C69] text-[#1E1919]",
};

export default function StaffAccessPage() {
  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-[#F7F5F2] text-[#1E1919]">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-[1180px] flex-col px-5 sm:px-10">
        <header className="flex h-20 shrink-0 items-center justify-between gap-6 border-b border-[#E2DDD7]">
          <Link
            href="/"
            aria-label="Vidwan home"
            className="inline-flex items-center gap-2.5 text-[23px] font-extrabold tracking-[-0.045em] text-[#1E1919]"
          >
            <span
              aria-hidden="true"
              className="grid h-8 w-8 place-items-center rounded-[10px] bg-[#0061FF] text-[16px] font-extrabold leading-none text-white"
            >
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

        <div className="grid flex-1 content-center gap-12 py-14 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-20">
          <div>
            <p className="inline-flex items-center gap-2.5 text-[12px] font-bold uppercase tracking-[0.12em] text-[#0050D2]">
              <span aria-hidden="true" className="h-0.5 w-7 rounded-full bg-[#0061FF]" />
              Restricted access
            </p>

            <h1 className="mt-6 text-[clamp(2.8rem,6vw,4rem)] font-extrabold leading-[0.96] tracking-[-0.055em]">
              Staff
              <span className="block text-[#0061FF]">access.</span>
            </h1>

            <p className="mt-6 max-w-[36ch] text-[17px] leading-[1.65] text-[#5A5551]">
              Select the Vidwan workspace you are authorised to enter.
            </p>

            <p className="mt-10 max-w-[34ch] text-[12px] font-semibold uppercase leading-[1.9] tracking-[0.1em] text-[#8A837D]">
              Access is controlled by Vidwan authorisation
            </p>
          </div>

          <div className="grid gap-5">
            {workspaces.map((workspace) => (
              <Link
                key={workspace.number}
                href={workspace.href}
                className="group flex flex-col gap-5 rounded-[28px] border border-[#E2DDD7] bg-white p-7 no-underline shadow-[0_18px_50px_rgba(30,25,25,0.05)] transition duration-200 hover:-translate-y-1 hover:border-[#1E1919] hover:shadow-[0_24px_60px_rgba(30,25,25,0.1)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0061FF] sm:flex-row sm:items-start sm:gap-7 sm:p-8"
              >
                <span
                  aria-hidden="true"
                  className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-[16px] font-extrabold tracking-[0.04em] ${toneClasses[workspace.tone]}`}
                >
                  {workspace.number}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#8A837D]">
                    {workspace.label}
                  </span>
                  <span className="mt-2 block text-[1.7rem] font-extrabold leading-tight tracking-[-0.045em] text-[#1E1919] sm:text-[1.95rem]">
                    {workspace.title}
                  </span>
                  <span className="mt-2 block max-w-[40ch] text-[15.5px] leading-[1.65] text-[#5A5551]">
                    {workspace.description}
                  </span>
                  <span className="mt-5 inline-flex items-center gap-2 border-b border-[#1E1919]/25 pb-1 text-[14px] font-semibold text-[#1E1919] transition group-hover:border-[#0061FF] group-hover:text-[#0050D2]">
                    {workspace.action}
                    <span aria-hidden="true" className="transition group-hover:translate-x-1">
                      →
                    </span>
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E2DDD7] py-5 text-[12px] font-semibold uppercase tracking-[0.1em] text-[#8A837D]">
          <span>Think · Speak · Lead</span>
          <span>Vidwan · Staff</span>
        </footer>
      </div>
    </main>
  );
}
