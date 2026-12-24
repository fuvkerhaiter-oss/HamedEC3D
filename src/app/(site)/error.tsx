"use client";

import Link from "@/components/SmartLink";

/** Any storefront page that fails to render (e.g. database briefly unreachable). Details stay in server logs. */
export default function SiteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-xl flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <title>Something went wrong · WEGO SHIIIP</title>
      <p className="eyebrow text-brand">Something went wrong</p>
      <h1 className="font-display text-4xl leading-tight">This page didn&apos;t load</h1>
      <p className="text-ink-soft">Your cart is safe. Please try again in a moment.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="btn-dark px-6 py-3">
          Try again
        </button>
        <Link href="/catalog" className="btn-outline px-6 py-3">
          Browse the catalog
        </Link>
      </div>
    </div>
  );
}
