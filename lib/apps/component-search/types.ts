export interface PriceBreak {
  qty: number;
  price: number;
}

export interface Offer {
  site: string;
  seller: string;
  mpn: string;
  manufacturer: string | null;
  sku: string | null;
  description: string | null;
  package: string | null;
  stock: number | null;
  moq: number | null;
  price_breaks: PriceBreak[];
  currency: string;
  lead_time: string | null;
  datasheet_url: string | null;
  product_url: string | null;
  exact: boolean;
}

export interface SiteResult {
  site: string;
  seller: string;
  query: string;
  status: "ok" | "error" | "timeout";
  error: string | null;
  offers: Offer[];
  fetched_at: string | null;
  cached: boolean;
}
