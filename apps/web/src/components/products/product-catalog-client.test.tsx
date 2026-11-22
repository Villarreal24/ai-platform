import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mutateProduct } from "@/shared/services/product-mutation";
import { ProductCatalogClient } from "./product-catalog-client";
import { validateProductForm } from "./product-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("product catalog", () => {
  it("requires explicit recovery after double cleanup failure and remount", async () => {
    const values = new Map<string, string>();
    let denyWrites = false;
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (denyWrites) throw new Error("write denied");
        values.set(key, value);
      },
      removeItem: (key: string) => {
        if (denyWrites) throw new Error("remove denied");
        values.delete(key);
      },
      clear: () => values.clear(),
    });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn().mockImplementation(async () => {
      denyWrites = true;
      return Response.json({ ok: true, data: {
        id: "p", workspace_id: "w", name: "Oil",
        description: null, price: 0, currency: "MXN", is_active: true,
      } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const first = render(<ProductCatalogClient workspaceId="workspace-a" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Product was saved");
    expect(screen.getByRole("button", { name: "Recover previous creation" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Create product" })).toBeDisabled();
    first.unmount();
    render(<ProductCatalogClient workspaceId="workspace-a" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("previous creation");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Create product" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Recover previous creation" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get("Idempotency-Key"))
      .toBe(new Headers(fetchMock.mock.calls[0][1].headers).get("Idempotency-Key"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Product was saved");
    expect(screen.getByRole("button", { name: "Recover previous creation" })).toBeEnabled();
    expect(values.size).toBe(1);
    warning.mockRestore();
  });
  it.each(["read", "write"])("does not create when storage %s is unavailable", async (failure) => {
    const fetchMock = vi.fn();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("sessionStorage", {
      getItem: vi.fn(() => { if (failure === "read") throw new Error("read unavailable"); return null; }),
      setItem: vi.fn(() => { throw new Error("storage unavailable"); }),
      removeItem: vi.fn(),
      clear: vi.fn(),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-unavailable" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to safely save product");
    expect(fetchMock).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it("hides management controls without a verified workspace", () => {
    render(<ProductCatalogClient workspaceId={null} products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    expect(screen.queryByRole("button", { name: "Add product" })).not.toBeInTheDocument();
  });

  it("requires explicit recovery of an uncertain creation after remount only in the same workspace", async () => {
    sessionStorage.clear();
    const fetchMock = vi.fn().mockRejectedValue(new Error("connection lost"));
    vi.stubGlobal("fetch", fetchMock);
    const first = render(<ProductCatalogClient workspaceId="workspace-a" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByRole("alert");
    first.unmount();
    const second = render(<ProductCatalogClient workspaceId="workspace-a" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("previous creation");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Soap" } });
    expect(screen.queryByRole("button", { name: "Recover previous creation" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("previous creation");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Recover previous creation" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Recover previous creation" })).toBeEnabled());
    second.unmount();
    render(<ProductCatalogClient workspaceId="workspace-b" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const keys = fetchMock.mock.calls.map((call) => new Headers(call[1].headers).get("Idempotency-Key"));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("replays the normalized payload explicitly, retains conflicts, and clears only confirmed success", async () => {
    const success = () => Response.json({ ok: true, data: {
      id: "p", workspace_id: "workspace-a", name: "Oil", description: null,
      price: 0, currency: "MXN", is_active: true,
    } });
    let resolveReplay!: (response: Response) => void;
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("connection lost"))
      .mockResolvedValueOnce(Response.json({ ok: false, error: { code: "conflict", message: "Creation conflict" } }, { status: 409 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveReplay = resolve; }))
      .mockImplementationOnce(async () => success());
    vi.stubGlobal("fetch", fetchMock);
    const props = { workspaceId: "workspace-a", products: [], role: "owner", error: null, defaultCurrency: "MXN" };
    const first = render(<ProductCatalogClient {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "\u001c\u0085Oil\u001c\u0085" } });
    fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "mxn" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByRole("alert");
    first.unmount();
    render(<ProductCatalogClient {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("previous creation");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Recover previous creation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Creation conflict");
    expect(sessionStorage.length).toBe(1);
    expect(screen.getByRole("button", { name: "Create product" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Recover previous creation" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    for (const name of ["Recover previous creation", "Cancel", "Add product"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByLabelText("Name")).toBeDisabled();
    resolveReplay(success());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Recover previous creation" })).not.toBeInTheDocument());
    expect(sessionStorage.length).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    const keys = fetchMock.mock.calls.map((call) => new Headers(call[1].headers).get("Idempotency-Key"));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
    for (const call of fetchMock.mock.calls) {
      expect(call[1].body).toBe(JSON.stringify({ name: "Oil", description: null, price: 0, currency: "MXN", is_active: true }));
    }
  });

  it("uses a fresh key after remount when the completion marker survived failed removal", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const values = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: () => { throw new Error("remove denied"); },
      clear: () => values.clear(),
    });
    const fetchMock = vi.fn().mockImplementation(async () => Response.json({ ok: true, data: {
      id: "p", workspace_id: "workspace-a", name: "Oil", description: null,
      price: 0, currency: "MXN", is_active: true,
    } }));
    vi.stubGlobal("fetch", fetchMock);
    const props = { workspaceId: "workspace-a", products: [], role: "owner", error: null, defaultCurrency: "MXN" };
    const first = render(<ProductCatalogClient {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Create product" })).not.toBeInTheDocument());
    expect([...values.values()]).toEqual(["completed"]);
    first.unmount();
    render(<ProductCatalogClient {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get("Idempotency-Key"))
      .not.toBe(new Headers(fetchMock.mock.calls[0][1].headers).get("Idempotency-Key"));
    expect(screen.queryByRole("button", { name: "Recover previous creation" })).not.toBeInTheDocument();
    warning.mockRestore();
  });

  it("blocks opening another form and editing while a save is pending", async () => {
    let resolveRequest!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => new Promise<Response>((resolve) => { resolveRequest = resolve; })));
    render(<ProductCatalogClient workspaceId="workspace-pending" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add product" })).toBeDisabled());
    expect(screen.getByLabelText("Name")).toBeDisabled();
    resolveRequest(Response.json({ ok: true, data: {
      id: "p", workspace_id: "workspace-pending", name: "Oil",
      description: null, price: 0, currency: "MXN", is_active: true,
    } }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Create product" })).not.toBeInTheDocument());
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  it("uses a fresh key for the same product after confirmed success", async () => {
    const success = () => Response.json({
      ok: true, data: { id: "1", workspace_id: "w", name: "Oil", description: null, price: 0, currency: "MXN", is_active: true },
    });
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("connection lost"))
      .mockResolvedValueOnce(success()).mockResolvedValueOnce(success());
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Create product" })).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const keys = fetchMock.mock.calls.map((call) => new Headers(call[1].headers).get("Idempotency-Key"));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    vi.unstubAllGlobals();
  });
  it("retains a canonical uncertain creation key after the form is reopened", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("connection lost"));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "\u001c\u0085Oil\u001c\u0085" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "\u001c\u0085" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByRole("alert");
    const stored = Object.entries(sessionStorage);
    expect(stored).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Create product" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Recover previous creation" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Recover previous creation" })).toBeEnabled());
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get("Idempotency-Key"))
      .toBe(new Headers(fetchMock.mock.calls[0][1].headers).get("Idempotency-Key"));
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ name: "Oil", description: null, price: 0, currency: "MXN", is_active: true }));
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
    expect(Object.entries(sessionStorage)).toEqual(stored);
    vi.unstubAllGlobals();
  });
  it("requires explicit recovery for matching pending payloads in separate creation mode", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("connection lost"));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByRole("alert");
    const confirmation = "Start a separate creation";
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Create product" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: confirmation }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const initialStorage = Object.entries(sessionStorage);
    expect(initialStorage).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Oil " } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Recover previous creation");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Object.entries(sessionStorage)).toEqual(initialStorage);
    fireEvent.click(screen.getByRole("button", { name: confirmation }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Soap" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Create product" })).not.toBeDisabled());
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    fireEvent.click(screen.getByRole("button", { name: confirmation }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    const recoverOlderAttempt = await screen.findByRole("button", { name: "Recover previous creation" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(Object.entries(sessionStorage)).toHaveLength(2);
    await waitFor(() => expect(recoverOlderAttempt).toBeEnabled());
    fireEvent.click(recoverOlderAttempt);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[2][1].body).toBe(fetchMock.mock.calls[0][1].body);
    const keys = fetchMock.mock.calls.map((call) => new Headers(call[1].headers).get("Idempotency-Key"));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    vi.unstubAllGlobals();
  });
  it("reports a non-JSON create response as uncertain and keeps the original key", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("Bad gateway", { status: 502 }))
      .mockResolvedValueOnce(Response.json({ ok: true, data: {
        id: "p", workspace_id: "w", name: "Oil", description: null, price: 0, currency: "MXN", is_active: true,
      } }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="w" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Product creation may have been saved");
    expect(sessionStorage.length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Create product" })).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = fetchMock.mock.calls[0][1];
    const second = fetchMock.mock.calls[1][1];
    expect(new Headers(first.headers).get("Idempotency-Key")).toBeTruthy();
    expect(new Headers(second.headers).get("Idempotency-Key")).toBe(new Headers(first.headers).get("Idempotency-Key"));
    expect(second.body).toBe(first.body);
    expect(sessionStorage.length).toBe(0);
  });
  it("preserves the existing PATCH parse error without sending an idempotency key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("Bad gateway", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(mutateProduct("/api/products/p", "PATCH", '{"is_active":false}')).rejects.toBeInstanceOf(SyntaxError);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/products/p", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: '{"is_active":false}',
    });
  });
  it("rejects malformed successful mutation responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ok: true, data: { id: "bad" } })));
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: /add product/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: /create product/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to save product");
    expect(screen.getByRole("button", { name: /create product/i })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
  it("reuses the idempotency key when retrying an uncertain creation", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("connection lost"))
      .mockResolvedValueOnce(Response.json({
        ok: true,
        data: { id: "1", workspace_id: "workspace-1", name: "Oil", description: null, price: 0, currency: "MXN", is_active: true },
      }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: /add product/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.click(screen.getByRole("button", { name: /create product/i }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: /create product/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const firstKey = new Headers(fetchMock.mock.calls[0][1].headers).get("Idempotency-Key");
    expect(firstKey).toBeTruthy();
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get("Idempotency-Key")).toBe(firstKey);
    vi.unstubAllGlobals();
  });
  it("shows products and reserves editing controls for managers", () => {
    render(
      <ProductCatalogClient
        workspaceId="workspace-1"
        products={[
          {
            id: "11111111-1111-4111-8111-111111111111",
            workspace_id: "workspace-1",
            name: "Shampoo",
            description: null,
            price: 20,
            currency: "MXN",
            is_active: true,
          },
        ]}
        role="member"
        error={null}
        defaultCurrency="MXN"
      />,
    );
    expect(screen.getByText("Shampoo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add product/i })).not.toBeInTheDocument();
    expect(screen.getByText(/read.only/i)).toBeInTheDocument();
  });

  it("validates and submits a product with the workspace currency", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      data: { id: "1", workspace_id: "workspace-1", name: "Oil", description: null, price: 25, currency: "MXN", is_active: true },
    }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: /add product/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: /create product/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Price must be non-negative");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: /create product/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      name: "Oil", price: 25, currency: "MXN", is_active: true,
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: /create product/i })).not.toBeInTheDocument());
    vi.unstubAllGlobals();
  });
  it("allows admins to edit and deactivate without deleting", async () => {
    const user = userEvent.setup();
    const product = {
      id: "11111111-1111-4111-8111-111111111111", workspace_id: "workspace-1",
      name: "Shampoo", description: null, price: 20, currency: "MXN", is_active: true,
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: true, data: { ...product, name: "Soap" } }))
      .mockResolvedValueOnce(Response.json({ ok: true, data: { ...product, is_active: false } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-1" products={[product]} role="admin" error={null} defaultCurrency="MXN" />);
    await user.click(screen.getByRole("button", { name: "Actions for Shampoo" }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Soap");
    await user.click(screen.getByRole("button", { name: "Save product" }));
    await waitFor(() => expect(fetchMock).toHaveBeenNthCalledWith(1, `/api/products/${product.id}`, expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ name: "Soap", description: null, price: 20, currency: "MXN", is_active: true }),
    })));
    await user.click(screen.getByRole("button", { name: "Actions for Shampoo" }));
    await user.click(await screen.findByRole("menuitem", { name: "Deactivate" }));
    await waitFor(() => expect(fetchMock).toHaveBeenNthCalledWith(2, `/api/products/${product.id}`, expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ is_active: false }),
    })));
    vi.unstubAllGlobals();
  });

  it("keeps the form open when the server rejects a mutation", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(
      { ok: false, error: { code: "validation_error", message: "Invalid product" } }, { status: 422 },
    )));
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    await user.click(screen.getByRole("button", { name: "Add product" }));
    await user.type(screen.getByLabelText("Name"), "Oil");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid product");
    expect(screen.getByRole("button", { name: "Create product" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it.each([
    ["name", "\u001cA\u0085", "Name must contain 2 to 120 characters."],
    ["description", `\ufeff${"D".repeat(1000)}`, "Description is too long."],
    ["price", "\ufeff1", "Price must be non-negative with at most two decimal places."],
    ["currency", "\ufeffMXN", "Currency must be a three-letter code."],
  ])("rejects invalid canonical %s without fetch or storage changes", async (field, value, message) => {
    sessionStorage.setItem("unrelated", "preserved");
    const before = Object.entries(sessionStorage);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductCatalogClient workspaceId="workspace-1" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Oil" } });
    const label = field[0].toUpperCase() + field.slice(1);
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(Object.entries(sessionStorage)).toEqual(before);
  });

  it("uses the same canonical fields for create and edit without stripping interior or non-whitespace text", async () => {
    const product = { id: "p", workspace_id: "workspace-1", name: "Oil", description: null, price: 0, currency: "MXN", is_active: true };
    const fetchMock = vi.fn().mockImplementation(async () => Response.json({ ok: true, data: product }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<ProductCatalogClient workspaceId="workspace-1" products={[product]} role="admin" error={null} defaultCurrency="MXN" />);
    const expected = JSON.stringify({ name: "\ufeffOil\u200b", description: "Inside\u001c\u0085 text\ufeff\u200b", price: 12.5, currency: "MXN", is_active: true });
    for (const editing of [false, true]) {
      if (editing) {
        await user.click(screen.getByRole("button", { name: "Actions for Oil" }));
        await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
      } else {
        fireEvent.click(screen.getByRole("button", { name: "Add product" }));
      }
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "\u001c\ufeffOil\u200b\u0085" } });
      fireEvent.change(screen.getByLabelText("Description"), { target: { value: "\u001cInside\u001c\u0085 text\ufeff\u200b\u0085" } });
      fireEvent.change(screen.getByLabelText("Price"), { target: { value: "\u001c12.50\u0085" } });
      fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "\u001cmxn\u0085" } });
      fireEvent.click(screen.getByRole("button", { name: editing ? "Save product" : "Create product" }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(editing ? 2 : 1));
      await waitFor(() => expect(screen.queryByLabelText("Name")).not.toBeInTheDocument());
      const [path, request] = fetchMock.mock.calls[editing ? 1 : 0];
      expect(path).toBe(editing ? "/api/products/p" : "/api/products");
      expect(request.method).toBe(editing ? "PATCH" : "POST");
      expect(request.body).toBe(expected);
      expect(new Headers(request.headers).has("Idempotency-Key")).toBe(!editing);
      expect(sessionStorage.length).toBe(0);
    }
  });

  it("permits maximum supplementary-character fields in native controls", async () => {
    const user = userEvent.setup();
    render(<ProductCatalogClient workspaceId="w" products={[]} role="owner" error={null} defaultCurrency="MXN" />);
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(screen.getByLabelText("Name")).toHaveAttribute("maxlength", "240");
    expect(screen.getByLabelText("Description")).toHaveAttribute("maxlength", "2000");
  });

  it("checks price boundaries", () => {
    const form = { name: "AB", description: "", price: "0", currency: "mxn", isActive: true };
    expect(validateProductForm(form)).toBeNull();
    expect(validateProductForm({ ...form, price: "99999999.99" })).toBeNull();
    for (const price of ["-0.01", "1.234", "100000000"]) {
      expect(validateProductForm({ ...form, price })).not.toBeNull();
    }
  });
});
