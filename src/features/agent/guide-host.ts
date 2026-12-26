"use client";

/** The 3D store tells the chat how to send Goldie, the dog, somewhere. Everywhere else `go` is null and the chat links into the store. */
import { create } from "zustand";

export const useGuideHost = create<{ go: ((to: string) => void) | null }>()(() => ({ go: null }));
