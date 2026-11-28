"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { GlassCard } from "@/components/ui/GlassPrimitives";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState(
    token ? "Verifying your email..." : "Missing verification token."
  );

  useEffect(() => {
    if (!token) return;

    apiClient
      .post<{ message: string }>("/auth/verify-email", { token })
      .then((res) => {
        setStatus("success");
        setMessage(res.data.message);
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err instanceof ApiClientError ? err.message : "Verification failed.");
      });
  }, [token]);

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <GlassCard className="text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Email Verification</h1>
        <p
          role={status === "error" ? "alert" : "status"}
          className={`text-sm ${
            status === "success" ? "text-emerald-300" : status === "error" ? "text-rose-300" : "text-slate-300"
          }`}
        >
          {message}
        </p>
        {status !== "loading" && (
          <Link
            href="/auth/login"
            className="inline-block px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
          >
            Go to Sign In
          </Link>
        )}
      </GlassCard>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="max-w-md mx-auto px-4 py-16 text-center text-slate-300">Verifying...</div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
