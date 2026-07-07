import Link from "next/link";
import {
  LayoutGrid,
  Settings,
  ShoppingCart,
  Users,
  UtensilsCrossed,
} from "lucide-react";

export type AdultShellSection = "lunches" | "groceries" | "meals" | "family";

const NAV: {
  key: AdultShellSection;
  label: string;
  href: string;
  icon: typeof LayoutGrid;
}[] = [
  { key: "lunches", label: "Lunches", href: "/lunches", icon: LayoutGrid },
  { key: "groceries", label: "Groceries", href: "/grocery", icon: ShoppingCart },
  { key: "meals", label: "Meals", href: "/meals", icon: UtensilsCrossed },
  { key: "family", label: "Family & lists", href: "/family", icon: Users },
];

/**
 * The persistent adult chrome (slice 13, adult-household handoff): a sidebar
 * on wide screens that collapses to a tab row on small ones. Chrome only —
 * never a permissions boundary (kids keep the plain surfaces; RLS guards the
 * data). Total since the nav-cleanup epic: every adult surface except the
 * kid-styled builder routes renders inside it. Pages outside the four nav
 * sections (Home, Settings, profiles) pass no `active`.
 */
export function AdultShell({
  active,
  householdName,
  userName,
  readyCount = 0,
  children,
}: {
  active?: AdultShellSection;
  householdName: string;
  userName: string;
  readyCount?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="adult-shell min-h-dvh bg-(--ad-paper) text-(--ad-ink)">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col md:flex-row">
        <aside className="shrink-0 border-b border-(--ad-hairline) bg-(--ad-sidebar) md:w-[236px] md:border-b-0 md:border-r">
          <div className="border-b border-(--ad-hairline) px-5 py-4 md:py-6">
            <Link href="/" className="block">
              <span
                className="ad-serif block text-[22px] font-semibold leading-tight"
                data-testid="household-name"
              >
                {householdName}
              </span>
              <span className="text-xs text-(--ad-muted)">
                Weekly food planning
              </span>
            </Link>
          </div>
          <nav
            aria-label="Household sections"
            data-testid="adult-shell-nav"
            className="flex items-center gap-1 overflow-x-auto px-3 py-2 md:flex-col md:items-stretch md:py-4"
          >
            {NAV.map(({ key, label, href, icon: Icon }) => {
              const isActive = key === active;
              return (
                <Link
                  key={key}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  data-testid={`adult-shell-nav-${key}`}
                  className={`flex shrink-0 items-center gap-2.5 rounded-[7px] px-3.5 py-2.5 text-sm transition-colors ${
                    isActive
                      ? "bg-(--ad-card) font-semibold text-(--ad-ink) shadow-card"
                      : "text-(--ad-secondary) hover:bg-(--ad-panel)"
                  }`}
                >
                  <Icon aria-hidden className="h-4 w-4" />
                  {label}
                  {key === "lunches" && readyCount > 0 && (
                    <span className="ml-auto rounded-full bg-(--ad-green) px-2 py-0.5 text-[11px] font-bold text-white">
                      {readyCount}
                    </span>
                  )}
                </Link>
              );
            })}
            {/* Small screens hide the sidebar footer, so Settings rides the
                tab row's trailing edge there instead. */}
            <Link
              href="/settings"
              aria-label="Settings"
              data-testid="adult-shell-settings-mobile"
              className="ml-auto flex shrink-0 items-center gap-2 rounded-[7px] px-3 py-2.5 text-(--ad-secondary) transition-colors hover:bg-(--ad-panel) md:hidden"
            >
              <span
                aria-hidden
                className="flex h-6 w-6 items-center justify-center rounded-full bg-(--ad-green) text-[11px] font-bold text-white"
              >
                {userName.charAt(0).toUpperCase()}
              </span>
              <Settings aria-hidden className="h-4 w-4" />
            </Link>
          </nav>
          <div className="hidden border-t border-(--ad-hairline) px-5 py-4 md:block">
            <Link
              href="/settings"
              data-testid="adult-shell-settings"
              className="group flex items-center gap-2.5 rounded-[7px] transition-colors hover:bg-(--ad-panel)"
            >
              <span
                aria-hidden
                className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-(--ad-green) text-sm font-bold text-white"
              >
                {userName.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                  {userName}
                </span>
                <span className="block text-[11px] text-(--ad-muted)">
                  Adult · full access
                </span>
              </span>
              <Settings
                aria-hidden
                className="h-4 w-4 shrink-0 text-(--ad-muted) transition-colors group-hover:text-(--ad-ink)"
              />
            </Link>
          </div>
        </aside>
        <div className="min-w-0 flex-1 px-5 py-6 md:px-10 md:py-8">
          {children}
        </div>
      </div>
    </div>
  );
}
