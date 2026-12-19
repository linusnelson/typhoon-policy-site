import { NextResponse } from "next/server";
import { requireAppAccess, AuthzError } from "@/lib/auth";
import { COMPONENT_SEARCH_SLUG } from "@/lib/apps/registry";
import { searchVendors, vendorSites } from "@/lib/apps/component-search/vendors";
import { normalizeQuery } from "@/lib/apps/component-search/vendorMap";

export const runtime = "nodejs";
// Vendor calls time out at 30 s each and run in parallel.
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

function bad(detail: string, status = 400) {
  return NextResponse.json({ detail }, { status, headers: NO_STORE });
}

// Component Search's direct distributor APIs (DigiKey, Mouser, element14), through
// PriceProbe's adapters and keys. The aggregator sites come from the BillForge API.
//   GET ?          -> VendorSite[]  (which vendors exist and which have a key)
//   GET ?q=MPN     -> SiteResult[]  (one per vendor)
export async function GET(req: Request) {
  let me;
  try {
    me = await requireAppAccess(COMPONENT_SEARCH_SLUG);
  } catch (e) {
    if (e instanceof AuthzError) return bad(e.message, 403);
    throw e;
  }

  const q = new URL(req.url).searchParams.get("q");
  if (q === null) {
    return NextResponse.json(await vendorSites(me.org_id), { headers: NO_STORE });
  }
  const query = normalizeQuery(q);
  if (query.length < 3) return bad("Enter at least 3 characters of a part number", 422);
  if (query.length > 100) return bad("A part number is at most 100 characters", 422);
  return NextResponse.json(await searchVendors(me.org_id, query), { headers: NO_STORE });
}
