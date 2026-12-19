"use client";

import { ChangeEvent, FormEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Banner, Button, Textarea } from "@/components/ui";
import { DataTable, EmptyRow, TBody, THead, Td, Th, Tr } from "@/components/ui/DataTable";
import {
  SearchApiError,
  postBom,
  searchVendors,
  type BomResponse,
  type Site,
} from "@/lib/apps/component-search/api";
import { OFFER_HEADER, downloadCsv, offerRow, today } from "@/lib/apps/component-search/csv";
import {
  NO_FILTERS,
  compareOffers,
  distinctOffers,
  matches,
  money,
  offerKey,
  safeHref,
  suggestedOffer,
  unitPrice,
} from "@/lib/apps/component-search/offers";
import { MAX_PARTS, parseLines, type Line } from "@/lib/apps/component-search/parts";
import type { Offer, SiteResult } from "@/lib/apps/component-search/types";
import { FilterBar } from "./FilterBar";
import { checkbox, control, linkButton, muted } from "./styles";

const POLL_MS = 3000;
/** Parts asked of the distributor APIs at once (each fans out to every vendor). */
const VENDOR_CONCURRENCY = 4;

type Show = "all" | "missing" | "chosen";

interface Props {
  sites: Site[];
  onOpenPart: (mpn: string) => void;
}

export function PartList({ sites, onOpenPart }: Props) {
  const [text, setText] = useState("");
  const [defaultQty, setDefaultQty] = useState(1);
  const [lines, setLines] = useState<Line[]>([]);
  const [data, setData] = useState<BomResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The direct distributor APIs, asked per part from this site (not the BillForge API).
  const [vendorResults, setVendorResults] = useState<Record<string, SiteResult[]>>({});
  const [vendorPending, setVendorPending] = useState<Set<string>>(new Set());
  const [vendorProblem, setVendorProblem] = useState<string | null>(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [show, setShow] = useState<Show>("all");
  // Offers the user picked by hand, by part. Otherwise the suggestion is used.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const timer = useRef<number | undefined>(undefined);
  // Bumped on every new search so a reply to an earlier one is ignored.
  const generation = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** Ask for the given parts, then keep asking for whichever are still being fetched. */
  async function poll(mpns: string[], gen: number) {
    try {
      const body = await postBom(mpns);
      if (gen !== generation.current) return;
      // Each reply covers only the parts asked for, so merge it into what is held.
      setData((prev) => ({
        results: { ...prev?.results, ...body.results },
        pending: body.pending,
      }));
      if (body.pending.length) {
        timer.current = window.setTimeout(() => poll(body.pending, gen), POLL_MS);
      }
    } catch (err) {
      if (gen !== generation.current) return;
      setProblem(err instanceof SearchApiError ? err.message : "The search stopped unexpectedly.");
    }
  }

  /** Ask the distributor APIs for each part, a few at a time. */
  async function fetchVendors(mpns: string[], gen: number) {
    const queue = [...mpns];
    async function next(): Promise<void> {
      const mpn = queue.shift();
      if (mpn === undefined || gen !== generation.current) return;
      try {
        const results = await searchVendors(mpn);
        if (gen !== generation.current) return;
        setVendorResults((prev) => ({ ...prev, [mpn]: results }));
      } catch (err) {
        if (gen !== generation.current) return;
        setVendorProblem(
          `Distributor APIs: ${err instanceof SearchApiError ? err.message : "a lookup failed."}`,
        );
      } finally {
        if (gen === generation.current) {
          setVendorPending((prev) => {
            const rest = new Set(prev);
            rest.delete(mpn);
            return rest;
          });
        }
      }
      return next();
    }
    await Promise.all(Array.from({ length: VENDOR_CONCURRENCY }, next));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseLines(text, defaultQty).slice(0, MAX_PARTS);
    if (!parsed.length) return;
    window.clearTimeout(timer.current);
    const gen = ++generation.current;
    setLines(parsed);
    setData(null);
    setProblem(null);
    setVendorResults({});
    setVendorPending(new Set(parsed.map((l) => l.mpn)));
    setVendorProblem(null);
    setPicked({});
    setExcluded(new Set());
    setExpanded(new Set());
    poll(
      parsed.map((l) => l.mpn),
      gen,
    );
    fetchVendors(
      parsed.map((l) => l.mpn),
      gen,
    );
  }

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) setText(await file.text());
    event.target.value = "";
  }

  const entered = parseLines(text, defaultQty);
  // A part is pending until both the aggregators and the distributor APIs have answered.
  const pending = useMemo(
    () => new Set([...(data?.pending ?? lines.map((l) => l.mpn)), ...vendorPending]),
    [data, lines, vendorPending],
  );
  const sourceName = (site: string) => sites.find((s) => s.site === site)?.seller ?? site;

  // For each part: every distinct offer, those passing the filters, and the chosen one.
  const rows = useMemo(
    () =>
      lines.map((line) => {
        const siteResults = [
          ...(data?.results[line.mpn] ?? []),
          ...(vendorResults[line.mpn] ?? []),
        ];
        const all = distinctOffers(siteResults.flatMap((r) => r.offers));
        const matching = all
          .filter((o) => matches(o, filters, line.qty))
          .sort(compareOffers(line.qty));
        const byHand = matching.find((o) => offerKey(o) === picked[line.mpn]);
        return {
          ...line,
          all,
          matching,
          chosen: byHand ?? suggestedOffer(matching, line.qty),
          byHand: Boolean(byHand),
          errors: siteResults.filter((r) => r.status !== "ok"),
          waiting: pending.has(line.mpn),
        };
      }),
    [lines, data, vendorResults, filters, picked, pending],
  );

  const currencies = [...new Set(rows.flatMap((r) => r.all.map((o) => o.currency)))].sort();
  const visible = rows.filter(
    (r) => show === "all" || (show === "missing" ? !r.chosen && !r.waiting : Boolean(r.chosen)),
  );
  const included = rows.filter((r) => !excluded.has(r.mpn));
  const withOffer = included.filter((r) => r.chosen);

  const totals = new Map<string, number>();
  for (const r of withOffer) {
    const price = unitPrice(r.chosen!, r.qty);
    if (price !== null) {
      totals.set(r.chosen!.currency, (totals.get(r.chosen!.currency) ?? 0) + price * r.qty);
    }
  }

  function toggle(set: Set<string>, mpn: string): Set<string> {
    const next = new Set(set);
    if (!next.delete(mpn)) next.add(mpn);
    return next;
  }

  function setQty(mpn: string, qty: number) {
    setLines((prev) => prev.map((l) => (l.mpn === mpn ? { ...l, qty: Math.max(1, qty || 1) } : l)));
  }

  function exportChosen() {
    downloadCsv(
      `part-list-selection-${today()}.csv`,
      OFFER_HEADER,
      included.map((r) => offerRow(r.mpn, r.qty, r.chosen, r.chosen ? sourceName(r.chosen.site) : "")),
    );
  }

  function exportAll() {
    downloadCsv(
      `part-list-all-offers-${today()}.csv`,
      OFFER_HEADER,
      included.flatMap((r) => r.matching.map((o) => offerRow(r.mpn, r.qty, o, sourceName(o.site)))),
    );
  }

  const allIncluded = excluded.size === 0;

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={7}
          className="font-mono"
          placeholder={
            "One part per line, with an optional quantity, e.g.\nSTM32F103C8T6, 50\nLM358DR, 200\nNE555P"
          }
          aria-label="Part numbers"
        />
        <div className="flex flex-wrap items-center gap-4 text-sm text-gray-700">
          <label className="flex items-center gap-2">
            Load from a file (.csv or .txt)
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={loadFile}
              className="text-xs file:mr-2 file:rounded-lg file:border file:border-gray-300 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-ink"
            />
          </label>
          <label className="flex items-center gap-2">
            Quantity when a line gives none
            <input
              type="number"
              min={1}
              className={`${control} w-24 font-mono`}
              value={defaultQty}
              onChange={(e) => setDefaultQty(Math.max(1, Number(e.target.value) || 1))}
            />
          </label>
          <Button className="ml-auto" disabled={entered.length === 0}>
            Search {entered.length || ""} {entered.length === 1 ? "part" : "parts"}
          </Button>
        </div>
        {entered.length > MAX_PARTS && (
          <Banner tone="warning">Only the first {MAX_PARTS} parts will be searched.</Banner>
        )}
      </form>

      {problem && <Banner tone="danger">{problem}</Banner>}
      {vendorProblem && <Banner tone="warning">{vendorProblem}</Banner>}

      {lines.length > 0 && !problem && (
        <>
          <FilterBar filters={filters} onChange={setFilters} sites={sites} currencies={currencies} />

          <div className="flex flex-wrap items-start justify-between gap-3 text-sm text-gray-700">
            <div>
              <span className="font-semibold text-ink">
                {pending.size
                  ? `${lines.length - pending.size} of ${lines.length} parts fetched`
                  : `${lines.length} ${lines.length === 1 ? "part" : "parts"}`}
              </span>
              {" · "}
              {withOffer.length} of {included.length} selected parts have an offer
              {totals.size > 0 && (
                <>
                  {" · Total "}
                  <span className="font-mono font-semibold text-ink">
                    {[...totals].map(([currency, sum]) => money(sum, currency, 2)).join(" + ")}
                  </span>
                </>
              )}
              {pending.size > 0 && (
                <div className={muted}>Parts are fetched one at a time, a few seconds apart.</div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                Show
                <select
                  className={control}
                  value={show}
                  onChange={(e) => setShow(e.target.value as Show)}
                >
                  <option value="all">All parts</option>
                  <option value="chosen">Parts with an offer</option>
                  <option value="missing">Parts without an offer</option>
                </select>
              </label>
              <Button type="button" onClick={exportChosen} disabled={included.length === 0}>
                Export selection
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={exportAll}
                disabled={!included.some((r) => r.matching.length)}
              >
                Export all matching offers
              </Button>
            </div>
          </div>

          <DataTable>
            <THead>
              <tr>
                <Th className="w-8">
                  <input
                    type="checkbox"
                    className={checkbox}
                    aria-label="Include all parts in the export"
                    checked={allIncluded}
                    onChange={() =>
                      setExcluded(allIncluded ? new Set(lines.map((l) => l.mpn)) : new Set())
                    }
                  />
                </Th>
                <Th>Part</Th>
                <Th className="text-right">Quantity</Th>
                <Th>Chosen offer</Th>
                <Th className="text-right">Stock</Th>
                <Th className="text-right">Unit price</Th>
                <Th className="text-right">Line total</Th>
                <Th>Offers</Th>
              </tr>
            </THead>
            <TBody>
              {visible.length === 0 && <EmptyRow colSpan={8}>No parts to show for this view.</EmptyRow>}
              {visible.map((r) => {
                const price = r.chosen ? unitPrice(r.chosen, r.qty) : null;
                const open = expanded.has(r.mpn);
                return (
                  <Fragment key={r.mpn}>
                    <Tr className={excluded.has(r.mpn) ? "opacity-50" : ""}>
                      <Td>
                        <input
                          type="checkbox"
                          className={checkbox}
                          aria-label={`Include ${r.mpn} in the export`}
                          checked={!excluded.has(r.mpn)}
                          onChange={() => setExcluded(toggle(excluded, r.mpn))}
                        />
                      </Td>
                      <Td>
                        <button
                          type="button"
                          title="Open in the single-part view"
                          className="font-mono font-semibold text-brand hover:underline"
                          onClick={() => onOpenPart(r.mpn)}
                        >
                          {r.mpn}
                        </button>
                      </Td>
                      <Td className="text-right">
                        <input
                          type="number"
                          min={1}
                          className={`${control} w-24 text-right font-mono`}
                          aria-label={`Quantity of ${r.mpn}`}
                          value={r.qty}
                          onChange={(e) => setQty(r.mpn, Number(e.target.value))}
                        />
                      </Td>
                      {r.waiting ? (
                        <Td colSpan={4} className="text-gray-400">
                          searching…
                        </Td>
                      ) : r.chosen ? (
                        <>
                          <Td>
                            {r.chosen.seller}
                            <div className={muted}>
                              {r.chosen.exact ? "" : `${r.chosen.mpn} · `}
                              via {sourceName(r.chosen.site)}
                              {r.byHand ? " · picked by you" : ""}
                            </div>
                          </Td>
                          <Td className="text-right font-mono">
                            {r.chosen.stock?.toLocaleString() ?? "–"}
                          </Td>
                          <Td className="whitespace-nowrap text-right font-mono">
                            {price === null ? "On request" : money(price, r.chosen.currency)}
                          </Td>
                          <Td className="whitespace-nowrap text-right font-mono">
                            {price === null ? "–" : money(price * r.qty, r.chosen.currency, 2)}
                          </Td>
                        </>
                      ) : (
                        <Td colSpan={4}>
                          {r.errors.length > 0 && r.all.length === 0 ? (
                            <span className="text-danger-deep">{r.errors[0].error}</span>
                          ) : (
                            <span className="text-gray-500">
                              {r.all.length === 0
                                ? "No offers found"
                                : r.matching.length === 0
                                  ? "No offer passes the filters"
                                  : "No priced offer for exactly this part number; pick one from the list"}
                            </span>
                          )}
                        </Td>
                      )}
                      <Td className="whitespace-nowrap">
                        {!r.waiting && r.all.length > 0 && (
                          <button
                            type="button"
                            className={linkButton}
                            aria-expanded={open}
                            onClick={() => setExpanded(toggle(expanded, r.mpn))}
                          >
                            {open ? "Hide" : "Choose from"} {r.matching.length}
                            {r.matching.length !== r.all.length ? ` of ${r.all.length}` : ""}
                          </button>
                        )}
                      </Td>
                    </Tr>
                    {open && (
                      <tr className="bg-gray-50">
                        <td />
                        <td colSpan={7} className="px-3 py-3">
                          <Choices
                            name={r.mpn}
                            offers={r.matching}
                            qty={r.qty}
                            chosen={r.chosen}
                            sourceName={sourceName}
                            onPick={(o) => setPicked({ ...picked, [r.mpn]: offerKey(o) })}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </TBody>
          </DataTable>
        </>
      )}
    </div>
  );
}

interface ChoicesProps {
  name: string;
  offers: Offer[];
  qty: number;
  chosen: Offer | null;
  sourceName: (site: string) => string;
  onPick: (offer: Offer) => void;
}

/** The offers for one part, with a radio button to choose between them. */
function Choices({ name, offers, qty, chosen, sourceName, onPick }: ChoicesProps) {
  if (offers.length === 0) return <p className="text-sm text-gray-500">No offer passes the filters.</p>;
  const chosenKey = chosen ? offerKey(chosen) : "";
  return (
    <DataTable className="shadow-none">
      <THead>
        <tr>
          <Th className="w-8" />
          <Th>Seller</Th>
          <Th>Listed part</Th>
          <Th className="text-right">Stock</Th>
          <Th className="text-right">MOQ</Th>
          <Th className="text-right">Unit price at {qty.toLocaleString()}</Th>
          <Th>Lead time</Th>
          <Th />
        </tr>
      </THead>
      <TBody>
        {offers.map((o) => {
          const key = offerKey(o);
          const price = unitPrice(o, qty);
          const product = safeHref(o.product_url);
          return (
            <Tr key={key}>
              <Td>
                <input
                  type="radio"
                  className="h-4 w-4 accent-brand"
                  name={`offer-${name}`}
                  aria-label={`Choose ${o.seller}`}
                  checked={key === chosenKey}
                  onChange={() => onPick(o)}
                />
              </Td>
              <Td>
                {o.seller}
                <div className={muted}>via {sourceName(o.site)}</div>
              </Td>
              <Td>
                <span className="font-mono">{o.mpn}</span>
                {/* Packaging and the seller's own part number tell apart listings that
                    differ only there (DigiKey cut tape vs Digi-Reel). */}
                <div className={muted}>
                  {[o.manufacturer, o.package, o.sku].filter(Boolean).join(" · ")}
                </div>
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
              <Td>{o.lead_time ?? "–"}</Td>
              <Td>
                {product && (
                  <a
                    href={product}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-semibold text-brand hover:underline"
                  >
                    Buy
                  </a>
                )}
              </Td>
            </Tr>
          );
        })}
      </TBody>
    </DataTable>
  );
}
