import type { Db } from "../db/client";
import { listPublicEvents } from "./events";
import { clubStatus, listDeals, loadProgram } from "./service";
import type { ClubData } from "./types";

/** Everything the club pages and the store panel show for one visitor (userId null = signed out). */
export async function readClub(db: Db, userId: string | null): Promise<ClubData> {
  const program = await loadProgram(db);
  const [status, events] = await Promise.all([userId ? clubStatus(db, userId, program) : null, listPublicEvents(db, userId)]);
  return { program, signedIn: userId !== null, status, events, deals: await listDeals(db, status?.level ?? null) };
}
