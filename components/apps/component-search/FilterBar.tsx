"use client";

import type { Site } from "@/lib/apps/component-search/api";
import { NO_FILTERS, type Filters } from "@/lib/apps/component-search/offers";
import { checkbox, control, linkButton } from "./styles";

interface Props {
  filters: Filters;
  onChange: (filters: Filters) => void;
  sites: Site[];
  /** Currency codes present in the results. */
  currencies: string[];
}

export function FilterBar({ filters, onChange, sites, currencies }: Props) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const active = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  return (
    <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
        Filter offers
      </legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className={checkbox}
          checked={filters.inStock}
          onChange={(e) => set({ inStock: e.target.checked })}
        />
        Stock covers the quantity
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className={checkbox}
          checked={filters.exact}
          onChange={(e) => set({ exact: e.target.checked })}
        />
        Exact part number
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className={checkbox}
          checked={filters.priced}
          onChange={(e) => set({ priced: e.target.checked })}
        />
        Has a price at the quantity
      </label>
      <label className="flex items-center gap-2">
        Currency
        <select
          className={control}
          value={filters.currency}
          onChange={(e) => set({ currency: e.target.value })}
        >
          <option value="">Any</option>
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2">
        Seller
        <input
          type="search"
          className={`${control} w-40`}
          value={filters.seller}
          placeholder="Name contains…"
          onChange={(e) => set({ seller: e.target.value })}
        />
      </label>
      {sites.length > 1 && (
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-gray-500">Sources:</span>
          {sites.map(({ site, seller }) => (
            <label key={site} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                className={checkbox}
                checked={!filters.hiddenSites.includes(site)}
                onChange={(e) =>
                  set({
                    hiddenSites: e.target.checked
                      ? filters.hiddenSites.filter((s) => s !== site)
                      : [...filters.hiddenSites, site],
                  })
                }
              />
              {seller}
            </label>
          ))}
        </span>
      )}
      {active && (
        <button type="button" className={linkButton} onClick={() => onChange(NO_FILTERS)}>
          Clear filters
        </button>
      )}
    </fieldset>
  );
}
