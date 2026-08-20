import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportError } from "../lib/error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { ThemeProvider } from "@/lib/theme";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "MedFolio — Clinic Management for Filipino Clinics" },
      { name: "description", content: "A modern cloud EMR for small clinics, private practices and freelance doctors in the Philippines. Replace paper records with a secure, mobile-friendly patient system." },
      { property: "og:title", content: "MedFolio — Clinic Management for Filipino Clinics" },
      { property: "og:description", content: "Modern EMR built for Philippine clinics: patients, consultations, prescriptions and lab results across every clinic you practice in." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

const THEME_INIT_SCRIPT = `
(function () {
  try {
    var raw = localStorage.getItem("medfolio:theme");
    var prefs = raw ? JSON.parse(raw) : { mode: "system", accent: "blue" };
    var mode = prefs.mode || "system";
    var accent = prefs.accent || "blue";
    var dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var root = document.documentElement;
    if (dark) root.classList.add("dark");
    root.setAttribute("data-accent", accent);
  } catch (e) {}
})();
`;

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  // Watchdog for a known Radix UI failure mode: while any Dialog / AlertDialog
  // / Popover / DropdownMenu / Select is open, Radix sets
  // document.body.style.pointerEvents = "none" so the backdrop can't be
  // clicked through, and clears it again once that surface closes. If that
  // clear step ever gets skipped — a common cause is React 18 StrictMode's
  // deliberate double-invoke of effects in dev colliding with Radix's
  // internal open-count bookkeeping, or duplicate Radix package versions in
  // node_modules keeping separate counters that never see each other's
  // "closed" — the lock is left stuck forever, and the whole app looks like
  // every button silently does nothing (no error, nothing opens, nothing
  // happens on click) even after a hard reload if it happens during initial
  // mount. This only ever clears the lock when nothing is actually open, so
  // it can't interrupt a real dialog.
  useEffect(() => {
    function clearStuckBodyLock() {
      if (document.body.style.pointerEvents !== "none") return;
      const hasOpenOverlay = document.querySelector(
        '[data-radix-portal] [data-state="open"], [role="dialog"], [role="alertdialog"], [role="listbox"]',
      );
      if (!hasOpenOverlay) document.body.style.removeProperty("pointer-events");
    }
    // Covers the lock already being stuck by the time this mounts (including
    // on a fresh page load).
    const initialCheck = window.setTimeout(clearStuckBodyLock, 300);
    // Covers it happening again later, right after whatever set it.
    const observer = new MutationObserver(() => window.requestAnimationFrame(clearStuckBodyLock));
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });
    return () => {
      window.clearTimeout(initialCheck);
      observer.disconnect();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <Toaster richColors position="top-right" />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
