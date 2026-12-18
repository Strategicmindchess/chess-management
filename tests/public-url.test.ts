import { afterEach, describe, expect, it, vi } from "vitest";
import { configuredOrigin, publicUrl } from "@/lib/public-url";

const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("public site address", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the host the visitor asked for, not the server's internal address", () => {
    vi.stubEnv("NODE_ENV", "production");
    const r = req("http://localhost:8080/api/auth/clear-session", { host: "localhost:8080", "x-forwarded-host": "smchess.in", "x-forwarded-proto": "https" });
    expect(publicUrl(r, "/login").href).toBe("https://smchess.in/login");
  });

  it("keeps www when the visitor used it", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(publicUrl(req("http://localhost:8080/x", { host: "www.smchess.in" }), "/login").href).toBe("https://www.smchess.in/login");
  });

  it("never sends a visitor to localhost in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "");
    expect(publicUrl(req("http://localhost:8080/x", { host: "localhost:8080" }), "/login").href).toBe("https://smchess.in/login");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    expect(configuredOrigin()).toBe("https://smchess.in");
  });

  it("uses APP_URL for links when it is a real address", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "https://smchess.in/");
    expect(configuredOrigin()).toBe("https://smchess.in");
  });

  it("stays on localhost while developing", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(publicUrl(req("http://localhost:3005/x", { host: "localhost:3005" }), "/login").href).toBe("http://localhost:3005/login");
  });
});
