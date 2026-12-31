export interface PnlNode {
  label: string;
  level: "account" | "type" | "category" | "notes" | "vendor";
  amounts: Record<string, number>;
  total: number;
  children: PnlNode[];
}
