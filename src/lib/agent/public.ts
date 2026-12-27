/** Is the assistant switched on for visitors and renters? Public and cached: the pages ask it on every build. */
import { cache } from "react";
import { cachedPublic, STOREFRONT_TAG } from "../cache/public-data";
import { getSql, isDbConfigured } from "../db/client";
import { pauseReason } from "./health";
import { modelReady } from "./model";
import { loadAgentSettings } from "./store";

/** `dog`: he is in the 3D store and walks people along the map, also on days when his voice (the model) rests. */
const OFF = { shoppers: false, renters: false, owner: false, dog: false };

async function load(): Promise<typeof OFF> {
  if (!isDbConfigured()) return OFF;
  const [{ shoppers, renters }, paused] = await Promise.all([loadAgentSettings(getSql()), pauseReason(getSql())]);
  const talks = modelReady() && !paused;
  return { shoppers: talks && shoppers, renters: talks && renters, owner: talks, dog: shoppers };
}
export const getAgentAvailability = cache(cachedPublic("agent-availability-v4", STOREFRONT_TAG, load, { fallback: () => OFF }));
