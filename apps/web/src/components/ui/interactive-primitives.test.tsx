import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Button,
  buttonVariants,
  type ButtonSize,
  type ButtonVariant,
} from "./button";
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

describe("Interactive UI primitives behavioral contracts", () => {
  describe("Button and buttonVariants", () => {
    const variants: ButtonVariant[] = [
      "default",
      "secondary",
      "outline",
      "ghost",
      "destructive",
      "destructive-outline",
    ];
    const sizes: ButtonSize[] = ["default", "sm", "lg", "icon"];

    it.each(variants)(
      "renders %s variant as an interactive button that invokes onClick when enabled",
      async (variant) => {
        const user = userEvent.setup();
        const onClick = vi.fn();

        render(
          <Button variant={variant} onClick={onClick}>
            {variant}
          </Button>,
        );

        const button = screen.getByRole("button", { name: variant });
        expect(button).toHaveAttribute("type", "button");
        expect(button).toBeEnabled();

        await user.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
      },
    );

    it.each(sizes)(
      "produces reusable class strings from buttonVariants for %s size including anchor links",
      (size) => {
        const linkClasses = buttonVariants({ variant: "default", size });
        expect(linkClasses.length).toBeGreaterThan(0);

        render(
          <a href="/dashboard" className={linkClasses}>
            Go {size}
          </a>,
        );
        expect(screen.getByRole("link", { name: `Go ${size}` })).toHaveAttribute(
          "href",
          "/dashboard",
        );
      },
    );

    it("blocks clicks when disabled directly or via an ancestor fieldset and preserves aria-disabled", async () => {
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
          <Button aria-disabled="true">Aria disabled</Button>
        </div>,
      );

      const directButton = screen.getByRole("button", { name: "Direct disabled" });
      const fieldsetButton = screen.getByRole("button", { name: "Fieldset disabled" });
      const ariaDisabledButton = screen.getByRole("button", { name: "Aria disabled" });

      expect(directButton).toBeDisabled();
      expect(fieldsetButton).toBeDisabled();
      expect(ariaDisabledButton).toHaveAttribute("aria-disabled", "true");

      await user.click(directButton);
      await user.click(fieldsetButton);

      expect(onDirectClick).not.toHaveBeenCalled();
      expect(onFieldsetClick).not.toHaveBeenCalled();
    });
  });

  describe("Input, Textarea, Select, and Label", () => {
    it("supports user edits when enabled and blocks edits when disabled or inside a disabled fieldset", async () => {
      const user = userEvent.setup();
      const onEmailChange = vi.fn();
      const onCheckboxChange = vi.fn();
      const onLockedChange = vi.fn();

      render(
        <div>
          <Label htmlFor="contact-email">Email</Label>
          <Input
            id="contact-email"
            type="email"
            placeholder="owner@example.com"
            onChange={onEmailChange}
          />
          <Label>
            <Input type="checkbox" aria-label="Active" onChange={onCheckboxChange} />
            Active
          </Label>
          <Input aria-label="Locked input" disabled onChange={onLockedChange} />
          <fieldset disabled>
            <Label>
              <Input type="checkbox" aria-label="Locked checkbox" onChange={onLockedChange} />
              Locked checkbox
            </Label>
          </fieldset>
        </div>,
      );

      const emailLabel = screen.getByText("Email");
      const emailInput = screen.getByLabelText("Email");
      const checkbox = screen.getByRole("checkbox", { name: "Active" });
      const lockedInput = screen.getByRole("textbox", { name: "Locked input" });
      const lockedCheckbox = screen.getByRole("checkbox", { name: "Locked checkbox" });

      await user.click(emailLabel);
      expect(emailInput).toHaveFocus();

      await user.type(emailInput, "a@b.co");
      expect(emailInput).toHaveValue("a@b.co");
      expect(onEmailChange).toHaveBeenCalled();

      await user.click(checkbox);
      expect(checkbox).toBeChecked();
      expect(onCheckboxChange).toHaveBeenCalledTimes(1);

      expect(lockedInput).toBeDisabled();
      expect(lockedCheckbox).toBeDisabled();
      await user.type(lockedInput, "blocked");
      await user.click(lockedCheckbox);
      expect(lockedInput).toHaveValue("");
      expect(lockedCheckbox).not.toBeChecked();
      expect(onLockedChange).not.toHaveBeenCalled();
    });

    it("updates Textarea when enabled and blocks typing when disabled", async () => {
      const user = userEvent.setup();

      render(
        <div>
          <Textarea aria-label="Notes" />
          <Textarea aria-label="Locked notes" disabled />
        </div>,
      );

      const notes = screen.getByRole("textbox", { name: "Notes" });
      const lockedNotes = screen.getByRole("textbox", { name: "Locked notes" });

      await user.type(notes, "Hello");
      expect(notes).toHaveValue("Hello");

      expect(lockedNotes).toBeDisabled();
      await user.type(lockedNotes, "Blocked");
      expect(lockedNotes).toHaveValue("");
    });

    it("handles Select changes when enabled and blocks changes when disabled", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const onLockedChange = vi.fn();

      render(
        <div>
          <Select aria-label="Currency" defaultValue="MXN" onChange={onChange}>
            <option value="MXN">MXN</option>
            <option value="USD">USD</option>
          </Select>
          <Select
            aria-label="Locked select"
            defaultValue="MXN"
            disabled
            onChange={onLockedChange}
          >
            <option value="MXN">MXN</option>
            <option value="USD">USD</option>
          </Select>
        </div>,
      );

      const select = screen.getByRole("combobox", { name: "Currency" });
      const lockedSelect = screen.getByRole("combobox", { name: "Locked select" });

      expect(select).toHaveAttribute("data-slot", "select");
      await user.selectOptions(select, "USD");
      expect(select).toHaveValue("USD");
      expect(onChange).toHaveBeenCalledTimes(1);

      expect(lockedSelect).toBeDisabled();
      await user.selectOptions(lockedSelect, "USD");
      expect(lockedSelect).toHaveValue("MXN");
      expect(onLockedChange).not.toHaveBeenCalled();
    });
  });

  describe("DropdownMenu behavioral protection", () => {
    it("invokes onSelect and onClick only on enabled items and blocks both on disabled items", async () => {
      const onEditSelect = vi.fn();
      const onEditClick = vi.fn();
      const onLockedSelect = vi.fn();
      const onLockedClick = vi.fn();

      render(
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">Open Menu</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel inset>Actions</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem inset onSelect={onEditSelect} onClick={onEditClick}>
              Edit item
            </DropdownMenuItem>
            <DropdownMenuItem disabled onSelect={onLockedSelect} onClick={onLockedClick}>
              Locked item
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      );

      const trigger = screen.getByRole("button", { name: "Open Menu" });
      fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });

      const editItem = await screen.findByRole("menuitem", { name: "Edit item" });
      const lockedItem = screen.getByRole("menuitem", { name: "Locked item" });

      expect(lockedItem).toHaveAttribute("data-disabled");

      fireEvent.click(lockedItem);
      expect(onLockedSelect).not.toHaveBeenCalled();
      expect(onLockedClick).not.toHaveBeenCalled();

      fireEvent.click(editItem);
      expect(onEditSelect).toHaveBeenCalledTimes(1);
      expect(onEditClick).toHaveBeenCalledTimes(1);
    });

    it("does not open DropdownMenu when DropdownMenuTrigger is disabled", () => {
      render(
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled>
            <Button variant="outline" disabled>
              Locked Menu
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Hidden item</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      );

      const trigger = screen.getByRole("button", { name: "Locked Menu" });
      expect(trigger).toBeDisabled();
      fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
      expect(screen.queryByRole("menuitem", { name: "Hidden item" })).not.toBeInTheDocument();
    });
  });
});
