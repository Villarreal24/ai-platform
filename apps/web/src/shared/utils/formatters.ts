/** Format a number as currency (defaults to MXN) */
export function formatCurrency(amount: number, currency = "MXN"): string {
  const safeCurrency = /^[A-Z]{3}$/.test(currency.trim().toUpperCase())
    ? currency.trim().toUpperCase()
    : "MXN";
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: safeCurrency,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** Format positive duration in minutes into a compact label */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return "—";
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/** Format ISO date (or YYYY-MM-DD) to readable string */
export function formatDate(isoDate: string | undefined): string {
  if (isoDate == null || String(isoDate).trim() === "") {
    return "—";
  }
  const trimmed = String(isoDate).trim();
  // Plain calendar dates: parse as UTC so server TZ and browser TZ render the same day (avoids hydration mismatches).
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymd) {
    const y = Number(ymd[1]);
    const mo = Number(ymd[2]);
    const day = Number(ymd[3]);
    const d = new Date(Date.UTC(y, mo - 1, day));
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) {
    return "—";
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Stable label for SSR + first client paint (UTC — matches server and browser). */
export function formatDateTimeUtc(isoTimestamp: string | undefined): string {
  if (isoTimestamp == null || String(isoTimestamp).trim() === "") {
    return "—";
  }
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) {
    return "—";
  }
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

/** Format time "HH:MM" to 12h string (safe for missing or non-string values from API) */
export function formatTime(time: unknown): string {
  if (time == null || time === "") {
    return "N/A";
  }
  const s = typeof time === "string" ? time : String(time);
  const parts = s.split(":");
  if (parts.length < 2) {
    return "N/A";
  }

  const [h, m] = parts.map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return "N/A";
  }
  const period = h >= 12 ? "PM" : "AM";
  const hour = h % 12 || 12;
  return `${hour}:${m.toString().padStart(2, "0")} ${period}`;
}

/** Relative time string (e.g., "2 hours ago") */
export function timeAgo(timestamp: string): string {
  const diff = Date.now() - new Date(timestamp).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
