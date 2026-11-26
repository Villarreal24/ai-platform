import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { signInWithOAuthMock, signInWithOtpMock, searchParamsState } = vi.hoisted(() => ({
  signInWithOAuthMock: vi.fn(),
  signInWithOtpMock: vi.fn(),
  searchParamsState: {
    current: new URLSearchParams(),
  },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParamsState.current,
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: {
      signInWithOAuth: signInWithOAuthMock,
      signInWithOtp: signInWithOtpMock,
    },
  }),
}));

import LoginPage from "./page";

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsState.current = new URLSearchParams();
  });

  it("renders callback error alert when redirected with ?error=auth_callback_failed", () => {
    searchParamsState.current = new URLSearchParams("error=auth_callback_failed");

    render(<LoginPage />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      /sign-in link or session expired/i,
    );
  });

  it("renders provider error alert when redirected with ?error=oauth_provider_error", () => {
    searchParamsState.current = new URLSearchParams("error=oauth_provider_error");

    render(<LoginPage />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      /google sign-in was cancelled or failed/i,
    );
  });

  it("forwards sanitized ?next= parameter in Google OAuth redirectTo", async () => {
    const user = userEvent.setup();
    searchParamsState.current = new URLSearchParams("next=/dashboard/bookings");
    signInWithOAuthMock.mockResolvedValue({ error: null });

    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() => {
      expect(signInWithOAuthMock).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=%2Fdashboard%2Fbookings`,
        },
      });
    });
  });

  it("drops unsafe external ?next= parameter in Magic Link emailRedirectTo and clears prior error alert on success", async () => {
    const user = userEvent.setup();
    searchParamsState.current = new URLSearchParams(
      "error=auth_callback_failed&next=//evil.com",
    );
    signInWithOtpMock.mockResolvedValue({ error: null });

    render(<LoginPage />);
    expect(screen.getByRole("alert")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email address/i), "owner@example.com");
    await user.click(screen.getByRole("button", { name: /send magic link/i }));

    await waitFor(() => {
      expect(signInWithOtpMock).toHaveBeenCalledWith({
        email: "owner@example.com",
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
    });
    expect(screen.getByText(/check your email/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
