import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { signOut: vi.fn() },
  }),
}));

import { TopBar } from "./topbar";
import { toUserProfileDto } from "@/shared/types/auth";

describe("TopBar (presentational) & toUserProfileDto", () => {
  it("derives displayName, email, and two-letter initials from full name", () => {
    expect(
      toUserProfileDto({
        email: "ada@example.com",
        user_metadata: { full_name: "Ada Lovelace" },
      }),
    ).toEqual({
      displayName: "Ada Lovelace",
      email: "ada@example.com",
      initials: "AL",
    });
  });

  it("derives initials from single-word name or email fallback", () => {
    expect(
      toUserProfileDto({
        email: "owner@example.com",
        user_metadata: { full_name: "Luis" },
      }),
    ).toEqual({
      displayName: "Luis",
      email: "owner@example.com",
      initials: "LU",
    });

    expect(
      toUserProfileDto({
        email: "owner@example.com",
        user_metadata: {},
      }),
    ).toEqual({
      displayName: "owner@example.com",
      email: "owner@example.com",
      initials: "OW",
    });
  });

  it("renders provided UserProfileDto synchronously without Demo User fallback", () => {
    render(
      <TopBar
        user={{
          displayName: "Ada Lovelace",
          email: "ada@example.com",
          initials: "AL",
        }}
      />,
    );

    expect(screen.getByRole("button", { name: /user profile menu/i })).toHaveTextContent("AL");
    expect(screen.queryByText(/demo user/i)).not.toBeInTheDocument();
  });
});
