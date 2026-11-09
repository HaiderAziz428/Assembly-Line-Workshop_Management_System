import {
  Bell,
  CircleUser,
  Gauge,
  Package,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { isAdminRole } from "@/lib/permissions";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Shown in the bottom bar on a phone. The rest live behind "More". */
  primary?: boolean;
};

/**
 * Slots for every screen the project will grow. Most of these link to a
 * placeholder until the phase that owns the screen fills it in.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: Gauge, primary: true },
  { label: "Search", href: "/search", icon: Search, primary: true },
  { label: "Jobs", href: "/jobs", icon: Wrench, primary: true },
  { label: "Invoices", href: "/invoices", icon: Receipt, primary: true },
  { label: "Customers", href: "/customers", icon: Users },
  { label: "Reminders", href: "/reminders", icon: Bell },
  { label: "Stock", href: "/stock", icon: Package },
  { label: "Expenses", href: "/expenses", icon: Wallet },
  { label: "Reports", href: "/reports", icon: TrendingUp },
  { label: "Staff", href: "/staff", icon: ShieldCheck },
  { label: "Settings", href: "/settings", icon: Settings },
] as const;

/** The workers' portal: the shop floor, with no money screens. */
export const EMPLOYEE_NAV_ITEMS: readonly NavItem[] = [
  { label: "Jobs", href: "/jobs", icon: Wrench, primary: true },
  { label: "Search", href: "/search", icon: Search, primary: true },
  { label: "Customers", href: "/customers", icon: Users, primary: true },
  { label: "Reminders", href: "/reminders", icon: Bell, primary: true },
  { label: "My account", href: "/account", icon: CircleUser },
] as const;

export function navForRole(role: unknown) {
  const items = isAdminRole(role) ? NAV_ITEMS : EMPLOYEE_NAV_ITEMS;
  return {
    items,
    primary: items.filter((i) => i.primary),
    secondary: items.filter((i) => !i.primary),
  };
}

/**
 * The workshop's identity lives in lib/workshop.ts alongside its bank
 * details; re-exported here because the shell has always imported it from
 * this module.
 */
export {
  WORKSHOP_LOCATION,
  WORKSHOP_NAME,
  WORKSHOP_PHONE,
  WORKSHOP_TAGLINE,
} from "@/lib/workshop";
