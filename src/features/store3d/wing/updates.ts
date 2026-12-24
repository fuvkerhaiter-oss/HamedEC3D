/**
 * Content of the updates display in the entrance hall (UpdatesBoard). Everything on it works in the store today: only
 * list something here once shoppers can really use it.
 */
export interface UpdateItem {
  title: string;
  text: string;
}

/** Shown instead of PHOTOS as soon as at least one product has its real 3D model. */
export const PRODUCTS_3D: UpdateItem = { title: "Products in 3D", text: "Turn a product around before you buy it." };
export const PHOTOS: UpdateItem = { title: "Every photo in store", text: "Aim at a product to flip through its photos." };

/** Main screen, two columns. */
export const UPDATES: { fresh: UpdateItem[]; more: UpdateItem[] } = {
  fresh: [
    { title: "The mall", text: "40 shops on two avenues, a fountain and a pet park." },
    { title: "Mall map", text: "Pin any shop and follow the way on the floor." },
    { title: "Customer accounts", text: "Your orders and addresses in one place." },
    PHOTOS,
  ],
  more: [
    { title: "Shop together", text: "See other shoppers walk and fill their trolleys." },
    { title: "Voice in rooms", text: "Talk with the shoppers in your room." },
    { title: "Rent a shop", text: "Brands open their own shop and sell in it." },
    { title: "EUR & USD prices", text: "Switch market for prices in your currency." },
  ],
};

/** Minimal gold icon drawn for each club feature (see UpdatesBoard). */
export type UpdateIcon = "levels" | "points" | "promo" | "coupon" | "gift";

/** Left screen: the rewards club (features/club). Aiming at the display opens it. */
export const CLUB_FEATURES: (UpdateItem & { icon: UpdateIcon })[] = [
  { icon: "levels", title: "Levels", text: "Move up as you shop, explore and play." },
  { icon: "points", title: "Points on every order", text: "Trade them for money off your next one." },
  { icon: "promo", title: "Member deals", text: "Offers that only club members can use." },
  { icon: "coupon", title: "Vouchers and codes", text: "Your own codes, ready at checkout." },
  { icon: "gift", title: "Giveaways and events", text: "Free entry for members. See what's on." },
];
