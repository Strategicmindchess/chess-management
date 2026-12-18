/**
 * The site's public address, for redirects and links.
 *
 * On Railway the server itself runs at http://localhost:8080 behind a proxy, so
 * `request.url` in a route handler points there — a link to it shows
 * "This site can't be reached" on the visitor's device. Use the host the visitor
 * actually asked for (forwarded by the proxy), then APP_URL, then smchess.in.
 */
const FALLBACK = "https://smchess.in";

function isLocal(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(host);
}

/** APP_URL when it's a real public address, else smchess.in (local dev keeps its own). */
export function configuredOrigin(): string {
  const env = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (env && (process.env.NODE_ENV !== "production" || !/\/\/(localhost|127\.0\.0\.1)/i.test(env))) return env;
  return process.env.NODE_ENV === "production" ? FALLBACK : env || "http://localhost:3000";
}

/** The origin the visitor used for this request. */
export function publicOrigin(request: Request): string {
  const h = request.headers;
  const host = (h.get("x-forwarded-host") || h.get("host") || "").split(",")[0].trim();
  if (host && !isLocal(host)) {
    const proto = (h.get("x-forwarded-proto") || "https").split(",")[0].trim();
    return `${proto === "http" ? "http" : "https"}://${host}`;
  }
  if (process.env.NODE_ENV !== "production") return new URL(request.url).origin;
  return configuredOrigin();
}

/** An absolute URL on the public site for `path`. */
export function publicUrl(request: Request, path: string): URL {
  return new URL(path, publicOrigin(request));
}
