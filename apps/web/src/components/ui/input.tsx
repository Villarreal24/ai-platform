import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, type, ...props }: ComponentProps<"input">): React.ReactElement {
  return <input data-slot="input" type={type} className={cn(
    "rounded-lg border border-surface-border bg-surface-raised text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50",
    type === "checkbox" ? "size-4 accent-brand-500" : "w-full px-3 py-2",
    className,
  )} {...props} />;
}
