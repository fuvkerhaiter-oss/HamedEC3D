"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, UserError } from "@/lib/admin/guard";
import { checkoutOpen } from "@/lib/checkout/service";
import { sendLaunchEmails } from "@/lib/launch/signups";

/**
 * "Send launch email" (super admin). The ONLY way the ordering-opens email is sent. Refused while checkout is closed
 * (same checkoutOpen() as /api/health) and without an email provider; each confirmed address gets it once.
 */
export const sendLaunchEmailAction = adminAction("admins.manage", z.object({ confirm: z.literal("on", { message: "Tick the box to confirm" }) }), async (_i, { session, sql, actor }) => {
  if (session.user.role !== "SUPER_ADMIN") throw new UserError("Only a super admin can send the launch email.");
  let open = false;
  try {
    open = await checkoutOpen(sql);
  } catch {
    open = false;
  }
  try {
    const r = await sendLaunchEmails(sql, actor, { checkoutOpen: open });
    revalidatePath("/admin/launch");
    return { ok: true, message: `Launch email: ${r.sent} sent${r.failed ? `, ${r.failed} failed (click again later to retry them)` : ""}.` };
  } catch (e) {
    throw new UserError((e as Error).message);
  }
});
