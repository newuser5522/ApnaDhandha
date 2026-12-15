import { revokeCurrentSession } from "@/lib/auth";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  await revokeCurrentSession();
  return noStoreJson({ success: true });
}
