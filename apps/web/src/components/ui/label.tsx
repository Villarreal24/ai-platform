import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Label({
  className,
  ...props
}: ComponentProps<"label">): React.ReactElement {
  return (
    <label
      data-slot="label"
      className={cn(
        "block text-sm text-text-secondary transition-colors [&[for]:not(:has(+:disabled)):not(:has(:disabled))]:cursor-pointer has-[:enabled:not([aria-disabled='true'])]:cursor-pointer has-[+:enabled:not([aria-disabled='true'])]:cursor-pointer has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70 has-[+:disabled]:cursor-not-allowed has-[+:disabled]:opacity-70",
        className,
      )}
      {...props}
    />
  );
}
