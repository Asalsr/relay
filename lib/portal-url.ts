import { apiUrl } from "./api";

// Strip protocol and trailing slash so callers can store the domain in any
// shape ("https://portal.example.com/", "portal.example.com") and we still
// emit a well-formed https:// URL.
function normalizeHost(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
}

export function portalShareUrl(
  token: string,
  customDomain?: string | null,
): string {
  if (customDomain && customDomain.trim().length > 0) {
    const host = normalizeHost(customDomain);
    if (host.length > 0) {
      return `https://${host}/portal/${token}`;
    }
  }
  return apiUrl(`/portal/${token}`);
}

// Basic hostname validation: labels separated by dots, alphanumerics + hyphens,
// no leading/trailing dot, at least one dot. Good enough to catch typos before
// hitting DNS; not a security boundary.
export function isValidPortalDomain(raw: string): boolean {
  const host = normalizeHost(raw);
  if (host.length === 0 || host.length > 253) return false;
  if (!host.includes(".")) return false;
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host);
}
