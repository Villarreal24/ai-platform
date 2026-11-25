import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant =
  | "default"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive"
  | "destructive-outline";

export type ButtonSize = "default" | "sm" | "lg" | "icon";

const BUTTON_BASE_CLASSES =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 enabled:hover:cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

const BUTTON_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    "bg-primary text-text-primary enabled:hover:bg-primary-hover enabled:active:bg-primary-active",
  secondary:
    "border border-surface-border bg-secondary text-secondary-foreground enabled:hover:bg-secondary-hover",
  outline:
    "border border-surface-border bg-surface-raised text-text-primary enabled:hover:bg-interactive-surface-hover",
  ghost:
    "bg-transparent text-text-secondary enabled:hover:bg-interactive-ghost-hover enabled:hover:text-text-primary",
  destructive:
    "bg-destructive text-destructive-foreground enabled:hover:bg-destructive-hover",
  "destructive-outline":
    "border border-destructive/30 bg-destructive-subtle text-error-400 enabled:hover:bg-destructive-subtle-hover",
};

const BUTTON_SIZE_CLASSES: Record<ButtonSize, string> = {
  default: "px-4 py-2 text-sm",
  sm: "px-2.5 py-1.5 text-xs",
  lg: "px-4 py-2.5 text-sm",
  icon: "size-9 p-0",
};

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

export function buttonVariants({
  variant = "default",
  size = "default",
  className,
}: ButtonStyleOptions = {}): string {
  return cn(
    BUTTON_BASE_CLASSES,
    BUTTON_VARIANT_CLASSES[variant],
    BUTTON_SIZE_CLASSES[size],
    className,
  );
}

export type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({
  className,
  variant = "default",
  size = "default",
  type = "button",
  ...props
}: ButtonProps): React.ReactElement {
  return (
    <button
      data-slot="button"
      type={type}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}
