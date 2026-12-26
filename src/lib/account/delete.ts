/** Deletes a customer account: everything personal goes, orders stay without the link (invoices must be kept by law). */
import { leaveClub } from "../club/service";
import { inTx, type Db } from "../db/client";

export async function deleteCustomerData(db: Db, userId: string): Promise<void> {
  await inTx(db, async (tx) => {
    await leaveClub(tx, userId); // points, history and giveaway entries; vouchers stop working
    await tx`delete from public.addresses where user_id = ${userId}`;
    await tx`delete from public.carts where user_id = ${userId}`;
    await tx`delete from public.profiles where id = ${userId}`;
    // Chats with the assistant and what it remembered (the check: these tables came later than this function).
    const [ai] = await tx<{ ready: boolean }[]>`select to_regclass('public.agent_memories') is not null as ready`;
    if (ai?.ready) {
      await tx`delete from public.agent_conversations where user_id = ${userId}`;
      await tx`delete from public.agent_memories where user_id = ${userId}`;
    }
    await tx`update public.orders set user_id = null where user_id = ${userId}`;
  });
}
