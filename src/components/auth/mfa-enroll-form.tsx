"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { markSignedIn } from "@/lib/device-lock";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ShieldCheck } from "lucide-react";

export function MfaEnrollForm() {
  const [qrCode, setQrCode] = useState<string>("");
  const [secret, setSecret] = useState<string>("");
  const [factorId, setFactorId] = useState<string>("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [enrolling, setEnrolling] = useState(true);
  const { setMfaEnrollPending } = useAuth();
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();

  const startEnroll = useCallback(async () => {
    try {
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Finance Dashboard",
      });
      if (enrollError) throw enrollError;

      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setFactorId(data.id);
      setEnrolling(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to start enrollment.";
      setError(message);
      setEnrolling(false);
    }
  }, [supabase]);

  // React Strict Mode runs effects twice in development; without this guard
  // that would request two TOTP enrollments.
  const enrollStarted = useRef(false);
  useEffect(() => {
    if (enrollStarted.current) return;
    enrollStarted.current = true;
    startEnroll();
  }, [startEnroll]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { data: challengeData, error: challengeError } =
        await supabase.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challengeData.id,
        code,
      });
      if (verifyError) throw verifyError;

      markSignedIn();
      setMfaEnrollPending(false);
      router.push("/dashboard");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Verification failed.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  if (enrolling) {
    return (
      <Card className="w-full max-w-md">
        <CardContent className="flex items-center justify-center p-8">
          <p className="text-sm text-muted-foreground">Setting up MFA...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-finance-green">
          <ShieldCheck className="h-6 w-6 text-white" />
        </div>
        <CardTitle className="text-2xl">Set Up Two-Factor Auth</CardTitle>
        <CardDescription>
          Scan the QR code with Microsoft Authenticator, then enter the 6-digit
          code to confirm.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {qrCode && (
          <div className="flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- inline data: URL QR code; next/image can't optimize it */}
            <img
              src={qrCode}
              alt="Scan this QR code with your authenticator app"
              className="h-48 w-48 rounded-lg bg-white p-2"
            />
          </div>
        )}

        {secret && (
          <div className="rounded-lg border border-border bg-secondary/50 p-3 text-center">
            <p className="mb-1 text-xs text-muted-foreground">
              Or enter this key manually:
            </p>
            <code className="text-xs font-mono tracking-wider break-all">
              {secret}
            </code>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Verification Code</Label>
            <Input
              id="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              className="text-center text-2xl tracking-widest"
              required
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button
            type="submit"
            className="w-full"
            disabled={loading || code.length !== 6}
          >
            {loading ? "Verifying..." : "Verify & Complete Setup"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
