import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "btn-press inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--color-primary)] text-white shadow-[var(--shadow-xs)] hover:bg-[var(--color-primary-hover)] hover:shadow-[var(--shadow-sm)]",
        primary:
          "bg-blue-600 text-white shadow-[var(--shadow-xs)] hover:bg-blue-700 hover:shadow-[var(--shadow-sm)] active:bg-blue-800",
        destructive:
          "bg-[var(--color-danger)] text-white shadow-[var(--shadow-xs)] hover:bg-red-700 hover:shadow-[var(--shadow-sm)]",
        warning:
          "border border-amber-300 bg-amber-50 text-amber-800 shadow-[var(--shadow-xs)] hover:bg-amber-100 hover:text-amber-900",
        outline:
          "border border-[var(--border-default)] bg-white text-slate-700 shadow-[var(--shadow-xs)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-slate-900",
        secondary:
          "bg-slate-100 text-slate-800 hover:bg-slate-200",
        ghost:
          "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
        success:
          "bg-[var(--color-success)] text-white shadow-[var(--shadow-xs)] hover:bg-green-700 hover:shadow-[var(--shadow-sm)]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8.5 rounded-[8px] px-3 text-xs",
        lg: "h-11 rounded-[10px] px-5 text-base",
        icon: "h-9.5 w-9.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";
