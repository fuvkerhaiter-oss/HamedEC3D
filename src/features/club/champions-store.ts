"use client";

/** Who stands on the champions' stage: from the page, and at once from the server after stepping on or off. */
import { create } from "zustand";
import type { Champion } from "@/lib/club/wardrobe";

export const useChampions = create<{ list: readonly Champion[] }>()(() => ({ list: [] }));
