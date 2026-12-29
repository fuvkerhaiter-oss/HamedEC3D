import { revalidatePath } from "next/cache";

/** The opening question and the two landing pages: they show products, prices, points and free shops. */
export function revalidateLanding(): void {
  for (const path of ["/", "/shop", "/sell"]) revalidatePath(path);
}
