import { createHash } from "node:crypto";
export function certificateSerial(studentId: string, batchId: string) {
  return `SMC-${createHash("sha256").update(`${studentId}:${batchId}`).digest("hex").slice(0, 24).toUpperCase()}`;
}
