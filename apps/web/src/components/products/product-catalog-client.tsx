"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/shared/types/product";
import { mutateProduct } from "@/shared/services/product-mutation";
import { clearCreateAttempt, getCreateAttempt, type CreateAttempt } from "@/shared/services/product-create-attempts";
import { prepareProductInput } from "@/shared/services/product-input";
import { initialProductForm, type ProductFormState } from "./product-form";
import { ProductCatalogView } from "./product-catalog-view";

interface Props {
  products: Product[];
  workspaceId: string | null;
  role: string;
  defaultCurrency: string;
  error: string | null;
}

type Recovery = { attempt: CreateAttempt; payload: string; workspaceId: string };
type UncertainCreation = Recovery & { form: ProductFormState };
const RECOVERY_WARNING = "A previous creation may already have completed. Recover previous creation reuses its original key. Check the catalog first: an expired retry key can create another product.";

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
  const unresolvedCreations = useRef(new Map<string, UncertainCreation>());
  const confirmedSeparateWorkspace = useRef<string | null>(null);
  const [recovery, setRecovery] = useState<Recovery | UncertainCreation | null>(null);

  function offerRecovery(creation: UncertainCreation): void {
    setForm(creation.form);
    setRecovery(creation);
    setMessage(`${RECOVERY_WARNING} Start a separate creation only if you intend to add a different product.`);
  }

  function openForm(product?: Product): void {
    if (inFlight.current) return;
    confirmedSeparateWorkspace.current = null;
    setEditing(product ?? null);
    setOpen(true);
    const unresolved = !product && workspaceId ? unresolvedCreations.current.get(workspaceId) : undefined;
    if (unresolved) {
      offerRecovery(unresolved);
    } else {
      setForm(initialProductForm(defaultCurrency, product));
      setMessage(null);
      setRecovery(null);
    }
  }

  function rememberUncertainCreation(attempt: CreateAttempt | undefined, payload: string): void {
    if (!attempt || !workspaceId) return;
    const previous = unresolvedCreations.current.get(workspaceId);
    const creation = previous?.attempt.key === attempt.key ? previous : { attempt, payload, workspaceId, form };
    unresolvedCreations.current.set(workspaceId, creation);
    confirmedSeparateWorkspace.current = null;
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
          const separateCreation = confirmedSeparateWorkspace.current === workspaceId;
          if (!replay && attempt.requiresRecovery && (separateCreation || mountedAttempts.current.get(attempt.storageKey) !== attempt.key)) {
            const unresolved = unresolvedCreations.current.get(workspaceId);
            if (separateCreation && unresolved?.attempt.key === attempt.key) {
              offerRecovery(unresolved);
            } else {
              setRecovery({ attempt, payload: serialized, workspaceId });
              setMessage(RECOVERY_WARNING);
            }
            return false;
          }
          if (!replay && !attempt.requiresRecovery) mountedAttempts.current.set(attempt.storageKey, attempt.key);
        } catch (error) {
          console.warn("[products] Unable to preserve creation key", error);
          setMessage("Unable to safely save product. Check browser storage and try again.");
          return false;
        }
      }
      let result: Awaited<ReturnType<typeof mutateProduct>>;
      try {
        result = await mutateProduct(path, method, serialized, attempt?.key);
      } catch {
        rememberUncertainCreation(attempt, serialized);
        setMessage("Network error while saving product.");
        return false;
      }
      if (!result.ok) {
        if (result.uncertain) rememberUncertainCreation(attempt, serialized);
        setMessage(result.message);
        return false;
      }
      if (attempt && workspaceId) {
        mountedAttempts.current.delete(attempt.storageKey);
        if (unresolvedCreations.current.get(workspaceId)?.attempt.key === attempt.key) {
          unresolvedCreations.current.delete(workspaceId);
        }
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
    const payload = JSON.stringify(prepared.input);
    const unresolved = !editing && workspaceId ? unresolvedCreations.current.get(workspaceId) : undefined;
    if (unresolved && unresolved.payload !== payload && confirmedSeparateWorkspace.current !== workspaceId) {
      offerRecovery(unresolved);
      return;
    }
    const saved = await save(editing ? `/api/products/${editing.id}` : "/api/products", editing ? "PATCH" : "POST", payload);
    if (saved) setOpen(false);
  }

  const canStartSeparate = recovery !== null && "form" in recovery && recovery.workspaceId === workspaceId;
  return <ProductCatalogView
    products={products} canManage={canManage} error={error} message={message}
    open={open} editing={editing !== null} form={form} pending={pending} recoveryRequired={recovery !== null}
    onOpen={openForm} onChange={(next) => { if (!inFlight.current && !canStartSeparate) { setForm(next); setRecovery(null); setMessage(null); } }} onSubmit={(event) => void submit(event)}
    onStartSeparate={canStartSeparate ? () => {
      if (inFlight.current) return;
      confirmedSeparateWorkspace.current = workspaceId;
      setForm(initialProductForm(defaultCurrency));
      setRecovery(null);
      setMessage(null);
    } : undefined}
    onRecover={() => {
      if (recovery && recovery.workspaceId === workspaceId) {
        void save("/api/products", "POST", recovery.payload, recovery.attempt).then((saved) => { if (saved) setOpen(false); });
      }
    }}
    onCancel={() => { if (!inFlight.current) { setOpen(false); setRecovery(null); } }}
    onToggle={(product) => void save(`/api/products/${product.id}`, "PATCH", JSON.stringify({ is_active: !product.is_active }))}
  />;
}
