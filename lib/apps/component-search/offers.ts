import type { Offer } from "@/lib/apps/component-search/types";

/** Unit price at a given order quantity, or null if the part can't be bought at it. */
export function unitPrice(offer: Offer, qty: number): number | null {
  const reachable = offer.price_breaks.filter((b) => b.qty <= qty);
  return reachable.length ? reachable[reachable.length - 1].price : null;
}

export function money(amount: number, currency: string, digits = 4): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${amount.toFixed(digits)} ${currency}`;
  }
}

/** Identifies a listing, so repeats can be dropped and a choice remembered. */
export function offerKey(o: Offer): string {
  return [o.seller, o.mpn, o.sku, o.stock, JSON.stringify(o.price_breaks)].join("|");
}

/**
 * Drop listings that repeat. Aggregators overlap, so the same distributor
 * listing can arrive from more than one of them; the first one seen is kept.
 */
export function distinctOffers(offers: Offer[]): Offer[] {
  const seen = new Set<string>();
  return offers.filter((o) => {
    const key = offerKey(o);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface Filters {
  /** Stock covers the quantity wanted. */
  inStock: boolean;
  /** The listing's part number equals the one searched for. */
  exact: boolean;
  /** The listing has a price at the quantity wanted. */
  priced: boolean;
  /** A currency code, or "" for any. */
  currency: string;
  /** Text the seller's name must contain, or "" for any. */
  seller: string;
  /** Sources whose listings are left out. */
  hiddenSites: string[];
}

export const NO_FILTERS: Filters = {
  inStock: false,
  exact: false,
  priced: false,
  currency: "",
  seller: "",
  hiddenSites: [],
};

export function matches(o: Offer, f: Filters, qty: number): boolean {
  if (f.inStock && (o.stock ?? 0) < qty) return false;
  if (f.exact && !o.exact) return false;
  if (f.priced && unitPrice(o, qty) === null) return false;
  if (f.currency && o.currency !== f.currency) return false;
  if (f.seller && !o.seller.toLowerCase().includes(f.seller.trim().toLowerCase())) return false;
  if (f.hiddenSites.includes(o.site)) return false;
  return true;
}

export type SortBy = "price" | "stock" | "seller";

/**
 * Exact part numbers first. By price: US dollar offers before other
 * currencies (prices in different currencies can't be ranked against each
 * other), then cheapest at the quantity, with unpriced listings last.
 */
export function compareOffers(qty: number, sortBy: SortBy = "price") {
  return (a: Offer, b: Offer) => {
    if (a.exact !== b.exact) return a.exact ? -1 : 1;
    if (sortBy === "stock") return (b.stock ?? -1) - (a.stock ?? -1);
    if (sortBy === "seller") return a.seller.localeCompare(b.seller);
    const pa = unitPrice(a, qty);
    const pb = unitPrice(b, qty);
    if ((pa === null) !== (pb === null)) return pa === null ? 1 : -1;
    if ((a.currency === "USD") !== (b.currency === "USD")) return a.currency === "USD" ? -1 : 1;
    return (pa ?? 0) - (pb ?? 0);
  };
}

/**
 * The offer to suggest for a part: the cheapest priced listing of exactly the
 * requested part number, preferring sellers whose stock covers the quantity.
 * A listing for a different part number is never suggested, only picked by hand.
 */
export function suggestedOffer(offers: Offer[], qty: number): Offer | null {
  const priced = offers
    .filter((o) => o.exact && unitPrice(o, qty) !== null)
    .sort(compareOffers(qty));
  return priced.find((o) => (o.stock ?? 0) >= qty) ?? priced[0] ?? null;
}

export function age(iso: string | null): string {
  if (!iso) return "";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

/** A listing's link, only if it is plain http(s). Links come from other websites, so a
 *  `javascript:` or `data:` URL must never reach an href in the portal. */
export function safeHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}
