"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PlaidLinkButton } from "./plaid-link-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Landmark, TrendingUp, Trash2, Plus, RefreshCw } from "lucide-react";
import { CONNECTIONS_QUERY_KEY, useConnections } from "@/hooks/use-connections";
import {
  connectionHealth,
  timeAgo,
  type ConnectionHealth,
  type PlaidConnection,
} from "@/lib/connection-health";
import { cn } from "@/lib/utils";

const HEALTH_BADGE: Record<ConnectionHealth, { label: string; className: string } | null> = {
  reauth: { label: "Reconnect needed", className: "bg-finance-red/15 text-finance-red" },
  error: { label: "Sync error", className: "bg-finance-orange/15 text-finance-orange" },
  stale: { label: "Not syncing", className: "bg-finance-orange/15 text-finance-orange" },
  unknown: null,
  ok: { label: "OK", className: "bg-finance-green/15 text-finance-green-light" },
};

function SyncStatus({ conn }: { conn: PlaidConnection }) {
  const health = connectionHealth(conn);
  const badge = HEALTH_BADGE[health];
  return (
    <div className="space-y-1">
      {badge && <Badge className={badge.className}>{badge.label}</Badge>}
      <p className={cn("text-xs", health === "stale" ? "text-finance-orange" : "text-muted-foreground")}>
        {conn.last_synced_at ? `Synced ${timeAgo(conn.last_synced_at)}` : "No sync recorded yet"}
      </p>
      {conn.last_error_code && (
        <p className="max-w-[16rem] text-xs text-muted-foreground" title={conn.last_error_message ?? undefined}>
          {conn.last_error_code}
          {conn.last_error_at ? ` · ${timeAgo(conn.last_error_at)}` : ""}
        </p>
      )}
    </div>
  );
}

export function ConnectionsManager() {
  const queryClient = useQueryClient();
  const { data: connections = [], isLoading: loading } = useConnections();
  const [removing, setRemoving] = useState<number | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: CONNECTIONS_QUERY_KEY });

  const handleRemove = async (id: number) => {
    if (!confirm("Disconnect this account? The GitHub Actions will no longer sync from it.")) {
      return;
    }
    setRemoving(id);
    try {
      const res = await fetch(`/api/plaid/connections/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await refresh();
      }
    } catch {
      // error handled by UI
    } finally {
      setRemoving(null);
    }
  };

  const activeConnections = connections.filter((c) => c.status === "active");
  const disconnected = connections.filter((c) => c.status === "disconnected");

  return (
    <div className="space-y-6">
      {/* Connect buttons */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Connect New Account</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <PlaidLinkButton connectionType="bank" onSuccess={refresh}>
            <Landmark className="mr-2 h-4 w-4" />
            <Plus className="mr-1 h-3 w-3" />
            Bank Account
          </PlaidLinkButton>
          <PlaidLinkButton connectionType="investment" onSuccess={refresh}>
            <TrendingUp className="mr-2 h-4 w-4" />
            <Plus className="mr-1 h-3 w-3" />
            Investment Account
          </PlaidLinkButton>
        </CardContent>
      </Card>

      {/* Active connections */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Connections</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="h-32 animate-pulse rounded bg-secondary" />
          ) : activeConnections.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active connections. Connect a bank or investment account above.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Institution</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Sync status</TableHead>
                  <TableHead className="w-[80px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {activeConnections.map((conn) => {
                  const health = connectionHealth(conn);
                  return (
                    <TableRow key={conn.id}>
                      <TableCell className="font-medium">
                        {conn.institution_name}
                        <p className="text-xs font-normal text-muted-foreground">
                          Connected{" "}
                          {new Date(conn.inserted_at).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {conn.connection_type === "bank" ? "Bank" : "Investment"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <SyncStatus conn={conn} />
                        {health === "reauth" && (
                          <div className="mt-2">
                            <PlaidLinkButton
                              connectionType={conn.connection_type}
                              connectionId={conn.id}
                              onSuccess={refresh}
                              variant="default"
                              size="sm"
                            >
                              <RefreshCw className="mr-1 h-3 w-3" />
                              Reconnect
                            </PlaidLinkButton>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemove(conn.id)}
                          disabled={removing === conn.id}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {activeConnections.some((c) => connectionHealth(c) === "stale") && (
            <p className="mt-3 text-xs text-muted-foreground">
              &ldquo;Not syncing&rdquo; means no successful sync for longer than the schedule allows (2 days for
              banks, 8 days for investments). Check the GitHub Actions runs.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Disconnected (history) */}
      {disconnected.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base text-muted-foreground">
              Disconnected
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableBody>
                {disconnected.map((conn) => (
                  <TableRow key={conn.id} className="opacity-50">
                    <TableCell>{conn.institution_name}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {conn.connection_type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      Disconnected
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
