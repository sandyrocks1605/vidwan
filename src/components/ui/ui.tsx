"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/lib/ui";
import { cn, initials } from "@/lib/format";
import { ToastProvider } from "@/components/ui/Toast";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-[var(--app-line)] pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="app-eyebrow">{eyebrow}</p>}
        <h1 className="app-title mt-2">{title}</h1>
        {description && <p className="app-subtitle mt-2 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: string;
  tone?: "default" | "accent" | "success" | "warning" | "danger";
}) {
  const toneClass =
    tone === "accent"
      ? "text-[#9dc0ff]"
      : tone === "success"
        ? "text-emerald-300"
        : tone === "warning"
          ? "text-amber-300"
          : tone === "danger"
            ? "text-red-300"
            : "text-[var(--app-text)]";
  return (
    <div className="app-card app-card-hover p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--app-faint)]">{label}</p>
        {icon && (
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.04] text-[var(--app-muted)]">
            <Icon name={icon} size={16} />
          </span>
        )}
      </div>
      <p className={cn("mt-3 text-2xl font-semibold tracking-[-0.04em] sm:text-[1.75rem]", toneClass)}>{value}</p>
      {hint && <p className="mt-1.5 text-xs leading-5 text-[var(--app-muted)]">{hint}</p>}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "info" | "success" | "warning" | "danger";
  className?: string;
}) {
  return <span className={cn("badge", `badge-${tone}`, className)}>{children}</span>;
}

export function EmptyState({
  icon = "info",
  title,
  text,
  action,
}: {
  icon?: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--app-line-strong)] bg-white/[0.015] px-6 py-12 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--app-line)] bg-white/[0.03] text-[var(--app-muted)]">
        <Icon name={icon} size={20} />
      </span>
      <p className="mt-4 text-sm font-semibold text-[var(--app-text)]">{title}</p>
      {text && <p className="mt-1.5 max-w-md text-sm leading-6 text-[var(--app-muted)]">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-28 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusable =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusTimer = window.setTimeout(() => {
      const first = dialog?.querySelector<HTMLElement>(focusable);
      (first ?? dialog)?.focus();
    }, 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(focusable)).filter(
        (item) => item.offsetParent !== null
      );
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-[#02060e]/80 p-3 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "app-enter my-auto w-full rounded-2xl border border-[var(--app-line-strong)] bg-[#0d1526] shadow-[0_30px_100px_rgba(0,0,0,0.55)]",
          wide ? "max-w-3xl" : "max-w-lg"
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--app-line)] px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--app-text)]">{title}</h2>
            {description && <p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Close dialog">
            <Icon name="x" size={17} />
          </button>
        </div>
        <div className="max-h-[min(70dvh,720px)] overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--app-line)] px-5 py-4 sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel = "Confirm",
  busy = false,
  danger = true,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel?: string;
  busy?: boolean;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onCancel}
      title={title}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={cn("btn", danger ? "btn-danger" : "btn-primary")}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm leading-6 text-[var(--app-muted)]">{text}</p>
    </Modal>
  );
}

export function Avatar({ name, size = "md" }: { name: string | null | undefined; size?: "sm" | "md" | "lg" }) {
  const dimensions = size === "sm" ? "h-7 w-7 text-[10px]" : size === "lg" ? "h-12 w-12 text-sm" : "h-9 w-9 text-xs";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border border-[#7aa7ff]/25 bg-gradient-to-br from-[#1c3560] to-[#101d35] font-semibold tracking-wide text-[#b9d2ff]",
        dimensions
      )}
    >
      {initials(name)}
    </span>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-faint)]" />
      <input
        className="input pl-9"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  );
}

export function InlineAlert({
  tone = "info",
  children,
}: {
  tone?: "info" | "error" | "success" | "warning";
  children: ReactNode;
}) {
  const toneClass =
    tone === "error"
      ? "border-red-300/20 bg-red-300/[0.06] text-red-100"
      : tone === "success"
        ? "border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-100"
        : tone === "warning"
          ? "border-amber-300/20 bg-amber-300/[0.06] text-amber-100"
          : "border-sky-300/20 bg-sky-300/[0.06] text-sky-100";
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-xl border px-3.5 py-2.5 text-sm leading-6", toneClass)}
    >
      {children}
    </p>
  );
}

export function LoadingCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="app-card space-y-3 p-5">
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton key={index} className={cn("h-4", index === 0 ? "w-1/3" : index === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}

export function ToneDot({ tone }: { tone: "info" | "success" | "warning" | "danger" | "neutral" }) {
  const color =
    tone === "success"
      ? "bg-emerald-400"
      : tone === "warning"
        ? "bg-amber-400"
        : tone === "danger"
          ? "bg-red-400"
          : tone === "info"
            ? "bg-sky-400"
            : "bg-slate-400";
  return <span className={cn("inline-block h-1.5 w-1.5 rounded-full", color)} />;
}

export { ToastProvider };
