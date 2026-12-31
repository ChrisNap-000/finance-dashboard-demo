"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { useIsIphone } from "@/hooks/use-is-iphone";
import { useDemo } from "@/components/providers/demo-provider";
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
import { DollarSign, ScanFace } from "lucide-react";
import { takeNotificationTarget } from "@/lib/notification-target";
import { passkeyErrorMessage } from "@/lib/passkey-errors";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { signIn, signInWithPasskey } = useAuth();
  const isIphone = useIsIphone();
  const { enterDemoMode } = useDemo();
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await signIn(email, password);
      if (result.mfaRequired) {
        router.push("/login/mfa");
      } else {
        router.push("/login/mfa-enroll");
      }
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFaceId() {
    setError("");
    setLoading(true);
    try {
      await signInWithPasskey();
      router.push((await takeNotificationTarget()) ?? "/dashboard");
    } catch (err: unknown) {
      setError(passkeyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-finance-green">
          <DollarSign className="h-6 w-6 text-white" />
        </div>
        <CardTitle className="text-2xl">Finance Dashboard</CardTitle>
        <CardDescription>Sign in to your account</CardDescription>
      </CardHeader>
      <CardContent>
        {isIphone && (
          <Button type="button" className="mb-6 w-full" disabled={loading} onClick={handleFaceId}>
            <ScanFace className="h-4 w-4" />
            Sign In with Face ID
          </Button>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
          <Button type="submit" variant={isIphone ? "outline" : "default"} className="w-full" disabled={loading}>
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </form>
        <div className="mt-6">
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">Or</span>
            </div>
          </div>
          <Button
            variant="outline"
            className="mt-4 w-full"
            onClick={enterDemoMode}
          >
            View Demo (no login required)
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
