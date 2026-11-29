import Link from "next/link";

export default function NotFound() {
  return (
    <main className="relative grid min-h-[100dvh] place-items-center overflow-hidden bg-[#07111f] px-6 py-16 text-[#f4f7fc]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        style={{
          background:
            "radial-gradient(ellipse 50% 60% at 50% 0%, rgba(71,123,250,0.14), transparent 70%)",
        }}
      />

      <div className="relative flex w-full max-w-lg flex-col items-start">
        <span className="font-mono text-[10px] uppercase tracking-[0.32em] text-[#91a2b8]">
          Vidwan · Error 404
        </span>

        <h1 className="mt-8 text-4xl font-light leading-[1.02] tracking-[-0.045em] sm:text-6xl">
          This committee
          <span className="block text-white/40">doesn’t exist.</span>
        </h1>

        <p className="mt-6 max-w-sm text-sm leading-7 text-[#91a2b8]">
          The page you were looking for has moved, or was never tabled. Return to the floor and
          start again.
        </p>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-[5px] bg-[#f4f7fc] px-5 text-[13px] font-medium text-[#07111f] transition hover:bg-white"
          >
            Return to Vidwan
          </Link>
          <Link
            href="/register"
            className="inline-flex h-11 items-center justify-center rounded-[5px] border border-white/15 px-5 text-[13px] text-white/80 transition hover:border-white/25 hover:text-white"
          >
            Get started
          </Link>
        </div>

        <div className="mt-16 flex w-full items-center justify-between border-t border-white/[0.08] pt-4 font-mono text-[9px] uppercase tracking-[0.2em] text-[#91a2b8]/50">
          <span>Think · Speak · Lead</span>
          <span>404</span>
        </div>
      </div>
    </main>
  );
}
