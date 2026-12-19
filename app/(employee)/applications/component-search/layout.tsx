import Link from "next/link";
import { requireAppAccessView } from "@/lib/auth";
import { COMPONENT_SEARCH_SLUG } from "@/lib/apps/registry";

// Access gate for Component Search. The page is a client view over the BillForge API
// host (/api/component-search, repo document-generation-tes), which checks the same
// `component-search` grant from the bearer token.
export default async function ComponentSearchLayout({ children }: { children: React.ReactNode }) {
  await requireAppAccessView(COMPONENT_SEARCH_SLUG);

  return (
    <div className="space-y-5">
      <div>
        <div className="text-xs text-gray-400">
          <Link href="/applications" className="hover:text-brand">
            Applications
          </Link>{" "}
          / Component Search
        </div>
        <h1 className="font-display text-2xl font-bold text-ink">Component Search</h1>
        <p className="mt-1 text-sm text-gray-500">
          Live stock and price breaks from distributor sites, for one part or a whole list.
          Results are cached for a few hours; prices in different currencies are never
          converted or ranked against each other.
        </p>
      </div>
      {children}
    </div>
  );
}
