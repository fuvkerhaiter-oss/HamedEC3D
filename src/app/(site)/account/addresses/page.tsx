import type { Metadata } from "next";
import Link from "@/components/SmartLink";
import { AccountNav } from "@/features/account/AccountNav";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/supabase/server";
import { listCustomerAddresses } from "@/lib/account/addresses";
import { AddressManager } from "@/features/account/AddressManager";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Saved Addresses", robots: { index: false } };

export default async function AccountAddressesPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/account");
  }

  const addresses = await listCustomerAddresses(user.id);

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="eyebrow text-ink-soft">Your account</p>
          <h1 className="mt-1 font-display text-3xl text-ink sm:text-4xl">Saved addresses</h1>
        </div>
        <Link
          href="/account"
          className="text-sm font-semibold text-ink underline decoration-amber decoration-2 underline-offset-4 hover:text-amber"
        >
          ← Back to Account Overview
        </Link>
      </div>

      <AccountNav current="/account/addresses" counts={{ "/account/addresses": addresses.length }} />

      <div className="mt-8">
        <AddressManager initialAddresses={addresses} />
      </div>
    </div>
  );
}
