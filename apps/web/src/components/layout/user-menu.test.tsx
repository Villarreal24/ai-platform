import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { UserMenu } from "./user-menu";
import { createClient } from "@/utils/supabase/client";

const mockReplace = vi.fn();
const mockRefresh = vi.fn();
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    refresh: mockRefresh,
    push: mockPush,
  }),
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: vi.fn(),
}));

describe("UserMenu Component", () => {
  const mockSignOut = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createClient).mockReturnValue({
      auth: {
        signOut: mockSignOut,
      },
    } as unknown as ReturnType<typeof createClient>);
  });

  it("renders trigger button with user initials", () => {
    render(
      <UserMenu
        displayName="John Doe"
        email="john@example.com"
        initials="JD"
      />
    );

    const button = screen.getByRole("button", { name: "User profile menu" });
    expect(button).toBeInTheDocument();
    expect(button).toHaveTextContent("JD");
  });

  it("opens menu and displays user details and options", async () => {
    render(
      <UserMenu
        displayName="John Doe"
        email="john@example.com"
        initials="JD"
      />
    );

    const button = screen.getByRole("button", { name: "User profile menu" });
    fireEvent.pointerDown(button, { button: 0, ctrlKey: false });

    expect(await screen.findByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("john@example.com")).toBeInTheDocument();
    expect(screen.getByText("Profile Settings")).toBeInTheDocument();
    expect(screen.getByText("Sign out")).toBeInTheDocument();
  });

  it("navigates to settings when clicking Profile Settings", async () => {
    render(
      <UserMenu
        displayName="John Doe"
        email="john@example.com"
        initials="JD"
      />
    );

    const button = screen.getByRole("button", { name: "User profile menu" });
    fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
    const settingsItem = await screen.findByText("Profile Settings");
    fireEvent.click(settingsItem);

    expect(mockPush).toHaveBeenCalledWith("/dashboard/settings");
  });

  it("handles sign out successfully and redirects to login", async () => {
    mockSignOut.mockResolvedValueOnce({});

    render(
      <UserMenu
        displayName="John Doe"
        email="john@example.com"
        initials="JD"
      />
    );

    const button = screen.getByRole("button", { name: "User profile menu" });
    fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
    const signOutItem = await screen.findByText("Sign out");
    fireEvent.click(signOutItem);

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith("/login");
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it("logs warning and redirects to login when sign out throws exception", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockSignOut.mockRejectedValueOnce(new Error("Supabase network error"));

    render(
      <UserMenu
        displayName="John Doe"
        email="john@example.com"
        initials="JD"
      />
    );

    const button = screen.getByRole("button", { name: "User profile menu" });
    fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
    const signOutItem = await screen.findByText("Sign out");
    fireEvent.click(signOutItem);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/login");
      expect(warnSpy).toHaveBeenCalledWith(
        "[user-menu] Sign out failed:",
        expect.any(Error)
      );
    });

    warnSpy.mockRestore();
  });
});
