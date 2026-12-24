import { NextResponse } from "next/server";
import { deleteCustomerData } from "@/lib/account/delete";
import { expirePublicData } from "@/lib/cache/public-data";
import { CHAMPIONS_TAG } from "@/lib/club/looks";
import { logError } from "@/lib/log";
import { createAdminClient, createClient, getAuthUser } from "@/lib/supabase/server";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { rateLimitedShared } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = user.id;
  if (await rateLimitedShared(`account-delete:${userId}`, 3, 60 * 60_000)) return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });

  if (isDbConfigured()) {
    await deleteCustomerData(getSql(), userId);
    expirePublicData(CHAMPIONS_TAG); // off the champions' stage at once
  }

  // The sign-in itself (email address, Google link) lives in Supabase Auth.
  const admin = createAdminClient();
  if (admin) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) {
      logError("[account delete] could not remove the sign-in", error);
      return NextResponse.json({ error: "Your data is deleted, but your sign-in could not be removed. Please try again, or write to us." }, { status: 500 });
    }
  } else logError("[account delete] no server key: the sign-in stays in Supabase Auth", new Error("SUPABASE_SECRET_KEY missing"));

  // Sign out the user
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    // Continue
  }

  return NextResponse.json({ success: true, message: "Account deleted and personal data cleared." });
}
