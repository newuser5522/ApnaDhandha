import { and, eq, gt } from "drizzle-orm";
import { db } from "@/lib/db";
import { memberships, organizations, users } from "@/lib/db/schema";
import { createSession } from "@/lib/auth";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { isValidEmail, normalizeEmail, verifyPassword } from "@/lib/security";
import { clearLoginAttempts, loginBlockStatus, recordLoginFailure } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const input = body as Record<string, unknown>;

  if (!isValidEmail(input.email) || typeof input.password !== "string" || input.password.length > 128) {
    return jsonError("Enter a valid email and password.");
  }

  const email = normalizeEmail(input.email);
  const rateLimit = await loginBlockStatus(email);
  if (rateLimit.blocked) {
    return jsonError("Too many sign-in attempts. Try again in 15 minutes.", 429);
  }
  const [user] = await db.select({
    id: users.id,
    name: users.name,
    email: users.email,
    passwordHash: users.passwordHash,
    status: users.status,
  }).from(users).where(eq(users.email, email)).limit(1);

  const valid = await verifyPassword(input.password, user?.passwordHash ?? "invalid");
  if (!user || user.status !== "active" || !valid) {
    const failure = await recordLoginFailure(email);
    if (failure.blocked) {
      return jsonError("Too many sign-in attempts. Try again in 15 minutes.", 429);
    }
    return jsonError("Email or password is incorrect.", 401);
  }

  const workspace = await db.select({
    slug: organizations.slug,
    name: organizations.name,
    role: memberships.role,
  })
    .from(memberships)
    .innerJoin(organizations, eq(memberships.organizationId, organizations.id))
    .where(and(
      eq(memberships.userId, user.id),
      eq(memberships.status, "active"),
    ))
    .limit(1);

  await clearLoginAttempts(email);
  await createSession(user.id);
  return noStoreJson({
    user: { id: user.id, name: user.name, email: user.email },
    workspaces: workspace,
    redirectTo: workspace[0] ? `/workspace/${workspace[0].slug}/dashboard` : "/",
  });
}
