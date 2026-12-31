"use client";

import { useCallback, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

interface PlaidLinkButtonProps {
  connectionType: "bank" | "investment";
  /**
   * Reconnect this existing connection (Plaid Link update mode) instead of
   * linking a new account. The same access token keeps working afterwards,
   * so there's no token exchange.
   */
  connectionId?: number;
  onSuccess: () => void;
  children: React.ReactNode;
  variant?: "outline" | "default" | "destructive";
  size?: "default" | "sm";
}

export function PlaidLinkButton({
  connectionType,
  connectionId,
  onSuccess,
  children,
  variant = "outline",
  size = "default",
}: PlaidLinkButtonProps) {
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const isUpdate = connectionId !== undefined;

  const fetchLinkToken = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/plaid/create-link-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isUpdate ? { connectionId } : { connectionType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setLinkToken(data.link_token);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to create link token";
      setError(message);
      setLoading(false);
    }
  }, [connectionType, connectionId, isUpdate]);

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess: async (publicToken, metadata) => {
      try {
        const res = isUpdate
          ? await fetch(`/api/plaid/connections/${connectionId}`, { method: "PATCH" })
          : await fetch("/api/plaid/exchange-token", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                public_token: publicToken,
                institution: metadata.institution,
                connectionType,
              }),
            });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        onSuccess();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to save connection";
        setError(message);
      } finally {
        setLoading(false);
        setLinkToken(null);
      }
    },
    onExit: () => {
      setLoading(false);
      setLinkToken(null);
    },
  });

  // Open Plaid Link once we have a token
  if (linkToken && ready) {
    open();
  }

  return (
    <div>
      <Button onClick={fetchLinkToken} disabled={loading} variant={variant} size={size}>
        {loading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            {isUpdate ? "Reconnecting..." : "Connecting..."}
          </>
        ) : (
          children
        )}
      </Button>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
