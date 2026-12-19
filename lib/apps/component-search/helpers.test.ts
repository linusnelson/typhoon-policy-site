import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLines } from "./parts";
import { readEvents, takeEvents } from "./sse";
import { compareOffers, distinctOffers, safeHref, suggestedOffer, unitPrice } from "./offers";
import type { Offer } from "./types";

function offer(patch: Partial<Offer>): Offer {
  return {
    site: "oemstrade",
    seller: "Seller",
    mpn: "LM358DR",
    manufacturer: null,
    sku: null,
    description: null,
    package: null,
    stock: 100,
    moq: 1,
    price_breaks: [{ qty: 1, price: 1 }],
    currency: "USD",
    lead_time: null,
    datasheet_url: null,
    product_url: null,
    exact: true,
    ...patch,
  };
}

test("parseLines: optional quantity, any separator, repeats added up", () => {
  const text = "stm32f103c8t6, 50\nLM358DR;200\n\nNE555P\nab\nlm358dr\t5";
  assert.deepEqual(parseLines(text, 3), [
    { mpn: "STM32F103C8T6", qty: 50 },
    { mpn: "LM358DR", qty: 205 },
    { mpn: "NE555P", qty: 3 },
  ]);
});

test("takeEvents splits whole blocks and keeps the unfinished tail", () => {
  const { events, rest } = takeEvents(
    'event: result\ndata: {"a":1}\n\nevent: done\r\ndata: {}\r\n\r\nevent: res',
  );
  assert.deepEqual(events, [
    { event: "result", data: '{"a":1}' },
    { event: "done", data: "{}" },
  ]);
  assert.equal(rest, "event: res");
});

test("readEvents survives a block split across chunks", async () => {
  const chunks = ['event: result\ndata: {"si', 'te":"x"}\n', "\nevent: done\ndata: {}\n\n"];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
      controller.close();
    },
  });
  const seen: string[] = [];
  await readEvents(body, (e) => seen.push(`${e.event}:${e.data}`));
  assert.deepEqual(seen, ['result:{"site":"x"}', "done:{}"]);
});

test("unitPrice takes the highest break the quantity reaches", () => {
  const o = offer({ price_breaks: [{ qty: 1, price: 2 }, { qty: 10, price: 1.5 }] });
  assert.equal(unitPrice(o, 9), 2);
  assert.equal(unitPrice(o, 10), 1.5);
  assert.equal(unitPrice(offer({ price_breaks: [{ qty: 5, price: 1 }] }), 4), null);
});

test("suggestedOffer: cheapest exact, in-stock preferred, never a different part", () => {
  const cheapLowStock = offer({ seller: "A", stock: 5, price_breaks: [{ qty: 1, price: 0.5 }] });
  const inStock = offer({ seller: "B", stock: 500, price_breaks: [{ qty: 1, price: 0.9 }] });
  const otherPart = offer({ seller: "C", mpn: "LM358", exact: false, price_breaks: [{ qty: 1, price: 0.1 }] });
  assert.equal(suggestedOffer([cheapLowStock, inStock, otherPart], 100)?.seller, "B");
  assert.equal(suggestedOffer([cheapLowStock, otherPart], 100)?.seller, "A");
  assert.equal(suggestedOffer([otherPart], 1), null);
});

test("compareOffers puts USD before other currencies and unpriced last", () => {
  const inr = offer({ seller: "INR", currency: "INR", price_breaks: [{ qty: 1, price: 0.01 }] });
  const usd = offer({ seller: "USD", price_breaks: [{ qty: 1, price: 3 }] });
  const none = offer({ seller: "None", price_breaks: [] });
  assert.deepEqual(
    [none, inr, usd].sort(compareOffers(1)).map((o) => o.seller),
    ["USD", "INR", "None"],
  );
});

test("distinctOffers drops a listing two aggregators both carry", () => {
  const a = offer({ site: "oemstrade" });
  const b = offer({ site: "findchips" });
  assert.equal(distinctOffers([a, b]).length, 1);
});

test("safeHref keeps http(s) links and drops anything else", () => {
  assert.equal(safeHref("https://www.lcsc.com/product-detail/C8734.html"), "https://www.lcsc.com/product-detail/C8734.html");
  assert.equal(safeHref("javascript:alert(1)"), null);
  assert.equal(safeHref("data:text/html,x"), null);
  assert.equal(safeHref("/relative"), null);
  assert.equal(safeHref(null), null);
});

test("toSearchOffer maps a PriceProbe offer onto the search offer", async () => {
  const { toSearchOffer, normalizeQuery } = await import("./vendorMap");
  const mapped = toSearchOffer(
    {
      vendor: "DigiKey",
      sku: "497-6063-ND",
      mpn: "STM32F103C8T6",
      manufacturer: "STMicroelectronics",
      packaging: "Tray",
      currency: "USD",
      priceBreaks: [{ qty: 1, unitPrice: 5.9 }, { qty: 10, unitPrice: 5.1 }],
      stock: 1200,
      moq: 1,
      orderMultiple: 1,
      productUrl: "https://www.digikey.com/x",
    },
    " stm32f103c8t6",
  );
  assert.equal(mapped.site, "digikey");
  assert.equal(mapped.seller, "DigiKey");
  assert.equal(mapped.package, "Tray");
  assert.deepEqual(mapped.price_breaks, [{ qty: 1, price: 5.9 }, { qty: 10, price: 5.1 }]);
  assert.equal(mapped.exact, true);
  assert.equal(mapped.lead_time, null);
  assert.equal(normalizeQuery(" lm 358dr "), "LM358DR");
});
