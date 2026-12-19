/** Browser client for component search. The backend is part of the BillForge API
 *  (repo document-generation-tes, `api/component_search/`, routes under
 *  /api/component-search), so it lives at the same NEXT_PUBLIC_BILLFORGE_API_URL and
 *  the CSP's connect-src already allows it. Its grant is separate: `component-search`.
 *
 *  Identity is the portal's Supabase session, sent as `Authorization: Bearer`. A 401 or
 *  403 is shown on the page; it never signs the portal out. */

import { createClient } from "@/lib/supabase/client";
import { readEvents } from "@/lib/apps/component-search/sse";
import type { SiteResult } from "@/lib/apps/component-search/types";

const BASE =
  (process.env.NEXT_PUBLIC_BILLFORGE_API_URL || "http://localhost:8000") +
  "/api/component-search";

export interface Site {
  site: string;
  seller: string;
}

export interface BomResponse {
  /** Per normalised part number, the sites that have answered so far. */
  results: Record<string, SiteResult[]>;
  /** Parts still being fetched: ask again with just these. */
  pending: string[];
}

export class SearchApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    const here = window.location.pathname + window.location.search;
    window.location.replace(`/login?redirect=${encodeURIComponent(here)}`);
    throw new SearchApiError("Your session has ended. Sign in again.", 401);
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { ...init, headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new SearchApiError("Can't reach the search service.", 0);
  }
  if (!response.ok) throw await readError(response);
  return response;
}

async function readError(response: Response): Promise<SearchApiError> {
  let message = response.statusText || `HTTP ${response.status}`;
  try {
    const detail = (await response.json()).detail;
    if (typeof detail === "string") message = detail;
    else if (Array.isArray(detail) && detail[0]?.msg) message = String(detail[0].msg);
  } catch {
    /* not JSON */
  }
  return new SearchApiError(message, response.status);
}

export async function getSites(): Promise<Site[]> {
  return (await authedFetch("/sites")).json();
}

/** Stream one part's results: `onResult` per site as each answers. Resolves on `done`;
 *  rejects on a refused request or a dropped connection. Abort with `signal`. */
export async function streamSearch(
  query: string,
  onResult: (result: SiteResult) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await authedFetch(`/search/stream?q=${encodeURIComponent(query)}`, {
    signal,
    headers: { Accept: "text/event-stream" },
  });
  if (!response.body) throw new SearchApiError("The search service sent no stream.", 0);
  let done = false;
  await readEvents(response.body, (e) => {
    if (e.event === "result") onResult(JSON.parse(e.data) as SiteResult);
    else if (e.event === "done") done = true;
  });
  if (!done) throw new SearchApiError("The search was cut off before every site answered.", 0);
}

export async function postBom(mpns: string[]): Promise<BomResponse> {
  return (
    await authedFetch("/bom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mpns }),
    })
  ).json();
}

// --- Direct distributor APIs (DigiKey, Mouser, element14) ------------------------------
// Served by this site (app/api/apps/component-search/vendors), not the BillForge API:
// they use PriceProbe's org API keys, which only this server can read. Same-origin, so
// the portal's cookie session is the credential.

export interface VendorSite extends Site {
  /** False when the org has no API key for it (PriceProbe → API keys). */
  configured: boolean;
}

async function vendorFetch<T>(query: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/apps/component-search/vendors${query}`, {
      signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new SearchApiError("Can't reach the distributor APIs.", 0);
  }
  if (!response.ok) throw await readError(response);
  return response.json() as Promise<T>;
}

export function getVendorSites(): Promise<VendorSite[]> {
  return vendorFetch<VendorSite[]>("");
}

/** One SiteResult per vendor for one part (cached 24 h, shared with PriceProbe). */
export function searchVendors(query: string, signal?: AbortSignal): Promise<SiteResult[]> {
  return vendorFetch<SiteResult[]>(`?q=${encodeURIComponent(query)}`, signal);
}
