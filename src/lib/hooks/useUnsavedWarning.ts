"use client";

import { useEffect } from "react";

/**
 * Shows a native browser "unsaved changes" prompt when the user tries to close the tab or navigate
 * away while `dirty` is true. The browser shows its own built-in message (custom text is ignored
 * by modern browsers for anti-abuse reasons).
 */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Legacy browsers need a truthy returnValue.
      // eslint-disable-next-line no-param-reassign
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}
