/** What /api/club sends to the browser. Types only: safe to import anywhere. */
import type { PublicEvent } from "./events";
import type { ClubProgram } from "./program";
import type { ClubCode, ClubStatus } from "./service";

export type { ClubCode, ClubStatus, PublicEvent };
export interface ClubData {
  program: ClubProgram;
  signedIn: boolean;
  status: ClubStatus | null;
  deals: ClubCode[];
  events: PublicEvent[];
}
