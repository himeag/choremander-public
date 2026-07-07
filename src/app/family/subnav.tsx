"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { key: "members", label: "Members", href: "/family" },
  { key: "allergies", label: "Allergies", href: "/family/allergies" },
  { key: "lists", label: "Lunch lists", href: "/family/lists" },
] as const;

/** The Family view's section tabs (nav-cleanup slice 2). */
export function FamilySubnav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Family sections"
      data-testid="family-subnav"
      className="flex gap-1 overflow-x-auto border-b border-(--ad-hairline)"
    >
      {TABS.map(({ key, label, href }) => {
        const isActive = pathname === href;
        return (
          <Link
            key={key}
            href={href}
            aria-current={isActive ? "page" : undefined}
            data-testid={`family-tab-${key}`}
            className={`-mb-px shrink-0 border-b-2 px-3.5 py-2.5 text-sm transition-colors ${
              isActive
                ? "border-(--ad-green) font-semibold text-(--ad-ink)"
                : "border-transparent text-(--ad-secondary) hover:text-(--ad-ink)"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
