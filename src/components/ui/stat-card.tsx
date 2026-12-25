import * as React from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  tone = "default",
  href,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  tone?: "default" | "success" | "warning" | "danger" | "info";
  href?: string;
}) {
  const toneClasses = {
    default: "bg-slate-100 text-slate-700 ring-1 ring-slate-200/70",
    success: "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70",
    warning: "bg-amber-50 text-amber-600 ring-1 ring-amber-200/70",
    danger: "bg-rose-50 text-rose-600 ring-1 ring-rose-200/70",
    info: "bg-blue-50 text-blue-600 ring-1 ring-blue-200/70",
  };

  const accentBarClasses = {
    default: "from-slate-300 to-slate-200",
    success: "from-emerald-500 to-emerald-300",
    warning: "from-amber-500 to-amber-300",
    danger: "from-rose-500 to-rose-300",
    info: "from-blue-600 to-sky-400",
  };

  const inner = (
    <div
      className={cn(
        "surface-dashboard relative overflow-hidden p-5 sm:p-6",
        href && "interactive-lift cursor-pointer"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 top-0 h-1 bg-gradient-to-r opacity-85",
          accentBarClasses[tone]
        )}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-[var(--text-muted)]">
            {title}
          </p>
          <p className="mt-2 text-3xl font-bold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
            {value}
          </p>
          {subtitle && (
            <p className="mt-2 truncate text-xs text-[var(--text-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-[var(--shadow-xs)]",
            toneClasses[tone]
          )}
        >
          {icon}
        </div>
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      >
        {inner}
      </Link>
    );
  }

  return inner;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-[var(--shadow-xs)] ring-1 ring-slate-200/80">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--text-muted)]">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "กำลังโหลดข้อมูล..." }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--border-default)] bg-white px-6 py-10 text-sm text-[var(--text-secondary)] shadow-[var(--shadow-xs)]"
    >
      <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
      <span>{label}</span>
    </div>
  );
}
