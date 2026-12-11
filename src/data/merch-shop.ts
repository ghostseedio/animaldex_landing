import "server-only";
import {readFile} from "node:fs/promises";
import {getSupabaseHeaders, getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";
import {EMPTY_SHOP, type ShopPage, type ShopProduct} from "@/lib/merch/shop";

/**
 * T-shirt shop reads. Public list: anon RPC merch_shop_v1, cached 5 min. Product page: anon merch_product_v1, cached
 * 5 min too (the page stays static; the owner's "Your price" is fetched in the browser). Both return empty/null until the migration is
 * applied, so the pages fall back to "Coming soon".
 *
 * Local screenshots only: MERCH_SHOP_FIXTURE=<path to a ShopPage JSON> (ignored in production).
 */
async function fixture(): Promise<ShopPage | null> {
    const file = process.env.MERCH_SHOP_FIXTURE;
    if (!file || process.env.NODE_ENV === "production") return null;
    try {
        return JSON.parse(await readFile(file, "utf8")) as ShopPage;
    } catch {
        return null;
    }
}

export async function getMerchShop(query: {species?: string | null; minGrade?: number | null} = {}): Promise<ShopPage> {
    const fx = await fixture();
    if (fx) {
        const items = fx.items.filter((item) => (!query.species || item.species_slug === query.species) && (!query.minGrade || (item.grade ?? 0) >= query.minGrade));
        return {...fx, items, total: items.length};
    }
    const url = getSupabaseUrl();
    const key = getSupabasePublicKey();
    if (!url || !key) return EMPTY_SHOP;
    try {
        const response = await fetch(`${url}/rest/v1/rpc/merch_shop_v1`, {
            method: "POST",
            headers: getSupabaseHeaders(key, {"Content-Type": "application/json", Accept: "application/json"}),
            body: JSON.stringify({p_species_slug: query.species ?? null, p_min_grade: query.minGrade ?? null, p_limit: 120, p_offset: 0}),
            next: {revalidate: 300, tags: ["merch-shop"]}
        });
        if (!response.ok) return EMPTY_SHOP;
        const value = (await response.json()) as ShopPage | null;
        return value && Array.isArray(value.items) ? value : EMPTY_SHOP;
    } catch {
        return EMPTY_SHOP;
    }
}

export async function getMerchProduct(captureId: string): Promise<ShopProduct | null> {
    const fx = await fixture();
    if (fx) {
        const item = fx.items.find((i) => i.capture_id === captureId);
        return item
            ? {...item, shop_enabled: fx.shop_enabled, orders_enabled: fx.orders_enabled, sizes: fx.sizes, colors: fx.colors, shipping_flat_minor: 900, ship_countries: ["ID", "SG", "AU", "US", "GB"]}
            : null;
    }
    const url = getSupabaseUrl();
    const key = getSupabasePublicKey();
    if (!url || !key) return null;
    try {
        const response = await fetch(`${url}/rest/v1/rpc/merch_product_v1`, {
            method: "POST",
            headers: getSupabaseHeaders(key, {"Content-Type": "application/json", Accept: "application/json"}),
            body: JSON.stringify({p_capture_id: captureId}),
            next: {revalidate: 300, tags: ["merch-shop"]}
        });
        if (!response.ok) return null;
        const value = (await response.json()) as ShopProduct | null;
        return value && typeof value === "object" && "capture_id" in value ? value : null;
    } catch {
        return null;
    }
}
