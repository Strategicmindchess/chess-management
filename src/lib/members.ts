import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/**
 * A verified Student who hasn't been placed in any batch yet — a "Member",
 * shown separately from active Students. Shared so the admin and
 * coordinator member lists (and dashboard counts) never drift apart.
 */
export const MEMBER_WHERE: Prisma.UserWhereInput = {
  role: "STUDENT",
  emailVerified: true,
  OR: [
    { studentProfile: { is: null } },
    { studentProfile: { is: { enrollments: { none: {} } } } },
  ],
};
