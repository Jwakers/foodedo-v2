"use client";

import {
  Book,
  CalendarDays,
  Home,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils/cn";
import { isRecipesSectionPath } from "@/lib/routing/recipes";

type NavigationSection = "home" | "week" | "shopping" | "recipes";

const navigationItems: ReadonlyArray<{
  href: string;
  label: string;
  section: NavigationSection;
  icon: LucideIcon;
}> = [
  { href: "/", label: "Home", section: "home", icon: Home },
  { href: "/week", label: "Week", section: "week", icon: CalendarDays },
  { href: "/shop", label: "Shopping", section: "shopping", icon: ShoppingBag },
  { href: "/recipes", label: "Recipes", section: "recipes", icon: Book },
];

export function AppNavigation() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-4 bottom-(--app-nav-offset) z-40 mx-auto h-(--app-nav-bar-height) max-w-167 rounded-full border border-border bg-paper shadow-[0_4px_20px_#1717171a]"
    >
      <div className="flex h-full w-full items-center px-4.5 py-1.75">
        {navigationItems.map((item) => {
          const isCurrent = isCurrentSection(pathname, item.section);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent ? "page" : undefined}
              className={cn(
                "flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full transition-colors",
                "focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-cadmium",
                isCurrent
                  ? "font-bold text-cadmium"
                  : "font-semibold text-graphite",
              )}
            >
              <Icon aria-hidden="true" className="size-5.5" strokeWidth={2} />
              <span className="text-11 leading-3.5">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function isCurrentSection(pathname: string, section: NavigationSection) {
  if (section === "home") {
    return pathname === "/";
  }

  if (section === "week") {
    return pathname === "/week" || pathname.startsWith("/week/");
  }

  if (section === "shopping") {
    return pathname === "/shop" || pathname.startsWith("/shop/");
  }

  return isRecipesSectionPath(pathname);
}
