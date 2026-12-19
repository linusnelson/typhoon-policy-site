import { requireAppAccessView } from "@/lib/auth";
import { COMPONENT_SEARCH_SLUG } from "@/lib/apps/registry";
import { ComponentSearch } from "@/components/apps/component-search/ComponentSearch";

export default async function ComponentSearchPage() {
  // Layouts don't re-run on sibling navigation — each page re-checks.
  await requireAppAccessView(COMPONENT_SEARCH_SLUG);
  return <ComponentSearch />;
}
