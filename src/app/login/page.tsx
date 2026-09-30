"use client";

import { signIn } from "next-auth/react";
import { Mail } from "lucide-react";

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#edf5f3] p-6">
      <section className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-panel">
        <div className="mb-8 grid h-11 w-11 place-items-center rounded-md bg-teal text-white"><Mail size={22} /></div>
        <h1 className="text-2xl font-semibold">Outbox</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Sign in to schedule delivery campaigns and follow every email through its lifecycle.</p>
        <button onClick={() => signIn("google", { callbackUrl: "/dashboard" })} className="mt-8 flex w-full items-center justify-center gap-3 rounded-md bg-ink px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800">
          Continue with Google
        </button>
      </section>
    </main>
  );
}
