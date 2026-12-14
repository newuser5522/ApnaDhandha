import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { authRateLimits } from "@/lib/db/schema";
import { hashToken } from "@/lib/security";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export async function consumeLoginAttempt(identifier: string): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = new Date();
  const subjectHash = hashToken(identifier.trim().toLowerCase());

  return db.transaction(async tx => {
    await tx.insert(authRateLimits).values({
      scope: "login",
      subjectHash,
      attempts: 0,
      windowStartedAt: now,
    }).onConflictDoNothing();

    const [bucket] = await tx.select().from(authRateLimits).where(and(
      eq(authRateLimits.scope, "login"),
      eq(authRateLimits.subjectHash, subjectHash),
    )).limit(1).for("update");

    if (!bucket) throw new Error("Could not initialize authentication rate limit.");

    if (bucket.blockedUntil && bucket.blockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.blockedUntil.getTime() - now.getTime()) / 1000)),
      };
    }

    if (bucket.windowStartedAt.getTime() <= now.getTime() - WINDOW_MS) {
      await tx.update(authRateLimits).set({
        attempts: 1,
        windowStartedAt: now,
        blockedUntil: null,
        updatedAt: now,
      }).where(eq(authRateLimits.id, bucket.id));
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const attempts = bucket.attempts + 1;
    if (attempts > MAX_ATTEMPTS) {
      const blockedUntil = new Date(now.getTime() + WINDOW_MS);
      await tx.update(authRateLimits).set({
        attempts,
        blockedUntil,
        updatedAt: now,
      }).where(eq(authRateLimits.id, bucket.id));
      return { allowed: false, retryAfterSeconds: Math.ceil(WINDOW_MS / 1000) };
    }

    await tx.update(authRateLimits).set({ attempts, updatedAt: now })
      .where(eq(authRateLimits.id, bucket.id));
    return { allowed: true, retryAfterSeconds: 0 };
  });
}

export async function clearLoginAttempts(identifier: string): Promise<void> {
  const subjectHash = hashToken(identifier.trim().toLowerCase());
  await db.delete(authRateLimits).where(and(
    eq(authRateLimits.scope, "login"),
    eq(authRateLimits.subjectHash, subjectHash),
  ));
}
