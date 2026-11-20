import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Button({ className, variant = "default", type = "button", ...props }: ComponentProps<"button"> & { variant?: "default" | "outline" }): React.ReactElement {
  return <button data-slot="button" type={type} className={cn(
    "inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:pointer-events-none disabled:opacity-50",
    variant === "outline" ? "border border-surface-border text-text-primary" : "bg-brand-500 text-white",
    className,
  )} {...props} />;
}
