import { and, eq, gt, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { authRateLimits } from "@/lib/db/schema";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

function subjectHash(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

/** Check the existing lock without consuming an attempt. */
export async function loginBlockStatus(email: string): Promise<{ blocked: boolean; retryAfterSeconds: number }> {
  const now = new Date();
  const [row] = await db.select({ blockedUntil: authRateLimits.blockedUntil })
    .from(authRateLimits)
    .where(and(
      eq(authRateLimits.scope, "login"),
      eq(authRateLimits.subjectHash, subjectHash(email)),
      gt(authRateLimits.blockedUntil, now),
    ))
    .limit(1);

  return {
    blocked: Boolean(row?.blockedUntil),
    retryAfterSeconds: row?.blockedUntil
      ? Math.max(1, Math.ceil((row.blockedUntil.getTime() - now.getTime()) / 1000))
      : 0,
  };
}

/** Record only an invalid credential attempt; atomic upsert works across instances. */
export async function recordLoginFailure(email: string): Promise<{ blocked: boolean; retryAfterSeconds: number }> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_MS);
  const blockedUntil = new Date(now.getTime() + WINDOW_MS);
  const nowSql = now.toISOString();
  const windowStartSql = windowStart.toISOString();
  const blockedUntilSql = blockedUntil.toISOString();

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
      attempts: sql`CASE WHEN ${authRateLimits.windowStartedAt} < ${windowStartSql}::timestamptz THEN 1 ELSE ${authRateLimits.attempts} + 1 END`,
      windowStartedAt: sql`CASE WHEN ${authRateLimits.windowStartedAt} < ${windowStartSql}::timestamptz THEN ${nowSql}::timestamptz ELSE ${authRateLimits.windowStartedAt} END`,
      blockedUntil: sql`CASE
        WHEN ${authRateLimits.blockedUntil} > ${nowSql}::timestamptz THEN ${authRateLimits.blockedUntil}
        WHEN ${authRateLimits.windowStartedAt} < ${windowStartSql}::timestamptz THEN NULL
        WHEN ${authRateLimits.attempts} >= ${MAX_FAILED_ATTEMPTS - 1} THEN ${blockedUntilSql}::timestamptz
        ELSE NULL END`,
      updatedAt: now,
    },
  }).returning({ blockedUntil: authRateLimits.blockedUntil });

  const retryAfterSeconds = row?.blockedUntil && row.blockedUntil > now
    ? Math.max(1, Math.ceil((row.blockedUntil.getTime() - now.getTime()) / 1000))
    : 0;
  return { blocked: retryAfterSeconds > 0, retryAfterSeconds };
}

export async function clearLoginAttempts(email: string): Promise<void> {
  await db.delete(authRateLimits).where(and(
    eq(authRateLimits.scope, "login"),
    eq(authRateLimits.subjectHash, subjectHash(email)),
  ));
}
