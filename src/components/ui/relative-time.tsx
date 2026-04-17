"use client";

import { useEffect, useState } from "react";
import { formatDateTimeUtc, timeAgo } from "@/shared/utils/formatters";

/**
 * Shows a UTC-stable label on SSR and first client paint, then switches to relative time after mount
 * so server HTML matches the client and hydration stays clean.
 */
export function RelativeTime({ timestamp }: { timestamp: string }) {
  const [useRelative, setUseRelative] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    setUseRelative(true);
    const id = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, [timestamp]);

  const label = useRelative ? timeAgo(timestamp) : formatDateTimeUtc(timestamp);
  return <>{label}</>;
}
