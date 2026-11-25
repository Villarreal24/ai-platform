import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: ComponentProps<"textarea">): React.ReactElement {
  return <textarea data-slot="textarea" className={cn(
    "w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50",
    className,
  )} {...props} />;
}
