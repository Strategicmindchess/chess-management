import "server-only";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { BUCKET_NAME, s3Client } from "@/lib/s3";
import { parseSpotlight, spotlightIsOn, type Spotlight } from "@/lib/spotlight-data";

/**
 * The student honoured on every dashboard (Student of the Year).
 *
 * The name, photo and results are a child's personal details, so they live in
 * the private file storage and never in this code. To honour someone else,
 * upload a new photo and replace the file below; `from` and `until` decide how
 * long the card shows, and it goes away by itself.
 */
const KEY = "site/student-of-the-year.json";
const FRESH_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const TIMEOUT_MS = 2_500;

let kept: Spotlight | null = null;
let nextLook = 0;
let looking: Promise<void> | null = null;

async function look() {
  try {
    const res = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: KEY }), { abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
    kept = parseSpotlight(JSON.parse((await res.Body?.transformToString()) ?? "null"));
    nextLook = Date.now() + FRESH_MS;
  } catch (e) {
    // No file = nobody to honour. Any other problem: keep what we had and try again soon.
    const missing = (e as { name?: string }).name === "NoSuchKey";
    if (missing) kept = null;
    else console.error("[spotlight]", (e as Error).message);
    nextLook = Date.now() + (missing ? FRESH_MS : RETRY_MS);
  }
}

/** Who to show now, or null. Never throws and never holds a dashboard up for long. */
export async function getSpotlight(): Promise<Spotlight | null> {
  if (Date.now() >= nextLook) {
    looking ??= look().finally(() => (looking = null));
    // Only the very first visitor waits; later ones get the kept copy at once.
    if (!kept) await looking;
  }
  return kept && spotlightIsOn(kept, new Date()) ? kept : null;
}
