"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarCheck,
  Scissors,
  Package,
  Users,
  BotMessageSquare,
  Settings,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Bookings", href: "/dashboard/bookings", icon: CalendarCheck },
  { label: "Services", href: "/dashboard/services", icon: Scissors },
  { label: "Products", href: "/dashboard/products", icon: Package },
  { label: "Clients", href: "/dashboard/clients", icon: Users },
  // { label: "Payments", href: "/dashboard/payments", icon: CreditCard },
  {
    label: "AI Activity",
    href: "/dashboard/ai-activity",
    icon: BotMessageSquare,
  },
  { label: "Settings", href: "/dashboard/settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <nav className="w-60 min-h-screen bg-surface-raised border-r border-surface-border py-6 px-3 fixed top-0 left-0 z-40 flex flex-col">
      {/* Brand */}
      <div className="flex items-center gap-2 px-3 mb-8">
        <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-brand-500">
          <Sparkles size={18} className="text-primary-foreground" />
        </div>
        <span className="font-display font-bold text-lg text-text-primary">
          NexusAI
        </span>
      </div>

      {/* Navigation */}
      <div className="flex flex-col gap-1 flex-1">
        {navItems.map((item) => {
          const isActive =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(item.href);
          const Icon = item.icon;

          return (
            <Link key={item.href} href={item.href}>
              <div
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm",
                  isActive
                    ? "font-semibold text-text-primary bg-surface-overlay"
                    : "font-normal text-text-secondary",
                  isActive
                    ? "hover:bg-surface-overlay"
                    : "hover:bg-interactive-ghost-hover",
                  "hover:text-text-primary transition-all duration-150 cursor-pointer"
                )}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Footer */}
      <div className="px-3 pt-4 border-t border-surface-border">
        <span className="text-xs text-text-muted">NexusAI v0.1.0</span>
      </div>
    </nav>
  );
}
