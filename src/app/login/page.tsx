"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
export default function LoginPage() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function signIn(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message); else window.location.href = "/dashboard";
    setBusy(false);
  }
  return <main className="min-h-screen grid place-items-center p-5">
    <form onSubmit={signIn} className="w-full max-w-sm rounded-2xl border bg-white p-8 shadow-sm space-y-5">
      <div><p className="text-sm font-semibold text-blue-700">BUSINESS MANAGEMENT</p><h1 className="text-3xl font-bold mt-2">e-ERP</h1><p className="text-slate-500 mt-1">Masuk ke workspace perusahaan</p></div>
      <label className="block text-sm font-medium">Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-lg border p-3" /></label>
      <label className="block text-sm font-medium">Password<input required type="password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-lg border p-3" /></label>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-slate-900 p-3 font-semibold text-white disabled:opacity-50">{busy ? "Memproses..." : "Masuk"}</button>
      <p className="text-xs text-slate-500">Akun dibuat melalui Supabase Auth. Pendaftaran tenant dilakukan melalui proses onboarding terotorisasi.</p>
    </form>
  </main>;
}
