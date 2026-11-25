import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Textarea({
  className,
  ...props
}: ComponentProps<"textarea">): React.ReactElement {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "w-full rounded-lg border border-input bg-surface-raised px-3 py-2 text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer not-disabled:not-aria-disabled:hover:border-interactive-border-hover not-disabled:not-aria-disabled:hover:bg-interactive-control-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
