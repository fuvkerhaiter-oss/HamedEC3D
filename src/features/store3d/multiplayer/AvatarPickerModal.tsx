"use client";

import dynamic from "next/dynamic";
import { useStoreUi } from "../ui-store";

/** Loaded when it is first opened: the store itself starts without it. */
const FittingRoom = dynamic(() => import("../wardrobe/FittingRoom").then((m) => m.FittingRoom), {
  ssr: false,
  loading: () => <div className="fixed inset-0 z-40 grid place-items-center bg-[#071a12] text-sm text-white/80" role="status">Opening the fitting room…</div>,
});

/** The fitting room (../wardrobe): right after entering for the first time, and whenever the shopper wants to change. */
export function AvatarPickerModal() {
  const open = useStoreUi((s) => s.avatarPickerOpen);
  return open ? <FittingRoom /> : null;
}
