import type { Metadata, Viewport } from "next";
import { Nunito, Fira_Code, Quicksand, Newsreader } from "next/font/google";
import { ThemeProvider } from "@/lib/theme/theme-context";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
});

const firaCode = Fira_Code({
  variable: "--font-fira-code",
  subsets: ["latin"],
});

// The market-pager builder's display face (design handoff); scoped there via
// the .market-pager class, not the app default.
const quicksand = Quicksand({
  variable: "--font-quicksand",
  subsets: ["latin"],
});

// The adult shell's serif for headings and numbers (adult-household
// handoff); scoped via the .ad-serif utility inside .adult-shell surfaces.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: "Choremander — Household Chief of Staff",
  description: "Manage your household tasks, schedules, and notes in one place.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  const theme = localStorage.getItem('choremander-theme');
                  if (theme === 'light') {
                    document.documentElement.setAttribute('data-theme', 'light');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body
        className={`${nunito.variable} ${firaCode.variable} ${quicksand.variable} ${newsreader.variable} antialiased`}
      >
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
