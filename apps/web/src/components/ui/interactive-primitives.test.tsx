import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button, buttonVariants, type ButtonSize, type ButtonVariant } from "./button";
import { Input } from "./input";
import { Textarea } from "./textarea";
import { Select } from "./select";
import { Label } from "./label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";

function hasUnguardedHoverBg(className: string): boolean {
  return className.split(/\s+/).some((token) => /^hover:bg-/.test(token));
}

describe("Token-driven interactive UI primitives", () => {
  describe("Button and buttonVariants", () => {
    const variantHoverExpectations: Array<[ButtonVariant, string]> = [
      ["default", "enabled:hover:bg-primary-hover"],
      ["secondary", "enabled:hover:bg-secondary-hover"],
      ["outline", "enabled:hover:bg-interactive-surface-hover"],
      ["ghost", "enabled:hover:bg-interactive-ghost-hover"],
      ["destructive", "enabled:hover:bg-destructive-hover"],
      ["destructive-outline", "enabled:hover:bg-destructive-subtle-hover"],
    ];

    it.each(variantHoverExpectations)(
      "applies pointer hover and darker semantic hover token for %s variant without unguarded hover classes",
      (variant, expectedHoverToken) => {
        render(<Button variant={variant}>{variant}</Button>);
        const button = screen.getByRole("button", { name: variant });

        expect(button).toHaveClass("enabled:hover:cursor-pointer");
        expect(button).toHaveClass(expectedHoverToken);
        expect(button).toHaveClass("disabled:cursor-not-allowed");
        expect(button).toHaveClass("disabled:opacity-50");
        expect(hasUnguardedHoverBg(button.className)).toBe(false);
      },
    );

    const sizeExpectations: Array<[ButtonSize, string]> = [
      ["default", "px-4"],
      ["sm", "px-2.5"],
      ["lg", "py-2.5"],
      ["icon", "size-9"],
    ];

    it.each(sizeExpectations)(
      "exports reusable buttonVariants classes for %s size",
      (size, expectedClass) => {
        const classes = buttonVariants({ variant: "default", size });
        expect(classes).toContain(expectedClass);
        expect(classes).toContain("enabled:hover:cursor-pointer");
      },
    );

    it("blocks clicks when disabled directly or via an ancestor fieldset", async () => {
      const user = userEvent.setup();
      const onDirectClick = vi.fn();
      const onFieldsetClick = vi.fn();

      render(
        <div>
          <Button disabled onClick={onDirectClick}>
            Direct disabled
          </Button>
          <fieldset disabled>
            <Button onClick={onFieldsetClick}>Fieldset disabled</Button>
          </fieldset>
        </div>,
      );

      const directButton = screen.getByRole("button", { name: "Direct disabled" });
      const fieldsetButton = screen.getByRole("button", { name: "Fieldset disabled" });

      expect(directButton).toBeDisabled();
      expect(fieldsetButton).toBeDisabled();

      await user.click(directButton);
      await user.click(fieldsetButton);

      expect(onDirectClick).not.toHaveBeenCalled();
      expect(onFieldsetClick).not.toHaveBeenCalled();
    });
  });

  describe("Input, Textarea, Select, and Label", () => {
    it("applies enabled pointer hover and disabled guards on text and checkbox inputs", () => {
      render(
        <div>
          <Label>
            Email
            <Input type="email" placeholder="owner@example.com" />
          </Label>
          <Label>
            <Input type="checkbox" aria-label="Active" />
            Active
          </Label>
          <Input aria-label="Locked input" disabled />
        </div>,
      );

      const emailInput = screen.getByPlaceholderText("owner@example.com");
      const checkbox = screen.getByRole("checkbox", { name: "Active" });
      const lockedInput = screen.getByRole("textbox", { name: "Locked input" });

      expect(emailInput).toHaveClass("enabled:hover:cursor-pointer");
      expect(emailInput).toHaveClass("enabled:hover:border-interactive-border-hover");
      expect(emailInput).toHaveClass("enabled:hover:bg-interactive-control-hover");
      expect(emailInput).toHaveClass("disabled:cursor-not-allowed");
      expect(hasUnguardedHoverBg(emailInput.className)).toBe(false);

      expect(checkbox).toHaveClass("accent-primary");
      expect(checkbox).toHaveClass("enabled:hover:cursor-pointer");
      expect(checkbox).toHaveClass("disabled:cursor-not-allowed");

      expect(lockedInput).toBeDisabled();
      expect(lockedInput).toHaveClass("disabled:cursor-not-allowed");
    });

    it("applies token-driven hover and disabled guards on Textarea", () => {
      render(<Textarea aria-label="Notes" disabled />);
      const textarea = screen.getByRole("textbox", { name: "Notes" });

      expect(textarea).toBeDisabled();
      expect(textarea).toHaveClass("enabled:hover:cursor-pointer");
      expect(textarea).toHaveClass("enabled:hover:border-interactive-border-hover");
      expect(textarea).toHaveClass("enabled:hover:bg-interactive-control-hover");
      expect(textarea).toHaveClass("disabled:cursor-not-allowed");
      expect(hasUnguardedHoverBg(textarea.className)).toBe(false);
    });

    it("renders Select primitive with token hover, change handling, and disabled protection", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();

      render(
        <div>
          <Select aria-label="Currency" defaultValue="MXN" onChange={onChange}>
            <option value="MXN">MXN</option>
            <option value="USD">USD</option>
          </Select>
          <Select aria-label="Locked select" defaultValue="MXN" disabled>
            <option value="MXN">MXN</option>
            <option value="USD">USD</option>
          </Select>
        </div>,
      );

      const select = screen.getByRole("combobox", { name: "Currency" });
      const lockedSelect = screen.getByRole("combobox", { name: "Locked select" });

      expect(select).toHaveAttribute("data-slot", "select");
      expect(select).toHaveClass("enabled:hover:cursor-pointer");
      expect(select).toHaveClass("enabled:hover:border-interactive-border-hover");
      expect(select).toHaveClass("enabled:hover:bg-interactive-control-hover");
      expect(select).toHaveClass("disabled:cursor-not-allowed");
      expect(hasUnguardedHoverBg(select.className)).toBe(false);

      await user.selectOptions(select, "USD");
      expect(select).toHaveValue("USD");
      expect(onChange).toHaveBeenCalledTimes(1);

      expect(lockedSelect).toBeDisabled();
      expect(lockedSelect).toHaveClass("disabled:cursor-not-allowed");
    });

    it("applies interactive cursor classes to Label when wrapping controls", () => {
      render(
        <Label data-testid="field-label">
          Enabled field
          <Input />
        </Label>,
      );

      const label = screen.getByTestId("field-label");
      expect(label).toHaveClass("has-[:enabled]:cursor-pointer");
      expect(label).toHaveClass("has-[:disabled]:cursor-not-allowed");
    });
  });

  describe("DropdownMenu interactive and disabled items", () => {
    it("guards hover styling for disabled menu items and invokes callbacks only when enabled", async () => {
      const onEdit = vi.fn();
      const onLocked = vi.fn();

      render(
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">Open Menu</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel inset>Actions</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem inset onSelect={onEdit}>
              Edit item
            </DropdownMenuItem>
            <DropdownMenuItem disabled onSelect={onLocked}>
              Locked item
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      );

      const trigger = screen.getByRole("button", { name: "Open Menu" });
      fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });

      const editItem = await screen.findByRole("menuitem", { name: "Edit item" });
      const lockedItem = screen.getByRole("menuitem", { name: "Locked item" });

      expect(editItem).toHaveClass("[&:not([data-disabled])]:cursor-pointer");
      expect(editItem).toHaveClass("[&:not([data-disabled])]:hover:bg-interactive-surface-hover");
      expect(hasUnguardedHoverBg(editItem.className)).toBe(false);

      expect(lockedItem).toHaveAttribute("data-disabled");
      expect(lockedItem).toHaveClass("data-[disabled]:cursor-not-allowed");
      expect(lockedItem).toHaveClass("data-[disabled]:opacity-50");

      fireEvent.click(lockedItem);
      expect(onLocked).not.toHaveBeenCalled();

      fireEvent.click(editItem);
      expect(onEdit).toHaveBeenCalledTimes(1);
    });
  });
});
