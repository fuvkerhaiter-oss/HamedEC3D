import Link from "@/components/SmartLink";
import { ImportLink } from "@/features/seller/ImportLink";

/** A link from the chat to one of our pages. The import page is opened fresh: see ImportLink. */
export function PageLink({ href, onClick, className, children }: { href: string; onClick?: () => void; className?: string; children: React.ReactNode }) {
  if (href === "/seller/products/import") return <ImportLink className={className}>{children}</ImportLink>;
  return <Link href={href} onClick={onClick} className={className}>{children}</Link>;
}
