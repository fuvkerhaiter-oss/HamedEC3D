"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const ENDPOINT = "/api/visit";
const PING_MS = 240_000; // "online now" = seen in the last 5 min, so a ping every 4 min is enough. Each one is a server call.

function send(payload: Record<string, unknown>) {
  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }))) return;
  } catch {
    /* fall through */
  }
  void fetch(ENDPOINT, { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" }, credentials: "same-origin" }).catch(() => {});
}

/**
 * First-party visitor log (no cookies, no third party): one beacon per page view and a ping every 4 minutes
 * while the tab is visible and somebody is using it (a forgotten open tab sends nothing). Staff pages (/admin, /dev) are never sent. See app/api/visit/route.ts.
 */
export function VisitBeacon() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (!pathname || /^\/(admin|dev)(\/|$)/.test(pathname)) return;
    const ref = first.current ? document.referrer : "";
    first.current = false;
    send({
      t: "view",
      path: pathname,
      ref,
      lang: navigator.language,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen: `${Math.round(screen.width)}x${Math.round(screen.height)}`,
      touch: navigator.maxTouchPoints ?? 0,
    });
  }, [pathname]);

  useEffect(() => {
    if (pathname && /^\/(admin|dev)(\/|$)/.test(pathname)) return;
    let used = false;
    const use = () => {
      used = true;
    };
    const signs = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"] as const;
    signs.forEach((e) => window.addEventListener(e, use, { passive: true }));
    const id = window.setInterval(() => {
      if (used && document.visibilityState === "visible") send({ t: "ping" });
      used = false;
    }, PING_MS);
    return () => {
      window.clearInterval(id);
      signs.forEach((e) => window.removeEventListener(e, use));
    };
  }, [pathname]);

  return null;
}
