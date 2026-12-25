import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-[var(--border-default)] bg-[var(--badge-vacant-bg)] text-[var(--badge-vacant-fg)]",
        success:
          "border-emerald-200/80 bg-[var(--badge-active-bg)] text-[var(--badge-active-fg)]",
        warning:
          "border-orange-200/80 bg-[var(--badge-occupied-bg)] text-[var(--badge-occupied-fg)]",
        danger:
          "border-red-200/80 bg-[var(--badge-full-bg)] text-[var(--badge-full-fg)]",
        info: "border-sky-200 bg-sky-50 text-sky-700",
        muted:
          "border-slate-300/80 bg-[var(--badge-inactive-bg)] text-[var(--badge-inactive-fg)]",
        brand: "border-blue-200 bg-[var(--color-primary-soft)] text-blue-700",
        /* Explicit Dormitory / Room Status Variants */
        active:
          "border-emerald-200/80 bg-[var(--badge-active-bg)] text-[var(--badge-active-fg)]",
        inactive:
          "border-slate-300/80 bg-[var(--badge-inactive-bg)] text-[var(--badge-inactive-fg)]",
        occupied:
          "border-orange-200/80 bg-[var(--badge-occupied-bg)] text-[var(--badge-occupied-fg)]",
        vacant:
          "border-slate-200 bg-[var(--badge-vacant-bg)] text-[var(--badge-vacant-fg)]",
        full:
          "border-red-200/80 bg-[var(--badge-full-bg)] text-[var(--badge-full-fg)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
