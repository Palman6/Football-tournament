"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError(error.message === "Invalid login credentials" ? "Email or password is wrong." : error.message);
    router.replace("/admin");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mt-6">
      <label className="block text-sm font-medium" htmlFor="email">Email</label>
      <input id="email" type="email" autoComplete="email" required className="field mt-1" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label className="mt-4 block text-sm font-medium" htmlFor="password">Password</label>
      <input id="password" type="password" autoComplete="current-password" required className="field mt-1" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p role="alert" className="mt-3 rounded-md border border-card-red px-3 py-2 text-sm text-card-red">{error}</p>}
      <button className="btn btn-primary mt-5 w-full py-2.5" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
