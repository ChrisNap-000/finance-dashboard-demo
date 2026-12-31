import { Badge } from "@/components/ui/badge";

// Marks a transaction that hasn't posted yet; its amount can still change.
// Only rendered when the "Include pending" toggle lets pending rows through.
export function PendingBadge() {
  return (
    <Badge
      variant="outline"
      className="ml-2 h-4 px-1.5 text-[10px] text-muted-foreground"
      title="Not posted yet. The amount can still change."
    >
      Pending
    </Badge>
  );
}
