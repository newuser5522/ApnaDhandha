"use client";

import { FormEvent, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";

type Mode = "login" | "register";

export function AuthPanel({
  initialMode,
  emailVerificationDisabled = false,
}: {
  initialMode: Mode;
  emailVerificationDisabled?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<"details" | "verify">("details");
  const [form, setForm] = useState({
    name: "",
    organizationName: "",
    organizationStateCode: "",
    organizationGstin: "",
    email: "",
    password: "",
    code: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function changeMode(next: Mode) {
    setMode(next);
    setStep("details");
    setError("");
    setNotice("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const endpoint =
        mode === "login"
          ? "/api/auth/login"
          : step === "details"
            ? "/api/auth/register/start"
            : "/api/auth/register/verify";

      const payload =
        mode === "login"
          ? { email: form.email, password: form.password }
          : step === "details"
            ? {
                name: form.name,
                organizationName: form.organizationName,
                organizationStateCode: form.organizationStateCode,
                organizationGstin: form.organizationGstin,
                email: form.email,
                password: form.password,
              }
            : { email: form.email, code: form.code };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");

      if (mode === "register" && step === "details") {
        if (result.verificationRequired === false) {
          router.replace(result.redirectTo || "/");
          router.refresh();
          return;
        }
        setStep("verify");
        setNotice(result.verificationChannel === "development_code"
          ? `Development verification code: ${result.developmentVerificationCode}. Email delivery is not configured.`
          : "We sent a six-digit verification code to your email. Check your inbox and spam folder.");
        return;
      }

      router.replace(result.redirectTo || "/");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const isRegister = mode === "register";
  const verifying = isRegister && step === "verify";

  return (
    <main className="grid min-h-screen bg-[#f7f8fc] lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden overflow-hidden bg-slate-950 px-12 py-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-32 -top-24 h-96 w-96 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-cyan-400/10 blur-3xl" />
        <Link href="/" className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-500"><Building2 size={22}/></span>
          <span className="text-xl font-bold tracking-tight">ApnaDhandha</span>
        </Link>
        <div className="relative max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-indigo-300">One workspace. Every workflow.</p>
          <h1 className="mt-5 text-5xl font-bold leading-[1.08] tracking-tight">Run your business with clarity.</h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-slate-300">Sales, purchases, stock, GST billing and accounts—connected in one India-first business workspace.</p>
          <div className="mt-10 space-y-4 text-sm text-slate-300">
            {["GST-ready invoicing and customer ledgers", "Inventory, purchase and sales workflows", "Team access with organization-level permissions"].map(item => (
              <div key={item} className="flex items-center gap-3"><CheckCircle2 size={17} className="text-emerald-400"/>{item}</div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-slate-500">Built for Indian businesses · Amounts in INR</p>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-10 flex items-center gap-3 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><Building2 size={20}/></span>
            <span className="text-lg font-bold text-slate-900">ApnaDhandha</span>
          </Link>
          <div className="mb-8">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              {isRegister ? <Building2 size={21}/> : <ShieldCheck size={21}/>}
            </div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              {verifying ? "Verify your email" : isRegister ? "Create your workspace" : "Welcome back"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {verifying
                ? `Enter the verification code sent to ${form.email}.`
                : isRegister
                  ? "Set up your business account. You can invite your team after setup."
                  : "Sign in to continue to your business workspace."}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            {isRegister && emailVerificationDisabled && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm leading-5 text-amber-900">Email verification is temporarily disabled. New accounts are active immediately; use an email address you control.</p>}
            {isRegister && !verifying && <>
              <Field label="Your name" value={form.name} onChange={v => setForm({...form,name:v})} placeholder="Full name" autoComplete="name"/>
              <Field label="Business name" value={form.organizationName} onChange={v => setForm({...form,organizationName:v})} placeholder="e.g. Shree Traders" icon={<Building2 size={16}/>}/>
              <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">Business registration state</span><select required value={form.organizationStateCode} onChange={e=>setForm({...form,organizationStateCode:e.target.value})} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-indigo-500"><option value="">Select state</option>{[["01","Jammu & Kashmir"],["02","Himachal Pradesh"],["03","Punjab"],["04","Chandigarh"],["05","Uttarakhand"],["06","Haryana"],["07","Delhi"],["08","Rajasthan"],["09","Uttar Pradesh"],["10","Bihar"],["11","Sikkim"],["12","Arunachal Pradesh"],["13","Nagaland"],["14","Manipur"],["15","Mizoram"],["16","Tripura"],["17","Meghalaya"],["18","Assam"],["19","West Bengal"],["20","Jharkhand"],["21","Odisha"],["22","Chhattisgarh"],["23","Madhya Pradesh"],["24","Gujarat"],["25","Daman & Diu"],["26","Dadra & Nagar Haveli"],["27","Maharashtra"],["28","Andhra Pradesh"],["29","Karnataka"],["30","Goa"],["31","Lakshadweep"],["32","Kerala"],["33","Tamil Nadu"],["34","Puducherry"],["35","Andaman & Nicobar Islands"],["36","Telangana"],["37","Andhra Pradesh (New)"],["38","Ladakh"]].map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
              <Field label="GSTIN (optional)" required={false} value={form.organizationGstin} onChange={v => setForm({...form,organizationGstin:v.toUpperCase()})} placeholder="15-character GSTIN"/>
            </>}
            {!verifying && <Field label="Email address" value={form.email} onChange={v => setForm({...form,email:v})} placeholder="you@company.com" type="email" autoComplete="email" icon={<Mail size={16}/>}/>}
            {!verifying && <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Password</label>
              <div className="relative">
                <LockKeyhole size={16} className="absolute left-3 top-3.5 text-slate-400"/>
                <input
                  required
                  minLength={isRegister ? 12 : 1}
                  maxLength={128}
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  value={form.password}
                  onChange={e => setForm({...form,password:e.target.value})}
                  placeholder={isRegister ? "At least 12 characters" : "Your password"}
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-11 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
                <button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-3 top-3 text-slate-400">
                  {showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}
                </button>
              </div>
              {isRegister && <p className="mt-1.5 text-xs text-slate-400">Use 12 or more characters.</p>}
            </div>}
            {verifying && <Field label="Six-digit code" value={form.code} onChange={v=>setForm({...form,code:v.replace(/\D/g,"").slice(0,6)})} placeholder="000000" inputMode="numeric" maxLength={6}/>}
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm leading-5 text-emerald-800">{notice}</p>}
            <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
              {busy ? <LoaderCircle size={17} className="animate-spin"/> : verifying ? <ShieldCheck size={17}/> : <ArrowRight size={17}/>}
              {busy ? "Please wait..." : verifying ? "Verify and create workspace" : isRegister ? "Continue" : "Sign in"}
            </button>
            {verifying && <button type="button" onClick={()=>{setStep("details");setForm(f=>({...f,code:""}));setNotice("");setError("");}} className="w-full py-2 text-sm font-medium text-slate-500 hover:text-slate-800">Change registration details</button>}
          </form>

          {!verifying && <p className="mt-7 text-center text-sm text-slate-500">
            {isRegister ? "Already have an account?" : "New to ApnaDhandha?"}{" "}
            <button onClick={()=>changeMode(isRegister ? "login" : "register")} className="font-semibold text-indigo-600 hover:text-indigo-700">
              {isRegister ? "Sign in" : "Create an account"}
            </button>
          </p>}
          <p className="mt-8 text-center text-xs leading-5 text-slate-400">Your business information is private to your workspace. Never share your password or email verification code.</p>
        </div>
      </section>
    </main>
  );
}

function Field({
  label, value, onChange, placeholder, type = "text", autoComplete, icon, inputMode, maxLength, required = true,
}: {
  label: string; value: string; onChange: (value: string) => void; placeholder: string;
  type?: string; autoComplete?: string; icon?: ReactNode; inputMode?: "numeric" | "text"; maxLength?: number; required?: boolean;
}) {
  return <div>
    <label className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
    <div className="relative">
      {icon && <span className="absolute left-3 top-3.5 text-slate-400">{icon}</span>}
      <input
        required={required} type={type} value={value} onChange={e=>onChange(e.target.value)}
        placeholder={placeholder} autoComplete={autoComplete} inputMode={inputMode} maxLength={maxLength}
        className={`w-full rounded-xl border border-slate-200 bg-white py-3 ${icon ? "pl-10" : "px-3"} pr-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10`}
      />
    </div>
  </div>;
}
