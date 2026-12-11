/**
 * T-shirt shop types and pure helpers (client-safe). Data comes from the merch_shop_v1 / merch_product_v1 RPCs
 * (app repo migration 20270126120000_merch_tees.sql).
 */

export const SHOP_COLORS = ["black", "white", "forest"] as const;
export type ShopColor = (typeof SHOP_COLORS)[number];
export const SHOP_COLOR_HEX: Record<ShopColor, string> = {black: "#111312", white: "#FFFFFF", forest: "#12351F"};

export type ShopItem = {
    product_id: string;
    capture_id: string;
    grade: number | null;
    species_name: string | null;
    species_slug: string | null;
    dex_number: number | null;
    lesson_name: string | null;
    lesson_line: string | null;
    username: string | null;
    /** colour → storage path in the public bucket merch-mockups (or an absolute URL in the dev fixture). */
    mockups: Partial<Record<ShopColor, string>>;
    currency_code: string;
    price_minor: Partial<Record<ShopColor, number>>;
    is_own: boolean;
    own_discount_bps: number;
    published_at: string | null;
};

export type ShopSpecies = {slug: string; name: string; count: number};

export type ShopPage = {
    shop_enabled: boolean;
    orders_enabled: boolean;
    currency_code: string;
    price_minor: Partial<Record<ShopColor, number>>;
    sizes: string[];
    colors: ShopColor[];
    total: number;
    species: ShopSpecies[];
    items: ShopItem[];
};

export type ShopProduct = ShopItem & {
    shop_enabled: boolean;
    orders_enabled: boolean;
    sizes: string[];
    colors: ShopColor[];
    shipping_flat_minor: number;
    ship_countries: string[];
};

export const EMPTY_SHOP: ShopPage = {
    shop_enabled: false,
    orders_enabled: false,
    currency_code: "USD",
    price_minor: {},
    sizes: [],
    colors: [...SHOP_COLORS],
    total: 0,
    species: [],
    items: []
};

export function isShopColor(value: unknown): value is ShopColor {
    return typeof value === "string" && (SHOP_COLORS as readonly string[]).includes(value);
}

export function mockupUrl(supabaseUrl: string, pathOrUrl: string | undefined | null): string | null {
    if (!pathOrUrl) return null;
    if (/^https?:\/\//.test(pathOrUrl) || pathOrUrl.startsWith("/")) return pathOrUrl;
    return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/merch-mockups/${pathOrUrl.split("/").map(encodeURIComponent).join("/")}`;
}

export function formatMoney(minor: number, currency: string, locale = "en"): string {
    try {
        return new Intl.NumberFormat(locale, {style: "currency", currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2}).format(minor / 100);
    } catch {
        return `${(minor / 100).toFixed(2)} ${currency}`;
    }
}

/** The capture owner's own price: their commission share comes off (owner decision 12-11). */
export function ownPriceMinor(priceMinor: number, discountBps: number): number {
    return priceMinor - Math.floor((priceMinor * discountBps) / 10000);
}

export function shopProductPath(captureId: string) {
    return `/shop/${captureId}`;
}

export function lowestPrice(prices: Partial<Record<ShopColor, number>>): number | null {
    const values = Object.values(prices).filter((v): v is number => typeof v === "number");
    return values.length ? Math.min(...values) : null;
}
