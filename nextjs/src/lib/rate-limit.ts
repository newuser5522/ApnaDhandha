import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { authRateLimits } from "@/lib/db/schema";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function subjectHash(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

/**
 * Persistent, cross-instance login throttling. The unique (scope, subject_hash)
 * constraint and atomic upsert prevent parallel requests from bypassing limits.
 */
export async function consumeLoginAttempt(email: string): Promise<{ allowed: boolean; attempts: number; retryAfterSeconds: number }> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_MS);
  const blockedUntil = new Date(now.getTime() + WINDOW_MS);

  const [row] = await db.insert(authRateLimits).values({
    scope: "login",
    subjectHash: subjectHash(email),
    attempts: 1,
    windowStartedAt: now,
    blockedUntil: null,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: [authRateLimits.scope, authRateLimits.subjectHash],
    set: {
      attempts: sql`CASE WHEN ${authRateLimits.windowStartedAt} < ${windowStart} THEN 1 ELSE ${authRateLimits.attempts} + 1 END`,
      windowStartedAt: sql`CASE WHEN ${authRateLimits.windowStartedAt} < ${windowStart} THEN ${now} ELSE ${authRateLimits.windowStartedAt} END`,
      blockedUntil: sql`CASE
        WHEN ${authRateLimits.blockedUntil} > ${now} THEN ${authRateLimits.blockedUntil}
        WHEN ${authRateLimits.windowStartedAt} < ${windowStart} THEN NULL
        WHEN ${authRateLimits.attempts} >= ${MAX_ATTEMPTS - 1} THEN ${blockedUntil}
        ELSE NULL END`,
      updatedAt: now,
    },
  }).returning({ attempts: authRateLimits.attempts, blockedUntil: authRateLimits.blockedUntil });

  const retryAfterSeconds = row?.blockedUntil && row.blockedUntil > now
    ? Math.max(1, Math.ceil((row.blockedUntil.getTime() - now.getTime()) / 1000))
    : 0;
  return { allowed: retryAfterSeconds === 0, attempts: row?.attempts ?? 1, retryAfterSeconds };
}

export async function clearLoginAttempts(email: string): Promise<void> {
  await db.delete(authRateLimits).where(eq(authRateLimits.subjectHash, subjectHash(email)));
}
