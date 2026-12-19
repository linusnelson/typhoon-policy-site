"use client";

import { useEffect, useState } from "react";
import { Banner } from "@/components/ui";
import {
  SearchApiError,
  getSites,
  getVendorSites,
  type Site,
} from "@/lib/apps/component-search/api";
import { PartList } from "./PartList";
import { SingleSearch, type OpenRequest } from "./SingleSearch";

type Mode = "single" | "list";

const MODES: { key: Mode; label: string }[] = [
  { key: "single", label: "Single part" },
  { key: "list", label: "Part list" },
];

/** The whole app: two views over the same sites. Both stay mounted so switching keeps
 *  each one's results. */
export function ComponentSearch() {
  // Aggregator sites (BillForge API) first, then the direct distributor APIs (this site).
  const [aggregators, setAggregators] = useState<Site[]>([]);
  const [direct, setDirect] = useState<Site[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [vendorProblem, setVendorProblem] = useState<string | null>(null);
  const sites = [...aggregators, ...direct];
  const [mode, setMode] = useState<Mode>("single");
  const [open, setOpen] = useState<OpenRequest | null>(null);

  useEffect(() => {
    getSites()
      .then(setAggregators)
      .catch((err) =>
        setProblem(
          err instanceof SearchApiError
            ? `Aggregator sites: ${err.message}${err.status === 0 ? " Is the BillForge API running?" : ""}`
            : "Could not load the list of aggregator sites.",
        ),
      );
    getVendorSites()
      .then(setDirect)
      .catch((err) =>
        setVendorProblem(
          `Distributor APIs: ${err instanceof SearchApiError ? err.message : "could not load them."}`,
        ),
      );
  }, []);

  return (
    <div className="space-y-5 [&_.font-mono]:tabular-nums">
      <div className="flex gap-1 overflow-x-auto border-b border-gray-200" role="tablist">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={mode === m.key}
            onClick={() => setMode(m.key)}
            className={[
              "-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors",
              mode === m.key
                ? "border-brand text-brand"
                : "border-transparent text-gray-500 hover:text-ink",
            ].join(" ")}
          >
            {m.label}
          </button>
        ))}
      </div>

      {problem && <Banner tone="danger">{problem}</Banner>}
      {vendorProblem && <Banner tone="danger">{vendorProblem}</Banner>}

      <div hidden={mode !== "single"}>
        <SingleSearch sites={sites} open={open} />
      </div>
      <div hidden={mode !== "list"}>
        <PartList
          sites={sites}
          onOpenPart={(mpn) => {
            setOpen({ mpn, at: Date.now() });
            setMode("single");
          }}
        />
      </div>
    </div>
  );
}
