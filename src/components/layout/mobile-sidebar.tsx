"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { SettingsMenu } from "@/components/layout/settings-menu";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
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
  Menu,
  Layers,
  PieChart,
  Receipt,
  Target,
  Repeat,
} from "lucide-react";
import { useState } from "react";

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

export function MobileSidebar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { user } = useAuth();
  const { isDemoMode } = useDemo();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant="ghost" size="icon" className="md:hidden">
            <Menu className="h-5 w-5" />
          </Button>
        }
      />
      <SheetContent side="left" className="w-64 p-0">
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <div className="flex h-16 items-center gap-3 border-b border-border px-6">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-finance-green">
            <DollarSign className="h-4 w-4 text-white" />
          </div>
          <span className="text-lg font-semibold">Finance</span>
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-4">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-accent text-finance-green-light"
                    : "text-foreground hover:bg-accent"
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-4 space-y-1">
          <p className="mb-2 truncate text-xs text-muted-foreground">
            {isDemoMode ? "demo@example.com" : user?.email ?? ""}
          </p>
          <SettingsMenu onLeave={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
