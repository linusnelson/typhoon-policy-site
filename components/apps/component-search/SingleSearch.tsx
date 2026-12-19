"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Banner, Button, Input } from "@/components/ui";
import { DataTable, EmptyRow, TBody, THead, Td, Th, Tr } from "@/components/ui/DataTable";
import {
  SearchApiError,
  searchVendors,
  streamSearch,
  type Site,
} from "@/lib/apps/component-search/api";
import { OFFER_HEADER, downloadCsv, offerRow, today } from "@/lib/apps/component-search/csv";
import {
  NO_FILTERS,
  age,
  compareOffers,
  distinctOffers,
  matches,
  money,
  safeHref,
  unitPrice,
  type SortBy,
} from "@/lib/apps/component-search/offers";
import type { SiteResult } from "@/lib/apps/component-search/types";
import { FilterBar } from "./FilterBar";
import { control, muted } from "./styles";

export interface OpenRequest {
  mpn: string;
  /** Changes on every request, so opening the same part twice searches again. */
  at: number;
}

interface Props {
  sites: Site[];
  /** A part to search for at once (from a part-list row). */
  open: OpenRequest | null;
}

export function SingleSearch({ sites, open }: Props) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Record<string, SiteResult>>({});
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sortBy, setSortBy] = useState<SortBy>("price");
  const current = useRef<AbortController | null>(null);

  function run(q: string) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setQuery(q);
    setResults({});
    setProblem(null);
    setSearching(true);

    const add = (result: SiteResult) => setResults((prev) => ({ ...prev, [result.site]: result }));
    const fail = (source: string) => (err: unknown) => {
      if (controller.signal.aborted) return;
      const message =
        err instanceof SearchApiError ? err.message : "The search stopped unexpectedly.";
      setProblem((prev) => [prev, `${source}: ${message}`].filter(Boolean).join(" · "));
    };

    // Aggregators stream from the BillForge API; the direct distributor APIs answer
    // from this site. Both land in the same results; searching ends when both have.
    Promise.allSettled([
      streamSearch(q, add, controller.signal).catch(fail("Aggregator sites")),
      searchVendors(q, controller.signal)
        .then((rs) => rs.forEach(add))
        .catch(fail("Distributor APIs")),
    ]).finally(() => {
      if (current.current === controller) setSearching(false);
    });
  }

  useEffect(() => () => current.current?.abort(), []);

  useEffect(() => {
    if (open && open.mpn.trim().length >= 3) {
      setInput(open.mpn.trim());
      run(open.mpn.trim());
    }
  }, [open]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (input.trim().length >= 3) run(input.trim());
  }

  const everyOffer = useMemo(
    () => distinctOffers(Object.values(results).flatMap((r) => r.offers)),
    [results],
  );
  const offers = useMemo(
    () => everyOffer.filter((o) => matches(o, filters, qty)).sort(compareOffers(qty, sortBy)),
    [everyOffer, qty, filters, sortBy],
  );
  const total = everyOffer.length;
  const currencies = [...new Set(everyOffer.map((o) => o.currency))].sort();
  const sourceName = (site: string) => results[site]?.seller ?? site;

  function exportCsv() {
    downloadCsv(
      `${query}-offers-${today()}.csv`,
      OFFER_HEADER,
      offers.map((o) => offerRow(query, qty, o, sourceName(o.site))),
    );
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="flex gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Part number, e.g. STM32F103C8T6"
          aria-label="Part number"
          className="font-mono"
          autoFocus
        />
        <Button disabled={input.trim().length < 3}>Search</Button>
      </form>

      {problem && <Banner tone="danger">{problem}</Banner>}

      {query && (
        <ul className="flex flex-wrap gap-2">
          {sites.map(({ site, seller }) => {
            const r = results[site];
            const tone = !r ? "neutral" : r.status === "ok" ? "success" : "danger";
            return (
              <li key={site} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm">
                <span className="font-semibold text-ink">{seller}</span>
                <Badge tone={tone}>
                  {!r && (searching ? "searching…" : "no response")}
                  {r?.status === "ok" &&
                    `${r.offers.length} ${r.offers.length === 1 ? "offer" : "offers"} · ${
                      r.cached ? `cached ${age(r.fetched_at)}` : "live"
                    }`}
                  {r && r.status !== "ok" && (r.status === "timeout" ? "timed out" : "failed")}
                </Badge>
                {r && r.status !== "ok" && r.error && (
                  <span className="max-w-xs truncate text-xs text-danger-deep" title={r.error}>
                    {r.error}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {total > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-4 text-sm text-gray-700">
            <label className="flex items-center gap-2">
              Quantity
              <input
                type="number"
                min={1}
                className={`${control} w-24 font-mono`}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
            <label className="flex items-center gap-2">
              Sort by
              <select
                className={control}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
              >
                <option value="price">Price</option>
                <option value="stock">Stock</option>
                <option value="seller">Seller</option>
              </select>
            </label>
            <span className={muted}>
              Showing {offers.length} of {total} offers
            </span>
            <Button
              type="button"
              variant="secondary"
              className="ml-auto"
              onClick={exportCsv}
              disabled={offers.length === 0}
            >
              Export CSV
            </Button>
          </div>
          <FilterBar filters={filters} onChange={setFilters} sites={sites} currencies={currencies} />

          <DataTable>
            <THead>
              <tr>
                <Th>Part</Th>
                <Th>Seller</Th>
                <Th className="text-right">Stock</Th>
                <Th className="text-right">MOQ</Th>
                <Th className="text-right">Price at {qty.toLocaleString()}</Th>
                <Th>Price breaks</Th>
                <Th>Lead time</Th>
                <Th>Links</Th>
              </tr>
            </THead>
            <TBody>
              {offers.length === 0 && <EmptyRow colSpan={8}>No offers match these filters.</EmptyRow>}
              {offers.map((o, i) => {
                const price = unitPrice(o, qty);
                const source = results[o.site]?.seller;
                const product = safeHref(o.product_url);
                const datasheet = safeHref(o.datasheet_url);
                return (
                  <Tr key={i}>
                    <Td>
                      <div className="font-mono font-semibold">{o.mpn}</div>
                      <div className={muted}>
                        {[o.manufacturer, o.package].filter(Boolean).join(" · ")}
                      </div>
                    </Td>
                    <Td>
                      {o.seller}
                      {source && source !== o.seller && <div className={muted}>via {source}</div>}
                    </Td>
                    <Td className="text-right font-mono">{o.stock?.toLocaleString() ?? "–"}</Td>
                    <Td className="text-right font-mono">{o.moq?.toLocaleString() ?? "–"}</Td>
                    <Td className="whitespace-nowrap text-right font-mono">
                      {price === null
                        ? o.price_breaks.length
                          ? "Below minimum"
                          : "On request"
                        : money(price, o.currency)}
                    </Td>
                    <Td className="whitespace-nowrap font-mono text-xs text-gray-500">
                      {o.price_breaks.map((b) => (
                        <div key={b.qty}>
                          {b.qty.toLocaleString()}+ {money(b.price, o.currency)}
                        </div>
                      ))}
                    </Td>
                    <Td>{o.lead_time ?? "–"}</Td>
                    <Td className="whitespace-nowrap">
                      {product && (
                        <a
                          href={product}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="font-semibold text-brand hover:underline"
                        >
                          {source && source !== o.seller ? "Buy" : "Product"}
                        </a>
                      )}
                      {datasheet && (
                        <>
                          {product && " · "}
                          <a
                            href={datasheet}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="font-semibold text-brand hover:underline"
                          >
                            Datasheet
                          </a>
                        </>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </DataTable>
        </>
      )}

      {query && !searching && total === 0 && !problem && (
        <p className="text-sm text-gray-500">No offers found for {query}.</p>
      )}
    </div>
  );
}
