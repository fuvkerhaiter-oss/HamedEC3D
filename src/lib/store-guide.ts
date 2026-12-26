/**
 * Where Goldie, the golden dog in the 3D store, can walk ahead of someone. One short text names the goal, the same for
 * the assistant's tool, the chat's button and the link into the store:
 *   product:cat-fountain · shop:shop-2 · shop:shop-2:<product id of the renter> · place:checkout
 */
export const GUIDE_PLACES = {
  entrance: "Main entrance", checkout: "Checkout", gate: "Mall gate", dog: "Golden balloon dog on its stage", champions: "Champions' stage", mirror: "Fitting room (change your clothes)",
  golden: "Golden Avenue (shops 01 to 20)", garden: "Garden Avenue (shops 21 to 40)", welcome: "Court with the giant gifts", fountain: "Fountain and benches", park: "Dog park", wheel: "Lucky wheel",
  claw: "Claw machine", supporters: "Supporters wall", updates: "What's new board",
} as const;
export type GuidePlace = keyof typeof GUIDE_PLACES;

export type Guide = { kind: "product"; slug: string } | { kind: "shop"; shopId: string; productId: string | null } | { kind: "place"; id: GuidePlace };

export function readGuide(to: string | null | undefined): Guide | null {
  const [kind, id = "", more] = (to ?? "").split(":");
  if (kind === "product" && /^[a-z0-9-]{1,120}$/.test(id) && more === undefined) return { kind, slug: id };
  if (kind === "shop" && /^shop-\d{1,3}$/.test(id) && (more === undefined || /^[0-9a-f-]{36}$/.test(more))) return { kind, shopId: id, productId: more ?? null };
  if (kind === "place" && Object.hasOwn(GUIDE_PLACES, id) && more === undefined) return { kind, id: id as GuidePlace };
  return null;
}

/** Into the 3D store, with Goldie waiting to walk ahead. */
export const guideLink = (to: string): string => `/store?goldie=${encodeURIComponent(to)}`;
