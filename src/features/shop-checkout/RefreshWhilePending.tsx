"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Looks again every 2 seconds, for a minute, until Stripe's confirmation has arrived. */
export function RefreshWhilePending() {
  const router = useRouter();
  useEffect(() => {
    let left = 30;
    const t = setInterval(() => {
      if (left-- <= 0) return clearInterval(t);
      router.refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
