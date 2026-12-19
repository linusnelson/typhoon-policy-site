import { unitPrice } from "@/lib/apps/component-search/offers";
import type { Offer } from "@/lib/apps/component-search/types";

type Cell = string | number | null | undefined;

function escape(cell: Cell): string {
  let text = cell === null || cell === undefined ? "" : String(cell);
  // Listing text comes from other websites. A leading =, +, - or @ would be
  // run as a formula when the file is opened in a spreadsheet.
  if (typeof cell === "string" && /^[=+\-@]/.test(text)) text = "'" + text;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(filename: string, header: string[], rows: Cell[][]): void {
  const lines = [header, ...rows].map((row) => row.map(escape).join(","));
  // The leading mark makes Excel read the file as UTF-8.
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

export const OFFER_HEADER = [
  "Requested part",
  "Quantity",
  "Listed part",
  "Manufacturer",
  "Seller",
  "Source",
  "Seller part number",
  "Stock",
  "Minimum order",
  "Unit price",
  "Currency",
  "Line total",
  "Price breaks",
  "Lead time",
  "Product link",
  "Datasheet",
];

/** One CSV row for an offer; with no offer, a row recording that nothing was chosen. */
export function offerRow(
  requested: string,
  qty: number,
  offer: Offer | null,
  source: string,
): Cell[] {
  if (!offer) return [requested, qty, "No offer selected"];
  const price = unitPrice(offer, qty);
  return [
    requested,
    qty,
    offer.mpn,
    offer.manufacturer,
    offer.seller,
    source,
    offer.sku,
    offer.stock,
    offer.moq,
    price,
    price === null ? "" : offer.currency,
    price === null ? null : Number((price * qty).toFixed(4)),
    offer.price_breaks.map((b) => `${b.qty}+ ${b.price}`).join("; "),
    offer.lead_time,
    offer.product_url,
    offer.datasheet_url,
  ];
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
