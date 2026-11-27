import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import * as DashboardLayoutModule from "./layout";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    redirect: vi.fn((url: string) => {
      throw Object.assign(new Error(`NEXT_REDIRECT:${url}`), {
        digest: `NEXT_REDIRECT;replace;${url};307;`,
      });
    }),
  };
});

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({
    user,
    children,
  }: {
    user: { displayName: string; email: string; initials: string };
    children: React.ReactNode;
  }) => (
    <div>
      <span data-testid="user-name">{user.displayName}</span>
      <span data-testid="user-initials">{user.initials}</span>
      {children}
    </div>
  ),
}));

describe("DashboardLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("declares dynamic = 'force-dynamic' explicitly for the dashboard segment", () => {
    expect(
      (DashboardLayoutModule as { dynamic?: string }).dynamic,
    ).toBe("force-dynamic");
  });

  it("propagates DYNAMIC_SERVER_USAGE from createClient without swallowing it", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dynamicError = Object.assign(
      new Error("Dynamic server usage"),
      { digest: "DYNAMIC_SERVER_USAGE" },
    );
    vi.mocked(createClient).mockRejectedValueOnce(dynamicError);

    await expect(
      DashboardLayoutModule.default({ children: <div>Child</div> }),
    ).rejects.toBe(dynamicError);
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("redirects unauthenticated visitors to /login without swallowing redirect", async () => {
    vi.mocked(createClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({ data: { user: null } }),
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

    await expect(
      DashboardLayoutModule.default({ children: <div>Child</div> }),
    ).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(redirect).toHaveBeenCalledWith("/login");
  });

  it("renders AppShell with the authenticated user profile DTO", async () => {
    vi.mocked(createClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: {
            user: {
              email: "owner@example.com",
              user_metadata: { full_name: "Pilot Owner" },
            },
          },
        }),
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

    render(await DashboardLayoutModule.default({ children: <div>Dashboard Body</div> }));

    expect(screen.getByTestId("user-name")).toHaveTextContent("Pilot Owner");
    expect(screen.getByTestId("user-initials")).toHaveTextContent("PO");
    expect(screen.getByText("Dashboard Body")).toBeInTheDocument();
  });
});
