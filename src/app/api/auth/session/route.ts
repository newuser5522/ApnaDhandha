import { getCurrentUser } from "@/lib/auth";
import { noStoreJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  return noStoreJson({ user });
}
