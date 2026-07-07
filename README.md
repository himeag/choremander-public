# Choremander

Your household's chief of staff — tasks, schedules, and notes in one place. This is the v2 rebuild.

## Stack

- [Next.js 16](https://nextjs.org) (App Router) + React 19
- TypeScript
- Tailwind CSS 4 (CSS-variable theming, `data-theme` light/dark)
- Vitest + Testing Library (unit) / Playwright (e2e)

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run lint` | Lint with ESLint |
| `npm test` | Unit tests (Vitest, watch) |
| `npm run test:coverage` | Unit tests with coverage |
| `npm run test:e2e` | End-to-end tests (Playwright) |

## Structure

```
src/
  app/              App Router routes
    page.tsx        Homepage
    settings/       Settings page
    layout.tsx      Root layout + ThemeProvider
    globals.css     Theme tokens + Tailwind
  components/       Shared UI components
  lib/theme/        Theme context (light/dark)
tests/
  unit/             Vitest tests
  e2e/              Playwright tests
```
