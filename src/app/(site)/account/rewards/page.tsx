import type { Metadata } from "next";
import Link from "@/components/SmartLink";
import { redirect } from "next/navigation";
import { AccountNav } from "@/features/account/AccountNav";
import { ClubBoard } from "@/features/club/ClubBoard";
import { readClub } from "@/lib/club/read";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { getAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your rewards", robots: { index: false } };

export default async function AccountRewardsPage() {
  const user = await getAuthUser();
  if (!user) redirect("/club");
  const club = isDbConfigured() ? await readClub(getSql(), user.id) : undefined;
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-3xl text-ink sm:text-4xl">Your rewards</h1>
        <Link href="/club" className="text-sm font-semibold underline underline-offset-4 hover:text-brand">How the club works</Link>
      </div>
      <AccountNav current="/account/rewards" />
      <div className="mt-8"><ClubBoard initial={club} /></div>
    </div>
  );
}
