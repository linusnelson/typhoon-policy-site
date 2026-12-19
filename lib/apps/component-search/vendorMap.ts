/** PriceProbe's offer shape → Component Search's. Pure, so it is unit-tested and safe
 *  to import anywhere; the server half is vendors.ts. */

import type { Offer as ProbeOffer } from "@/lib/apps/price-comparator/types";
import type { Offer } from "@/lib/apps/component-search/types";

/** Site key used by Component Search for each PriceProbe vendor. */
export function vendorSite(vendor: string): string {
  return vendor.toLowerCase();
}

/** The same normalisation the BillForge API applies: no whitespace, upper case. */
export function normalizeQuery(q: string): string {
  return q.replace(/\s+/g, "").toUpperCase();
}

export function toSearchOffer(o: ProbeOffer, query: string): Offer {
  return {
    site: vendorSite(o.vendor),
    seller: o.vendor,
    mpn: o.mpn,
    manufacturer: o.manufacturer || null,
    sku: o.sku || null,
    description: o.description ?? null,
    package: o.packaging ?? null,
    stock: Number.isFinite(o.stock) ? o.stock : null,
    moq: o.moq || null,
    price_breaks: o.priceBreaks.map((b) => ({ qty: b.qty, price: b.unitPrice })),
    currency: o.currency,
    lead_time: o.leadTime ?? null,
    datasheet_url: null,
    product_url: o.productUrl ?? null,
    exact: normalizeQuery(o.mpn) === normalizeQuery(query),
  };
}
