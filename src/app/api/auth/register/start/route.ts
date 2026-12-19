import { randomInt } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { registrationChallenges, users } from "@/lib/db/schema";
import { sendTransactionalEmail } from "@/lib/email";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { createRegisteredWorkspace, isEmailVerificationDisabled } from "@/lib/registration";
import { hashEmailCode, hashPassword, isValidEmail, isValidIndianStateCode, normalizeEmail } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const input = body as Record<string, unknown>;

  const name = typeof input.name === "string" ? input.name.trim() : "";
  const organizationName = typeof input.organizationName === "string" ? input.organizationName.trim() : "";
  const emailRaw = input.email;
  const password = input.password;
  const organizationStateCode = typeof input.organizationStateCode === "string" ? input.organizationStateCode.trim() : "";
  const organizationGstin = typeof input.organizationGstin === "string" && input.organizationGstin.trim()
    ? input.organizationGstin.trim().toUpperCase() : null;

  if (!name || name.length > 160) return jsonError("Enter your name (up to 160 characters).");
  if (!organizationName || organizationName.length > 180) return jsonError("Enter your business name (up to 180 characters).");
  if (!isValidEmail(emailRaw)) return jsonError("Enter a valid email address.");
  if (!isValidIndianStateCode(organizationStateCode)) return jsonError("Choose your business registration state.");
  if (organizationGstin && (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(organizationGstin) || organizationGstin.slice(0, 2) !== organizationStateCode)) {
    return jsonError("Enter a valid GSTIN matching your selected state, or leave it blank.");
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    return jsonError("Use a password between 12 and 128 characters.");
  }

  const email = normalizeEmail(emailRaw);
  const [existingUser] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existingUser) return jsonError("An account with this email already exists. Sign in instead.", 409);

  if (isEmailVerificationDisabled()) {
    const passwordHash = await hashPassword(password);
    const registration = await db.transaction((tx) => createRegisteredWorkspace(tx, {
      name,
      email,
      organizationName,
      organizationStateCode,
      organizationGstin,
      passwordHash,
    }, null));

    if (registration.status === "existing") {
      return jsonError("An account with this email already exists. Sign in instead.", 409);
    }

    await createSession(registration.user.id);
    return noStoreJson({
      user: registration.user,
      organization: registration.organization,
      verificationRequired: false,
      redirectTo: `/workspace/${registration.organization.slug}/dashboard`,
    }, 201);
  }

  const [recentChallenge] = await db.select({ createdAt: registrationChallenges.createdAt })
    .from(registrationChallenges)
    .where(and(
      eq(registrationChallenges.email, email),
      gt(registrationChallenges.createdAt, new Date(Date.now() - 60_000)),
    ))
    .limit(1);
  if (recentChallenge) return jsonError("Please wait one minute before requesting another code.", 429);

  const code = String(randomInt(100000, 1_000_000));
  const passwordHash = await hashPassword(password);
  const codeHash = hashEmailCode(email, code);
  await db.delete(registrationChallenges).where(eq(registrationChallenges.email, email));
  await db.insert(registrationChallenges).values({
    email,
    name,
    organizationName,
    organizationStateCode,
    organizationGstin,
    passwordHash,
    codeHash,
    expiresAt: new Date(Date.now() + 10 * 60_000),
    attempts: 0,
  });

  let verificationChannel: "email" | "development_code";
  try {
    verificationChannel = await sendTransactionalEmail({
      to: email,
      subject: "Verify your ApnaDhandha account",
      text: `Your ApnaDhandha verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#172033"><h2>Verify your ApnaDhandha account</h2><p>Use this code to finish setting up your business workspace:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px;padding:16px 0">${code}</p><p>This code expires in 10 minutes. Do not share it with anyone.</p></div>`,
    });
  } catch (error) {
    await db.delete(registrationChallenges).where(eq(registrationChallenges.email, email));
    console.error("Registration verification email could not be sent.", error);
    return jsonError("Email verification is temporarily unavailable. Please try again later.", 503);
  }

  return noStoreJson({
    sent: true,
    verificationRequired: true,
    verificationChannel,
    developmentVerificationCode: verificationChannel === "development_code" ? code : undefined,
    expiresInSeconds: 600,
  }, 202);
}
