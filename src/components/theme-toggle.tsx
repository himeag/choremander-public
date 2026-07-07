'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/theme/theme-context';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      data-testid="theme-toggle"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      className="inline-flex items-center gap-2 rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-input-focus-bg"
    >
      {theme === 'dark' ? (
        <Sun className="h-4 w-4 text-accent-primary" />
      ) : (
        <Moon className="h-4 w-4 text-accent-primary" />
      )}
      <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
    </button>
  );
}
