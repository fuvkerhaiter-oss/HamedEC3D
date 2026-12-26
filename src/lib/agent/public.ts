/** Is the assistant switched on for visitors and renters? Public and cached: the pages ask it on every build. */
import { cache } from "react";
import { cachedPublic, STOREFRONT_TAG } from "../cache/public-data";
import { getSql, isDbConfigured } from "../db/client";
import { modelReady } from "./model";
import { loadAgentSettings } from "./store";

const OFF = { shoppers: false, renters: false };

async function load(): Promise<typeof OFF> {
  if (!isDbConfigured() || !modelReady()) return OFF;
  const { shoppers, renters } = await loadAgentSettings(getSql());
  return { shoppers, renters };
}
export const getAgentAvailability = cache(cachedPublic("agent-availability-v1", STOREFRONT_TAG, load, { fallback: () => OFF }));
