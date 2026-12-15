import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  registrationChallenges,
  users,
} from "@/lib/db/schema";
import { createSession } from "@/lib/auth";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { createRegisteredWorkspace } from "@/lib/registration";
import { hashEmailCode, isValidEmail, normalizeEmail, safeEqualHex } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const input = body as Record<string, unknown>;
  if (!isValidEmail(input.email) || typeof input.code !== "string" || !/^\d{6}$/.test(input.code)) {
    return jsonError("Enter the email address and the six-digit verification code.");
  }

  const email = normalizeEmail(input.email);
  const verificationCode = input.code as string; // validated as a six-digit string above
  const verification = await db.transaction(async (tx) => {
    // Serialize verification attempts and code consumption for this email.
    const [challenge] = await tx.select().from(registrationChallenges)
      .where(eq(registrationChallenges.email, email))
      .limit(1)
      .for("update");

    if (!challenge || challenge.expiresAt <= new Date() || challenge.attempts >= 5) {
      if (challenge) await tx.delete(registrationChallenges).where(eq(registrationChallenges.id, challenge.id));
      return { status: "expired" as const };
    }

    const actualHash = hashEmailCode(email, verificationCode);
    if (!safeEqualHex(actualHash, challenge.codeHash)) {
      const attempts = challenge.attempts + 1;
      if (attempts >= 5) {
        await tx.delete(registrationChallenges).where(eq(registrationChallenges.id, challenge.id));
        return { status: "expired" as const };
      }
      await tx.update(registrationChallenges)
        .set({ attempts })
        .where(eq(registrationChallenges.id, challenge.id));
      return { status: "invalid" as const };
    }

    const [existing] = await tx.select({ id: users.id }).from(users)
      .where(eq(users.email, email)).limit(1);
    if (existing) {
      await tx.delete(registrationChallenges).where(eq(registrationChallenges.id, challenge.id));
      return { status: "existing" as const };
    }

    const registration = await createRegisteredWorkspace(tx, {
      name: challenge.name,
      email,
      organizationName: challenge.organizationName,
      organizationStateCode: challenge.organizationStateCode,
      organizationGstin: challenge.organizationGstin,
      passwordHash: challenge.passwordHash,
    }, new Date());

    await tx.delete(registrationChallenges)
      .where(eq(registrationChallenges.id, challenge.id));

    return registration;
  });

  if (verification.status === "expired") {
    return jsonError("The verification code has expired or reached its attempt limit. Request a new one.", 410);
  }
  if (verification.status === "invalid") return jsonError("The verification code is incorrect.", 400);
  if (verification.status === "existing") {
    return jsonError("An account with this email already exists. Sign in instead.", 409);
  }

  await createSession(verification.user.id);
  return noStoreJson({
    user: verification.user,
    organization: verification.organization,
    redirectTo: `/workspace/${verification.organization.slug}/dashboard`,
  }, 201);
}
