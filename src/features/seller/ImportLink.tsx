/**
 * Link to the import page. A normal link on purpose: a page keeps the security rules it was opened with, and only the
 * shop dashboard's own pages may read a Shopify store (sellerSecurityHeaders), so it must be opened fresh.
 */
export function ImportLink({ className, children }: { className?: string; children: React.ReactNode }) {
  // eslint-disable-next-line @next/next/no-html-link-for-pages -- see above
  return <a href="/seller/products/import" className={className}>{children}</a>;
}
