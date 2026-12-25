import { AppError } from "./errors";

/**
 * Local mode has no login, so it only answers the person's own devices.
 *
 * - Requests started by another website are refused, so a page open in the same
 *   browser can't read meals or spend AI credit.
 *   Browsers leave out Sec-Fetch-Site on plain http network addresses, so the
 *   Origin they send with every cross-site POST is checked as well.
 * - The address must be localhost or a private network IP. That stops DNS
 *   rebinding, where an attacker points their own domain at this computer.
 */
export function assertLocalRequest(headers: Headers, allowedHosts = ""): void {
  const fetchSite = headers.get("sec-fetch-site");
  if (fetchSite === "cross-site" || fetchSite === "same-site") {
    throw new AppError("Requests from other websites aren't allowed.", 403);
  }
  const address = (headers.get("host") ?? "").toLowerCase();
  const host = hostName(address);
  const extra = allowedHosts.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!isPrivateHost(host) && !extra.includes(host)) {
    throw new AppError(
      `"${host}" isn't an allowed address. Add it to ALLOWED_HOSTS if you trust it.`,
      403
    );
  }
  const origin = headers.get("origin");
  if (origin && !isOwnOrigin(origin, address, extra)) {
    throw new AppError("Requests from other websites aren't allowed.", 403);
  }
}

/** Allowed hosts count too, because a proxy may pass on a different Host than the browser used. */
function isOwnOrigin(origin: string, address: string, extra: string[]): boolean {
  if (!URL.canParse(origin)) return false; // Sandboxed pages send "null".
  const { host, hostname } = new URL(origin);
  return host === address || extra.includes(hostname);
}

function hostName(host: string): string {
  return host.toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
}

function isPrivateHost(host: string): boolean {
  if (host === "localhost" || host === "::1") return true;
  const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (!ip) return false;
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return (
    a === 127 ||
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127) // Tailscale and similar private networks
  );
}
