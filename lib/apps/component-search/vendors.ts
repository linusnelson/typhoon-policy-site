import "server-only";
import { readCache, writeCache, type CacheRow } from "@/lib/apps/price-comparator/compare";
import { loadVendorSettings } from "@/lib/apps/price-comparator/settings";
import { vendors } from "@/lib/apps/price-comparator/vendors";
import { VendorAuthError } from "@/lib/apps/price-comparator/vendors/types";
import type { SiteResult } from "@/lib/apps/component-search/types";
import { normalizeQuery, toSearchOffer, vendorSite } from "./vendorMap";

/**
 * DigiKey, Mouser and element14 India through their official APIs, using PriceProbe's
 * adapters, its per-org API keys (price_comparator_settings, service-role only) and its
 * 24 h cache (price_comparator_cache, shared, so a part priced in either app is not
 * looked up twice).
 *
 * These run here and not in the BillForge API because the keys are readable only with
 * the service-role key, which the BillForge server must never hold. Callers MUST have
 * checked the component-search grant first.
 */

export interface VendorSite {
  site: string;
  seller: string;
  /** False when the org has no API key for it (set on PriceProbe → API keys). */
  configured: boolean;
}

export async function vendorSites(orgId: string): Promise<VendorSite[]> {
  const settings = await loadVendorSettings(orgId);
  return vendors.map((v) => ({
    site: vendorSite(v.name),
    seller: v.name,
    configured: v.hasCredentials(settings),
  }));
}

/** One SiteResult per vendor for one part: cached where fresh, else fetched live. */
export async function searchVendors(orgId: string, rawQuery: string): Promise<SiteResult[]> {
  const query = normalizeQuery(rawQuery);
  const settings = await loadVendorSettings(orgId);
  const active = vendors.filter((v) => v.hasCredentials(settings));
  const cache = await readCache(
    orgId,
    query,
    active.map((v) => v.name),
  );
  const fresh: CacheRow[] = [];

  const results = await Promise.all(
    vendors.map(async (v): Promise<SiteResult> => {
      const base = { site: vendorSite(v.name), seller: v.name, query };
      if (!v.hasCredentials(settings)) {
        return {
          ...base,
          status: "error",
          error: "No API key set (PriceProbe → API keys)",
          offers: [],
          fetched_at: null,
          cached: false,
        };
      }
      const hit = cache.get(v.name);
      if (hit) {
        return {
          ...base,
          status: "ok",
          error: null,
          offers: hit.offers.map((o) => toSearchOffer(o, query)),
          fetched_at: hit.fetched_at ?? null,
          cached: true,
        };
      }
      try {
        const offers = await v.search(query, settings);
        fresh.push({ vendor: v.name, status: offers.length ? "ok" : "not_found", offers });
        return {
          ...base,
          status: "ok",
          error: null,
          offers: offers.map((o) => toSearchOffer(o, query)),
          fetched_at: new Date().toISOString(),
          cached: false,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          ...base,
          status: "error",
          error: err instanceof VendorAuthError ? message : `Search failed: ${message}`,
          offers: [],
          fetched_at: null,
          cached: false,
        };
      }
    }),
  );
  await writeCache(orgId, query, fresh);
  return results;
}
