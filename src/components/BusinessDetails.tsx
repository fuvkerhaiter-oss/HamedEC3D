import { Building2, Mail } from "lucide-react";
import type { PublicBusiness } from "@/lib/storefront/settings";
import { IDENTITY_PENDING_SENTENCE } from "@/lib/legal/readiness";

/**
 * Who runs the shop and how to reach them: only what the owner entered in Admin → Settings. The legal identity is
 * shown only once it passes the launch check; until then an honest "being finalised" line, never invented data.
 */
export function BusinessDetails({ business, className = "" }: { business: PublicBusiness; className?: string }) {
  return (
    <section aria-labelledby="business-details" className={`rounded-3xl bg-white p-7 ring-1 ring-line ${className}`}>
      <h2 id="business-details" className="font-display text-2xl">Who we are</h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex gap-3">
          <dt className="sr-only">Company</dt>
          <Building2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" />
          <dd>
            {business.verified ? (
              <>
                <span className="font-semibold text-ink">{business.legalName}</span>
                <span className="block whitespace-pre-line text-ink-soft">{business.address}</span>
                <span className="block font-mono text-xs text-ink-soft">{business.vatExempt ? "TVA non applicable, art. 293 B du CGI" : `VAT ${business.vatNumber}`}{business.rea ? ` · REA ${business.rea}` : ""}{business.rcs ? ` · ${business.rcs}` : ""}{business.siret ? ` · SIRET ${business.siret}` : ""}</span>
              </>
            ) : (
              <span className="text-ink-soft">{IDENTITY_PENDING_SENTENCE}. They will appear here before online ordering opens.</span>
            )}
          </dd>
        </div>
        {business.supportEmail && (
          <div className="flex gap-3">
            <dt className="sr-only">Email</dt>
            <Mail aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" />
            <dd><a href={`mailto:${business.supportEmail}`} className="font-medium text-ink underline">{business.supportEmail}</a></dd>
          </div>
        )}
      </dl>
    </section>
  );
}
