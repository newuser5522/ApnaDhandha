import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthPanel } from "@/components/auth-panel";
import { isEmailVerificationDisabled } from "@/lib/registration";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect("/");
  return <AuthPanel initialMode="register" emailVerificationDisabled={isEmailVerificationDisabled()}/>;
}
