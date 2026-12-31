"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { SettingsMenu } from "@/components/layout/settings-menu";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import {
  LayoutDashboard,
  Scale,
  TrendingUp,
  Wallet,
  Link2,
  Bot,
  Landmark,
  Home,
  DollarSign,
  Layers,
  PieChart,
  Receipt,
  Target,
  Repeat,
} from "lucide-react";

const navItems = [
  { href: "/ask-claude", label: "Ask Claude", icon: Bot },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/budget", label: "Budget", icon: Target },
  { href: "/monthly-analysis", label: "Monthly Analysis", icon: PieChart },
  { href: "/transactions", label: "Transactions", icon: Receipt },
  { href: "/subscriptions", label: "Subscriptions", icon: Repeat },
  { href: "/investments", label: "Investments", icon: TrendingUp },
  { href: "/investments/holdings", label: "Holdings", icon: Layers },
  { href: "/loans", label: "Loans", icon: Landmark },
  { href: "/mortgage", label: "Mortgage", icon: Home },
  { href: "/net-worth", label: "Net Worth", icon: Scale },
  { href: "/add-balance", label: "Add Balance", icon: Wallet },
  { href: "/connections", label: "Connections", icon: Link2 },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { isDemoMode } = useDemo();

  return (
    <aside className="hidden md:flex md:w-64 md:flex-col border-r border-border bg-sidebar">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-6">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-finance-green">
          <DollarSign className="h-4 w-4 text-white" />
        </div>
        <span className="text-lg font-semibold text-sidebar-foreground">
          Finance
        </span>
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-4">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-sidebar-accent text-finance-green-light"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-border p-4 space-y-1">
        <p className="mb-2 truncate text-xs text-muted-foreground">
          {isDemoMode ? "demo@example.com" : user?.email ?? ""}
        </p>
        <SettingsMenu />
      </div>
    </aside>
  );
}
