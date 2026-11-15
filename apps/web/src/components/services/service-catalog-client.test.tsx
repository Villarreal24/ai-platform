import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ServiceCatalogClient } from "./service-catalog-client";
import type { Service } from "@/shared/types";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

const activeService: Service = {
  id: "11111111-1111-4111-8111-111111111111",
  workspaceId: "ws-1",
  name: "Classic Haircut",
  description: "Scissor and clipper cut",
  price: 250,
  currency: "MXN",
  durationMinutes: 30,
  isActive: true,
  deletedAt: null,
  createdAt: "2026-11-15T10:00:00Z",
  updatedAt: "2026-11-15T10:00:00Z",
};

const retiredService: Service = {
  ...activeService,
  id: "22222222-2222-4222-8222-222222222222",
  name: "Legacy Bundle",
  isActive: false,
  deletedAt: "2026-11-14T12:00:00Z",
};

describe("ServiceCatalogClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("creates a service and rejects invalid negative price or non-positive duration", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            ...activeService,
            id: "33333333-3333-4333-8333-333333333333",
            name: "Beard Trim",
            price: 150,
            durationMinutes: 20,
          },
        }),
        { status: 201 },
      ),
    );

    render(
      <ServiceCatalogClient
        initialServices={[activeService, retiredService]}
        defaultCurrency="MXN"
        userRole="owner"
        workspaceErrorCode={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Add Service/i }));

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Beard Trim" },
    });
    fireEvent.change(screen.getByLabelText("Price"), {
      target: { value: "-10" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);

    expect(screen.getByRole("alert")).toHaveTextContent("Price must be 0 or greater.");
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Price"), {
      target: { value: "150" },
    });
    fireEvent.change(screen.getByLabelText("Duration (minutes)"), {
      target: { value: "0" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("Duration must be a whole number");

    fireEvent.change(screen.getByLabelText("Duration (minutes)"), {
      target: { value: "20" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);

    await waitFor(() => {
      expect(screen.getByText("Beard Trim")).toBeInTheDocument();
    });
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("edits and soft-retires a service without deleting it, then reactivates from retired tab", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: { ...activeService, price: 300 },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              ...activeService,
              price: 300,
              isActive: false,
              deletedAt: "2026-11-15T15:00:00Z",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              ...activeService,
              price: 300,
              isActive: true,
              deletedAt: null,
            },
          }),
          { status: 200 },
        ),
      );

    render(
      <ServiceCatalogClient
        initialServices={[activeService]}
        defaultCurrency="MXN"
        userRole="admin"
        workspaceErrorCode={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit Classic Haircut" }));
    fireEvent.change(screen.getByLabelText("Price"), {
      target: { value: "300" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Save Changes" }).closest("form")!);

    await waitFor(() => {
      expect(screen.getByText("$300")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retire Classic Haircut" }));
    await waitFor(() => {
      expect(screen.getByText(/No services match/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "retired" }));
    expect(screen.getByText("Classic Haircut")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reactivate Classic Haircut" }));
    fireEvent.click(screen.getByRole("button", { name: "active" }));
    await waitFor(() => {
      expect(screen.getByText("Classic Haircut")).toBeInTheDocument();
    });
  });

  it("renders read-only view for member role and surfaces workspace errors", () => {
    render(
      <ServiceCatalogClient
        initialServices={[
          activeService,
          {
            ...activeService,
            id: "44444444-4444-4444-8444-444444444444",
            name: "Paused Service",
            isActive: false,
            deletedAt: null,
          },
          retiredService,
        ]}
        defaultCurrency="MXN"
        userRole="member"
        workspaceErrorCode="workspace_inactive"
      />,
    );

    expect(screen.getByText(/Read-only view/i)).toBeInTheDocument();
    expect(screen.getByText(/workspace_inactive/i)).toBeInTheDocument();
    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add Service/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "all" }));
    expect(screen.getByText("Legacy Bundle")).toBeInTheDocument();
  });

  it("validates short name and currency, handles cancel, and surfaces API/network failures", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: { code: "service_name_conflict", message: "Duplicate name" },
          }),
          { status: 409 },
        ),
      )
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: { code: "forbidden", message: "Forbidden" },
          }),
          { status: 403 },
        ),
      );

    render(
      <ServiceCatalogClient
        initialServices={[activeService]}
        defaultCurrency="MXN"
        userRole="owner"
        workspaceErrorCode={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Add Service/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "A" } });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("at least 2 characters");

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Valid Cut" } });
    fireEvent.change(screen.getByLabelText("Currency (ISO 4217)"), {
      target: { value: "MX" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("3-letter ISO code");

    fireEvent.change(screen.getByLabelText("Currency (ISO 4217)"), {
      target: { value: "USD" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Sharp fade" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /Active for scheduling/i }));
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Duplicate name");
    });

    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Network error while saving service");
    });

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Create Service" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retire Classic Haircut" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Forbidden");
    });
  });

  it("rejects blank or over-precise price while allowing explicit 0", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            ...activeService,
            id: "66666666-6666-4666-8666-666666666666",
            name: "Free Consult",
            price: 0,
          },
        }),
        { status: 201 },
      ),
    );

    render(
      <ServiceCatalogClient
        initialServices={[]}
        defaultCurrency="MXN"
        userRole="owner"
        workspaceErrorCode={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Add Service/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Free Consult" } });

    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "" } });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("Price is required.");
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "12.345" } });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("at most 2 decimal places");
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "0.00" } });
    fireEvent.submit(screen.getByRole("button", { name: "Create Service" }).closest("form")!);
    await waitFor(() => {
      expect(screen.getByText("Free Consult")).toBeInTheDocument();
    });
  });

  it("renders catalog outage state instead of empty state when catalogErrorCode is present", () => {
    render(
      <ServiceCatalogClient
        initialServices={[]}
        defaultCurrency="MXN"
        userRole="owner"
        workspaceErrorCode={null}
        catalogErrorCode="NETWORK_ERROR"
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to load service catalog (NETWORK_ERROR)",
    );
    expect(screen.getByText(/Catalog unavailable/i)).toBeInTheDocument();
    expect(
      screen.queryByText("No services match the current filter."),
    ).not.toBeInTheDocument();
  });

  it("syncs local state when server refresh delivers updated initialServices", () => {
    const { rerender } = render(
      <ServiceCatalogClient
        initialServices={[activeService]}
        defaultCurrency="MXN"
        userRole="owner"
        workspaceErrorCode={null}
      />,
    );
    expect(screen.getByText("Classic Haircut")).toBeInTheDocument();

    rerender(
      <ServiceCatalogClient
        initialServices={[
          { ...activeService, name: "Refreshed Haircut", price: 310 },
        ]}
        defaultCurrency="MXN"
        userRole="owner"
        workspaceErrorCode={null}
      />,
    );
    expect(screen.getByText("Refreshed Haircut")).toBeInTheDocument();
    expect(screen.queryByText("Classic Haircut")).not.toBeInTheDocument();
  });
});
