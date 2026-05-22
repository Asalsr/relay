// Small helpers for time-tracking displays and math.

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Compact hours display for summaries — e.g. "3.5h" or "0.25h".
export function formatHours(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0h";
  const hours = seconds / 3600;
  if (hours >= 10) return `${Math.round(hours)}h`;
  return `${hours.toFixed(hours < 1 ? 2 : 1)}h`;
}

// Parse a user-typed duration like "1.5", "1:30", "90m", "1h30m" into seconds.
// Returns null if the input is empty/invalid.
export function parseDurationInput(raw: string): number | null {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return null;

  // Pure number → hours
  if (/^\d+(\.\d+)?$/.test(s)) {
    return Math.round(parseFloat(s) * 3600);
  }

  // HH:MM or HH:MM:SS
  const colon = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (colon) {
    const h = parseInt(colon[1], 10);
    const m = parseInt(colon[2], 10);
    const sec = colon[3] ? parseInt(colon[3], 10) : 0;
    return h * 3600 + m * 60 + sec;
  }

  // "1h30m" / "90m" / "45s"
  const re = /(\d+(?:\.\d+)?)\s*(h|m|s)/g;
  let total = 0;
  let matched = false;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    matched = true;
    const n = parseFloat(m[1]);
    if (m[2] === "h") total += n * 3600;
    else if (m[2] === "m") total += n * 60;
    else total += n;
  }
  if (matched) return Math.round(total);

  return null;
}

export function computeEarnings(
  seconds: number,
  hourlyRate: number | null | undefined,
): number {
  if (!hourlyRate || hourlyRate <= 0 || !seconds) return 0;
  return (seconds / 3600) * hourlyRate;
}
