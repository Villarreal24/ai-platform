"use client";

import { useSyncExternalStore } from "react";
import { formatDateTimeUtc, timeAgo } from "@/shared/utils/formatters";

const emptySubscribe = () => () => {};

/**
 * Shows a UTC-stable label on SSR and first client paint, then switches to relative time after mount
 * so server HTML matches the client and hydration stays clean.
 */
export function RelativeTime({ timestamp }: { timestamp: string }) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const label = isClient ? timeAgo(timestamp) : formatDateTimeUtc(timestamp);
  return <>{label}</>;
}
