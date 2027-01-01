import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { ConfirmProvider } from "@/components/ui/confirm";
import { PwaRegister } from "@/components/pwa-register";
import { VersionGuard } from "@/components/version-guard";
import { MaintenanceNotice } from "@/components/maintenance-notice";
import { SpotifyPixel } from "@/components/spotify-pixel";
import { SITE_URL } from "@/lib/site";

// Plus Jakarta Sans: the single geometric-humanist typeface of the "Aurora" UI.
// Body leans on 400–600; headings on 700–800 (see globals h1–h4). --font-display
// maps to --font-sans in globals, so one family covers everything. Self-hosted
// (next/font/local) from the variable latin subset so the build never depends on
// fetching from Google Fonts at build time.
const sans = localFont({
  src: "./fonts/PlusJakartaSans-latin.woff2",
  variable: "--font-sans",
  weight: "400 800",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});
// Caveat: a clean handwritten accent — used sparingly (e.g. the About sign-off).
const cursive = localFont({
  src: "./fonts/Caveat-latin.woff2",
  variable: "--font-cursive",
  weight: "400 700",
  display: "swap",
  fallback: ["cursive"],
});

export const metadata: Metadata = {
  title: "DailyOS — Your life admin, finally handled.",
  description:
    "Drop in receipts, bookings, school letters, screenshots, PDFs and reminders. DailyOS sorts them into tasks, calendar events and a searchable vault.",
  metadataBase: new URL(SITE_URL),
  applicationName: "DailyOS",
  manifest: "/manifest.webmanifest",
  // Default home-screen icon (red/white). Admin accounts override this with the
  // green variant via the (app) layout's generateMetadata — server-rendered, so
  // iOS actually reads it on Add to Home Screen.
  icons: {
    icon: "/icon.svg",
    apple: "/apple-touch-default.png",
  },
  appleWebApp: {
    capable: true,
    title: "DailyOS",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  keywords: [
    "life admin",
    "personal assistant",
    "AI organiser",
    "receipts to tasks",
    "calendar",
    "reminders",
    "family organiser",
  ],
  openGraph: {
    title: "DailyOS — Your life admin, finally handled.",
    description:
      "Drop in receipts, bookings, letters and screenshots. DailyOS turns them into tasks, calendar events and a searchable vault — automatically.",
    type: "website",
    siteName: "DailyOS",
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    title: "DailyOS — Your life admin, finally handled.",
    description:
      "Drop in receipts, bookings, letters and screenshots. DailyOS turns them into tasks, calendar events and a searchable vault — automatically.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Lock the zoom so the layout can't be pinched out to reveal empty space,
  // and so an accidental double-tap doesn't zoom the app like a web page.
  maximumScale: 1,
  userScalable: false,
  // Fill the whole screen on notched phones; we pad for the notch / home
  // indicator ourselves with env(safe-area-inset-*) so nothing is obscured.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7fc" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0f1c" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Apply light/dark before first paint to avoid a flash.
  const themeScript = `(function(){try{var m=localStorage.getItem('dailyos-mode')||'system';var dark=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',dark);var p=sessionStorage.getItem('dailyos-dev-palette');if(p)document.documentElement.setAttribute('data-dev-palette',p);}catch(e){}})();`;

  // Warm up the Supabase connection (DNS + TLS) before the first auth/data
  // fetch fires — shaves a round-trip or two off every cold page load.
  let supabaseOrigin: string | null = null;
  try {
    supabaseOrigin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    /* env not set (build/preview without secrets) — skip the hint */
  }

  return (
    <html
      lang="en"
      className={`${sans.variable} ${cursive.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {supabaseOrigin && (
          <>
            <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={supabaseOrigin} />
          </>
        )}
      </head>
      <body>
        <SpotifyPixel />
        <MaintenanceNotice />
        <ToastProvider>
          <ConfirmProvider>{children}</ConfirmProvider>
        </ToastProvider>
        <PwaRegister />
        <VersionGuard />
      </body>
    </html>
  );
}
