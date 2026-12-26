"use client";

import { create } from "zustand";
import type { Slot } from "@/lib/club/wardrobe";
import { whenRead } from "./hud/message-time";

export type InteractionTarget =
  | { key: string; kind: "product"; productId: string; label: string }
  | { key: "checkout"; kind: "checkout"; label: string }
  | { key: "lucky-wheel"; kind: "wheel"; label: string }
  | { key: "prize-claw"; kind: "claw"; label: string }
  /** Mall map with every shop (hud/MallDirectory). */
  | { key: "directory"; kind: "directory"; label: string }
  /** The rewards board: opens the club panel (hud/ClubPanel). */
  | { key: "club"; kind: "club"; label: string }
  /** The mirror in the entrance hall: opens the fitting room. */
  | { key: "mirror"; kind: "wardrobe"; label: string }
  /** The champions' stage. */
  | { key: "champions"; kind: "champions"; label: string }
  /** Goldie, the golden dog (goldie/): opens the chat. */
  | { key: "goldie"; kind: "goldie"; label: string }
  | { key: string; kind: "shop"; shopId: string; label: string; rented: boolean }
  /** A shop renter's product on their shelves (wing/TenantProducts). */
  | { key: string; kind: "tenantProduct"; productId: string; shopId: string; label: string };

export type WardrobeTab = Slot | "you" | "champions";

interface StoreUiState {
  /** Player is in control (walking/looking): pointer-locked on desktop, touch controls active on touch. */
  locked: boolean;
  /** Touch controls (joystick, drag-to-look, action buttons) instead of pointer lock + keyboard. */
  touchMode: boolean;
  /** Scene (physics, fonts, assets) finished loading. */
  ready: boolean;
  /** How much of the entrance hall is prepared, 0–1 (moves the loading screen's doors). */
  built: number;
  /** The entrance hall is being drawn (behind the loading screen's doors). */
  hallReady: boolean;
  /** The avenues are built and can be walked into. */
  mallReady: boolean;
  /** What the crosshair is on (exactly one at a time). */
  target: InteractionTarget | null;
  openProductId: string | null;
  /** Rental shop info panel ("Rent this shop"). */
  openShopId: string | null;
  /** Shop renter's product panel (hud/TenantProductPanel). */
  openTenantProduct: { shopId: string; productId: string } | null;
  /** Shop directory (hud/MallDirectory). */
  directoryOpen: boolean;
  /** Rewards club panel (hud/ClubPanel). */
  clubOpen: boolean;
  /** Something with a 3D picture of its own is open (a product's 3D view, the fitting room): the store behind it stops drawing. */
  modelOpen: boolean;
  /** One-shot jump to a place in the store or mall; Player applies each new `seq` once. */
  teleport: { x: number; z: number; yaw: number; seq: number } | null;
  toast: { id: number; text: string } | null;
  /** Set when the browser refuses mouse capture (pointer lock); shown on the entry overlay. */
  lockError: string | null;
  /** Dev-only fixed camera (?cam=x,y,z,yawDeg,pitchDeg) for visual testing; disables player control. */
  inspect: boolean;
  /** The browser dropped the WebGL context (iOS does this under memory pressure or after backgrounding). */
  contextLost: boolean;
  /**
   * Homepage hero embed: "preview" = live 3D picture with a cinematic camera, "entering" = 3D fly-in to the
   * spawn point, "play" = normal store (the /store page is always "play").
   */
  stage: "preview" | "entering" | "play";
  /** Set by the homepage embed: "Leave store" returns to the hero instead of navigating. */
  onLeave: (() => void) | null;
  /** The fitting room (wardrobe/FittingRoom): right after entering, and whenever the shopper wants to change. */
  avatarPickerOpen: boolean;
  /** It has drawn its first picture. Until then it has the device for itself: the store stands still, nothing is built. */
  fittingReady: boolean;
  /** What it opens with; null = the clothes. */
  wardrobeTab: WardrobeTab | null;
  /** True once the shopper has been in the fitting room this visit. */
  avatarChosen: boolean;
  setStage: (stage: "preview" | "entering" | "play") => void;
  showToast: (text: string) => void;
  /** Enter play: pointer lock on desktop; in touch mode simply activates the touch controls. */
  requestLock: () => void;
  /** Leave play (pause / open a UI): exits pointer lock on desktop. */
  releaseLock: () => void;
  setTouchMode: (v: boolean) => void;
  setLocked: (v: boolean) => void;
  setLockError: (msg: string | null) => void;
  setReady: (v: boolean) => void;
  setTarget: (t: InteractionTarget | null) => void;
  openProduct: (id: string | null) => void;
  openShop: (id: string | null) => void;
  openTenantProductPanel: (p: { shopId: string; productId: string } | null) => void;
  openDirectory: (open: boolean) => void;
  openClub: (open: boolean) => void;
  setModelOpen: (open: boolean) => void;
  goTo: (x: number, z: number, yaw: number) => void;
  openAvatarPicker: (open: boolean, tab?: WardrobeTab) => void;
  confirmAvatarChoice: () => void;
  reset: () => void;
}

const initial = { locked: false, touchMode: false, ready: false, built: 0, hallReady: false, mallReady: false, target: null, openProductId: null, openShopId: null, openTenantProduct: null, directoryOpen: false, clubOpen: false, modelOpen: false, teleport: null, toast: null, lockError: null, inspect: false, contextLost: false, stage: "play" as const, onLeave: null, avatarPickerOpen: false, fittingReady: false, wardrobeTab: null, avatarChosen: false };

export const LOCK_ERROR_MESSAGE =
  "Your browser didn't allow mouse capture. Wait a second and click again, or shop from the list view.";
let toastSeq = 0;

export const useStoreUi = create<StoreUiState>()((set, get) => ({
  ...initial,
  requestLock: () => {},
  releaseLock: () => {
    if (!get().touchMode && typeof document !== "undefined" && document.pointerLockElement) document.exitPointerLock();
    else set({ locked: false });
  },
  setTouchMode: (touchMode) => set({ touchMode }),
  setLocked: (locked) => set(locked ? { locked, lockError: null } : { locked }),
  setLockError: (lockError) => set({ lockError }),
  setReady: (ready) => set({ ready }),
  setStage: (stage) => set({ stage }),
  setTarget: (target) => set({ target }),
  openProduct: (openProductId) => set({ openProductId, target: null }),
  openShop: (openShopId) => set({ openShopId, target: null }),
  openTenantProductPanel: (openTenantProduct) => set({ openTenantProduct, target: null }),
  openDirectory: (directoryOpen) => set({ directoryOpen, target: null }),
  openClub: (clubOpen) => set({ clubOpen, target: null }),
  setModelOpen: (modelOpen) => set({ modelOpen }),
  goTo: (x, z, yaw) => set((s) => ({ teleport: { x, z, yaw, seq: (s.teleport?.seq ?? 0) + 1 }, target: null })),
  openAvatarPicker: (avatarPickerOpen, tab) => set({ avatarPickerOpen, fittingReady: false, wardrobeTab: tab ?? null, target: null }),
  confirmAvatarChoice: () => set({ avatarPickerOpen: false, avatarChosen: true }),
  showToast: (text) => {
    const id = ++toastSeq;
    set({ toast: { id, text } });
    whenRead(text, () => set((s) => (s.toast?.id === id ? { toast: null } : s)));
  },
  reset: () => set(initial),
}));
