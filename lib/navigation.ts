import {
  Bell,
  Car,
  CircleUser,
  Gauge,
  Package,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserPlus,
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

/*
 * Search is not a bottom-bar tab: on a phone the header already gives it a
 * full-width box on every screen, and the slot is worth more as the "+".
 */

/**
 * Slots for every screen the project will grow. Most of these link to a
 * placeholder until the phase that owns the screen fills it in.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: Gauge, primary: true },
  { label: "Search", href: "/search", icon: Search },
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
  { label: "Search", href: "/search", icon: Search },
  { label: "Customers", href: "/customers", icon: Users, primary: true },
  { label: "Reminders", href: "/reminders", icon: Bell, primary: true },
  { label: "My account", href: "/account", icon: CircleUser },
] as const;

/**
 * The phone's centre "+" button: every way to start a new record, one tap
 * from any screen. Admin-only entries point at admin-only pages.
 */
const QUICK_ADD_ITEMS: readonly (NavItem & { adminOnly?: boolean })[] = [
  { label: "New job card", href: "/jobs/new", icon: Wrench },
  { label: "Add customer", href: "/customers/new", icon: UserPlus },
  { label: "Add vehicle", href: "/vehicles/new", icon: Car },
  { label: "Record expense", href: "/expenses/new", icon: Wallet, adminOnly: true },
  { label: "Add stock item", href: "/stock/new", icon: Package, adminOnly: true },
] as const;

export function quickAddForRole(role: unknown): readonly NavItem[] {
  const admin = isAdminRole(role);
  return QUICK_ADD_ITEMS.filter((i) => admin || !i.adminOnly);
}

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
