import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({
  className,
  type,
  ...props
}: ComponentProps<"input">): React.ReactElement {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(
        "rounded-lg border border-input bg-surface-raised text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        type === "checkbox"
          ? "size-4 accent-primary"
          : "w-full px-3 py-2 not-disabled:not-aria-disabled:hover:border-interactive-border-hover not-disabled:not-aria-disabled:hover:bg-interactive-control-hover",
        className,
      )}
      {...props}
    />
  );
}
