"use client";

import * as React from "react";

// The LAST-resort error boundary. Unlike (app)/error.tsx, this also catches
// crashes in the root layout / during hydration — the ones that otherwise show
// Next's blank "Application error: a client-side exception" page. It must render
// its own <html>/<body>. We give a real way out: a reload that first clears any
// service-worker caches and unregisters the worker, so a bad cached chunk can't
// keep the app broken across reloads.

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [working, setWorking] = React.useState(false);

  async function hardReload() {
    setWorking(true);
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
      }
    } catch {
      /* ignore — reload anyway */
    }
    // Bypass any cache on the way back in.
    location.reload();
  }

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f6f7fc",
          color: "#15172a",
          fontFamily:
            "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
          padding: "24px",
        }}
      >
        <div style={{ maxWidth: 380, textAlign: "center" }}>
          <div
            style={{
              width: 56,
              height: 56,
              margin: "0 auto 16px",
              borderRadius: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "linear-gradient(135deg, #7c3aed, #3b82f6)",
              color: "#fff",
              fontSize: 28,
            }}
          >
            ⟳
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 8px" }}>
            DailyOS hit a snag
          </h1>
          <p style={{ fontSize: 14, lineHeight: 1.5, color: "#6b6e82", margin: "0 0 20px" }}>
            Something went wrong loading the app. A quick reload clears it out and
            usually fixes it for good.
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              onClick={hardReload}
              disabled={working}
              style={{
                appearance: "none",
                border: "none",
                borderRadius: 12,
                padding: "11px 20px",
                fontSize: 14,
                fontWeight: 600,
                color: "#fff",
                background: "linear-gradient(135deg, #7c3aed, #6366f1 52%, #3b82f6)",
                boxShadow: "0 8px 22px -6px rgba(99,82,237,0.6)",
                cursor: "pointer",
              }}
            >
              {working ? "Reloading…" : "Reload DailyOS"}
            </button>
            <button
              onClick={() => reset()}
              disabled={working}
              style={{
                appearance: "none",
                border: "1px solid #e5e7f2",
                borderRadius: 12,
                padding: "11px 20px",
                fontSize: 14,
                fontWeight: 600,
                color: "#15172a",
                background: "#fff",
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
