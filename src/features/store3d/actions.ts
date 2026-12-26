"use client";

import { useCart } from "@/features/cart/cart-store";
import { openGoal, talkToGoldie } from "./goldie/goldie-store";
import { useStoreUi } from "./ui-store";
import { pressClaw } from "./wing/claw-machine";
import { requestSpin } from "./wing/lucky-wheel";

/**
 * Gameplay actions shared by every input layer (keyboard E/C, touch buttons), so desktop and mobile
 * drive exactly the same product panel / cart flow.
 */

/** Interact with what the crosshair is on. Returns false when nothing is targeted. */
export function interactWithTarget(): boolean {
  const ui = useStoreUi.getState();
  if (!ui.locked) return false;
  if (!ui.target) return openGoal(); // beside Goldie at the goal: no need to aim
  if (ui.target.kind === "goldie") {
    if (!openGoal()) talkToGoldie();
    return true;
  }
  if (ui.target.kind === "wheel") {
    requestSpin(); // stays in play: the shopper watches the wheel
    return true;
  }
  if (ui.target.kind === "claw") {
    pressClaw(); // stays in play: the shopper steers the claw with repeated presses
    return true;
  }
  if (ui.target.kind === "shop") ui.openShop(ui.target.shopId);
  else if (ui.target.kind === "tenantProduct") ui.openTenantProductPanel({ shopId: ui.target.shopId, productId: ui.target.productId });
  else if (ui.target.kind === "product") ui.openProduct(ui.target.productId);
  else if (ui.target.kind === "directory") ui.openDirectory(true);
  else if (ui.target.kind === "club") ui.openClub(true);
  else if (ui.target.kind === "wardrobe") ui.openAvatarPicker(true);
  else if (ui.target.kind === "champions") ui.openAvatarPicker(true, "champions");
  else useCart.getState().setOpen(true);
  ui.releaseLock();
  return true;
}

export function openClubFromStore() {
  const ui = useStoreUi.getState();
  ui.openClub(true);
  ui.releaseLock();
}

export function openWardrobeFromStore() {
  const ui = useStoreUi.getState();
  ui.openAvatarPicker(true);
  ui.releaseLock();
}

export function openCartFromStore() {
  useCart.getState().setOpen(true);
  useStoreUi.getState().releaseLock();
}
