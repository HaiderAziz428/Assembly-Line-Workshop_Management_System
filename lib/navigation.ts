import {
  Gauge,
  Package,
  Receipt,
  Search,
  Settings,
  TrendingUp,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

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
  { label: "Stock", href: "/stock", icon: Package },
  { label: "Reports", href: "/reports", icon: TrendingUp },
  { label: "Settings", href: "/settings", icon: Settings },
] as const;

export const PRIMARY_NAV_ITEMS = NAV_ITEMS.filter((i) => i.primary);
export const SECONDARY_NAV_ITEMS = NAV_ITEMS.filter((i) => !i.primary);

export const WORKSHOP_NAME = "Assembly Line";
export const WORKSHOP_TAGLINE = "Car Workshop — Multan";
/** As printed on the standee. */
export const WORKSHOP_LOCATION = "Multan Public School Road, 5 Marla Scheme, Multan";
export const WORKSHOP_PHONE = "0322 4188020";
