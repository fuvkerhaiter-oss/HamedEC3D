import type { ShopOrderStatus } from "@/lib/tenants/checkout/rules";

export const STATUS_TONE: Record<ShopOrderStatus, "green" | "amber" | "gray" | "red" | "ink"> = { pending: "gray", paid: "amber", ordered: "ink", shipped: "ink", delivered: "green", cancelled: "gray", refunded: "red" };
