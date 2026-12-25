import { AppError } from "./errors";

/**
 * Local mode has no login, so it only answers the person's own devices.
 *
 * - Requests started by another website are refused, so a page open in the same
 *   browser can't read meals or spend AI credit.
 * - The address must be localhost or a private network IP. That stops DNS
 *   rebinding, where an attacker points their own domain at this computer.
 */
export function assertLocalRequest(headers: Headers, allowedHosts = ""): void {
  const fetchSite = headers.get("sec-fetch-site");
  if (fetchSite === "cross-site" || fetchSite === "same-site") {
    throw new AppError("Requests from other websites aren't allowed.", 403);
  }
  const host = hostName(headers.get("host") ?? "");
  const extra = allowedHosts.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!isPrivateHost(host) && !extra.includes(host)) {
    throw new AppError(
      `"${host}" isn't an allowed address. Add it to ALLOWED_HOSTS if you trust it.`,
      403
    );
  }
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
