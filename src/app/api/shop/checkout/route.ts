import {NextRequest, NextResponse} from "next/server";
import {isShopColor, mockupUrl} from "@/lib/merch/shop";
import {createMerchCheckoutSession, stripeConfigured} from "@/lib/merch/stripe";
import {getSiteUrl} from "@/lib/site";
import {getSupabaseUrl} from "@/lib/supabase-http";
import {createSupabaseServerClient, createSupabaseServiceClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/shop/checkout — T-shirt order (self-fulfilment). Validates the form, creates the order + private shipping
 * row (merch_create_order_v1: refuses while merch_orders is off), then opens a Stripe Checkout session and returns its
 * URL. Prices come only from the database; the browser never sends an amount.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Body = {
    captureId?: string;
    color?: string;
    size?: string;
    quantity?: number;
    locale?: string;
    shipping?: Record<string, string>;
};

function fail(error: string, status = 400) {
    return NextResponse.json({ok: false, error}, {status});
}

function text(value: unknown, max: number) {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: NextRequest) {
    const body = (await request.json().catch(() => ({}))) as Body;
    if (!body.captureId || !UUID.test(body.captureId)) return fail("capture_invalid");
    if (!isShopColor(body.color)) return fail("color_invalid");
    const size = text(body.size, 6);
    const quantity = Math.floor(Number(body.quantity ?? 1));
    const s = body.shipping ?? {};
    const shipping = {
        full_name: text(s.full_name, 120),
        line1: text(s.line1, 200),
        line2: text(s.line2, 200),
        city: text(s.city, 120),
        region: text(s.region, 120),
        postcode: text(s.postcode, 20),
        country_code: text(s.country_code, 2).toUpperCase(),
        phone: text(s.phone, 40),
        email: text(s.email, 200).toLowerCase()
    };
    if (shipping.full_name.length < 2 || shipping.line1.length < 2 || !shipping.city || !/^[A-Z]{2}$/.test(shipping.country_code)
        || shipping.phone.length < 5 || !EMAIL.test(shipping.email)) {
        return fail("shipping_invalid");
    }

    const service = createSupabaseServiceClient();
    if (!service) return fail("not_configured", 503);
    if (!stripeConfigured()) return fail("payments_not_configured", 503);

    let buyerId: string | null = null;
    try {
        const {data} = (await createSupabaseServerClient()?.auth.getUser()) ?? {data: null};
        buyerId = data?.user?.id ?? null;
    } catch {
        buyerId = null;
    }

    const {data: order, error} = await service.rpc("merch_create_order_v1", {
        p_capture_id: body.captureId,
        p_color: body.color,
        p_size: size,
        p_quantity: quantity,
        p_buyer_user_id: buyerId,
        p_shipping: shipping
    });
    if (error || !order) {
        const message = error?.message ?? "order_failed";
        if (message.includes("feature_paused")) return fail("coming_soon", 403);
        const known = ["merch_not_for_sale", "merch_color_invalid", "merch_size_invalid", "merch_country_not_shipped", "merch_quantity_invalid"].find((k) => message.includes(k));
        return fail(known ?? "order_failed", known ? 400 : 500);
    }

    const o = order as {order_id: string; order_number: number; currency_code: string; unit_price_minor: number; discount_minor: number; shipping_minor: number; total_minor: number};
    const {data: product} = await service.rpc("merch_product_v1", {p_capture_id: body.captureId});
    const p = (product ?? {}) as {species_name?: string; username?: string; mockups?: Record<string, string>};
    const site = getSiteUrl().replace(/\/$/, "");
    const prefix = body.locale && body.locale !== "en" ? `/${body.locale}` : "";
    try {
        const session = await createMerchCheckoutSession({
            orderId: o.order_id,
            orderNumber: o.order_number,
            currency: o.currency_code,
            itemName: `${p.species_name ?? "AnimalDex"} Dex Entry tee (${body.color}, ${size})`,
            itemDescription: p.username ? `Photo by @${p.username}` : "AnimalDex",
            imageUrl: mockupUrl(getSupabaseUrl() ?? "", p.mockups?.[body.color]),
            unitAmountMinor: o.unit_price_minor - Math.floor(o.discount_minor / Math.max(1, quantity)),
            quantity,
            shippingMinor: o.shipping_minor,
            email: shipping.email,
            successUrl: `${site}${prefix}/shop/${body.captureId}?order=${o.order_id}&paid=1`,
            cancelUrl: `${site}${prefix}/shop/${body.captureId}`
        });
        return NextResponse.json({ok: true, url: session.url, orderId: o.order_id});
    } catch (problem) {
        return fail(problem instanceof Error ? problem.message.slice(0, 120) : "checkout_failed", 502);
    }
}
