"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/shared/types/product";
import { mutateProduct } from "@/shared/services/product-mutation";
import { clearCreateAttempt, getCreateAttempt, type CreateAttempt } from "@/shared/services/product-create-attempts";
import { prepareProductInput } from "@/shared/services/product-input";
import { initialProductForm } from "./product-form";
import { ProductCatalogView } from "./product-catalog-view";

interface Props {
  products: Product[];
  workspaceId: string | null;
  role: string;
  defaultCurrency: string;
  error: string | null;
}

export function ProductCatalogClient({ products, workspaceId, role, defaultCurrency, error }: Props): React.ReactElement {
  const router = useRouter();
  const canManage = !!workspaceId && (role === "owner" || role === "admin");
  const [editing, setEditing] = useState<Product | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => initialProductForm(defaultCurrency));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mountedAttempts = useRef(new Map<string, string>());
  const [recovery, setRecovery] = useState<{
    attempt: CreateAttempt; payload: string; workspaceId: string;
  } | null>(null);

  function openForm(product?: Product): void {
    if (inFlight.current) return;
    setEditing(product ?? null);
    setForm(initialProductForm(defaultCurrency, product));
    setMessage(null);
    setRecovery(null);
    setOpen(true);
  }

  async function save(path: string, method: "POST" | "PATCH", serialized: string, replay?: CreateAttempt): Promise<boolean> {
    if (inFlight.current) return false;
    inFlight.current = true;
    setPending(true);
    setMessage(null);
    try {
      let attempt: CreateAttempt | undefined;
      if (method === "POST") {
        if (!workspaceId) throw new Error("Workspace unavailable");
        try {
          attempt = replay ?? await getCreateAttempt(workspaceId, serialized);
          if (!replay && attempt.requiresRecovery && mountedAttempts.current.get(attempt.storageKey) !== attempt.key) {
            setRecovery({ attempt, payload: serialized, workspaceId });
            setMessage("A previous creation may already have completed. Recover previous creation reuses its original key. Check the catalog first: an expired retry key can create another product.");
            return false;
          }
          if (!replay && !attempt.requiresRecovery) mountedAttempts.current.set(attempt.storageKey, attempt.key);
        } catch (error) {
          console.warn("[products] Unable to preserve creation key", error);
          setMessage("Unable to safely save product. Check browser storage and try again.");
          return false;
        }
      }
      const result = await mutateProduct(path, method, serialized, attempt?.key);
      if (!result.ok) {
        setMessage(result.message ?? "Unable to save product.");
        return false;
      }
      if (attempt && workspaceId) {
        mountedAttempts.current.delete(attempt.storageKey);
        if (!clearCreateAttempt(attempt.storageKey)) {
          setRecovery({ attempt, payload: serialized, workspaceId });
          setMessage("Product was saved, but browser storage could not record completion. Recover previous creation replays its original key; check the catalog before recovering an old attempt.");
          router.refresh();
          return false;
        }
      }
      setRecovery(null);
      router.refresh();
      return true;
    } catch {
      setMessage("Network error while saving product.");
      return false;
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (recovery) return;
    const prepared = prepareProductInput(form);
    if (prepared.error !== null) {
      setMessage(prepared.error);
      return;
    }
    const saved = await save(editing ? `/api/products/${editing.id}` : "/api/products", editing ? "PATCH" : "POST", JSON.stringify(prepared.input));
    if (saved) setOpen(false);
  }

  return <ProductCatalogView
    products={products} canManage={canManage} error={error} message={message}
    open={open} editing={editing !== null} form={form} pending={pending} recoveryRequired={recovery !== null}
    onOpen={openForm} onChange={(next) => { if (!inFlight.current) { setForm(next); setRecovery(null); setMessage(null); } }} onSubmit={(event) => void submit(event)}
    onRecover={() => {
      if (recovery && recovery.workspaceId === workspaceId) {
        void save("/api/products", "POST", recovery.payload, recovery.attempt).then((saved) => { if (saved) setOpen(false); });
      }
    }}
    onCancel={() => { if (!inFlight.current) { setOpen(false); setRecovery(null); } }}
    onToggle={(product) => void save(`/api/products/${product.id}`, "PATCH", JSON.stringify({ is_active: !product.is_active }))}
  />;
}
