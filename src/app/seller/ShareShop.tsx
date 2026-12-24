"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** The tenant's own link: opens the 3D mall right in front of their shop. */
export function ShareShop({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <input readOnly value={url} aria-label="Link to your shop" onFocus={(e) => e.target.select()} className="admin-input min-w-0 flex-1 font-mono text-sm" />
      <button
        type="button"
        className="btn-primary inline-flex shrink-0 items-center justify-center gap-2 px-5 py-2.5"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch { /* clipboard blocked: the field can still be copied by hand */ }
        }}
      >
        {copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}
        <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
      </button>
    </div>
  );
}
