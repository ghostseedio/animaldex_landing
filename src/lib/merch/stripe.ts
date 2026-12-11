import "server-only";
import {createHmac, timingSafeEqual} from "crypto";

/**
 * Minimal Stripe REST helpers for the T-shirt shop (no SDK dependency). Paddle, which sells the site's digital
 * products, does not allow physical goods, so tees use Stripe Checkout. Needs STRIPE_SECRET_KEY and
 * STRIPE_MERCH_WEBHOOK_SECRET; without them checkout answers 503 and nothing is charged.
 */

export function stripeConfigured() {
    return Boolean(process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_MERCH_WEBHOOK_SECRET?.trim());
}

function form(params: Record<string, string | number | undefined>) {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined) body.append(key, String(value));
    return body;
}

export type MerchCheckoutInput = {
    orderId: string;
    orderNumber: number;
    currency: string;
    itemName: string;
    itemDescription: string;
    imageUrl: string | null;
    unitAmountMinor: number;
    quantity: number;
    shippingMinor: number;
    email: string;
    successUrl: string;
    cancelUrl: string;
};

export async function createMerchCheckoutSession(input: MerchCheckoutInput): Promise<{id: string; url: string}> {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) throw new Error("stripe_not_configured");
    const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/x-www-form-urlencoded",
            "Idempotency-Key": `merch-order:${input.orderId}`
        },
        body: form({
            mode: "payment",
            client_reference_id: input.orderId,
            customer_email: input.email,
            success_url: input.successUrl,
            cancel_url: input.cancelUrl,
            "line_items[0][quantity]": input.quantity,
            "line_items[0][price_data][currency]": input.currency.toLowerCase(),
            "line_items[0][price_data][unit_amount]": input.unitAmountMinor,
            "line_items[0][price_data][product_data][name]": input.itemName,
            "line_items[0][price_data][product_data][description]": input.itemDescription,
            ...(input.imageUrl ? {"line_items[0][price_data][product_data][images][0]": input.imageUrl} : {}),
            "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
            "shipping_options[0][shipping_rate_data][display_name]": "Tracked post",
            "shipping_options[0][shipping_rate_data][fixed_amount][amount]": input.shippingMinor,
            "shipping_options[0][shipping_rate_data][fixed_amount][currency]": input.currency.toLowerCase(),
            "metadata[merch_order_id]": input.orderId,
            "metadata[merch_order_number]": input.orderNumber,
            "payment_intent_data[metadata][merch_order_id]": input.orderId
        })
    });
    const body = (await response.json().catch(() => ({}))) as {id?: string; url?: string; error?: {message?: string}};
    if (!response.ok || !body.id || !body.url) throw new Error(`stripe_checkout_failed: ${body.error?.message ?? response.status}`);
    return {id: body.id, url: body.url};
}

/** Verifies a Stripe-Signature header (v1 scheme, 5-minute tolerance). */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, now = Date.now()): boolean {
    if (!header) return false;
    const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]).filter((p) => p.length === 2));
    const timestamp = Number(parts.t);
    if (!Number.isFinite(timestamp) || Math.abs(now / 1000 - timestamp) > 300) return false;
    const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
    const candidates = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
    return candidates.some((sig) => sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
}

/**
 * The item's net revenue (commission base): item subtotal after discounts, minus its share of the card fee.
 * Fee estimate = MERCH_FEE_BPS (default 290 = 2.9%) of the total + MERCH_FEE_FIXED_MINOR (default 30), pro rata.
 * Taxes are not in the subtotal (Stripe adds them on top when Stripe Tax is on).
 */
export function itemNetMinor(amountSubtotal: number, amountTotal: number): number {
    const bps = Number(process.env.MERCH_FEE_BPS ?? 290);
    const fixed = Number(process.env.MERCH_FEE_FIXED_MINOR ?? 30);
    const fee = Math.round((amountTotal * bps) / 10000) + fixed;
    const share = amountTotal > 0 ? Math.round((fee * amountSubtotal) / amountTotal) : 0;
    return Math.max(0, amountSubtotal - share);
}
