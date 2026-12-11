import {NextRequest, NextResponse} from "next/server";
import {itemNetMinor, verifyStripeSignature} from "@/lib/merch/stripe";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe webhook for T-shirt orders. Subscribe it to checkout.session.completed (and
 * checkout.session.async_payment_succeeded). Marks the order paid once (merch_mark_order_paid_v1 is idempotent),
 * stores the item's net revenue (the commission base) and queues the confirmation e-mail. Refunds are recorded by an
 * admin in /admin/merch (a refund after the commission posted needs an earnings adjustment first).
 */
type Session = {
    id: string;
    payment_status?: string;
    amount_total?: number;
    amount_subtotal?: number;
    metadata?: Record<string, string>;
    client_reference_id?: string;
};

export async function POST(request: NextRequest) {
    const secret = process.env.STRIPE_MERCH_WEBHOOK_SECRET?.trim();
    if (!secret) return NextResponse.json({error: "not_configured"}, {status: 503});
    const payload = await request.text();
    if (!verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret)) {
        return NextResponse.json({error: "bad_signature"}, {status: 400});
    }
    const event = JSON.parse(payload) as {type?: string; data?: {object?: Session}};
    if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
        return NextResponse.json({ok: true, ignored: event.type});
    }
    const session = event.data?.object;
    const orderId = session?.metadata?.merch_order_id ?? session?.client_reference_id;
    if (!session || !orderId) return NextResponse.json({ok: true, ignored: "not_merch"});
    if (session.payment_status !== "paid") return NextResponse.json({ok: true, waiting: session.payment_status});

    const service = createSupabaseServiceClient();
    if (!service) return NextResponse.json({error: "not_configured"}, {status: 503});
    const total = session.amount_total ?? 0;
    const subtotal = session.amount_subtotal ?? total;
    const {data, error} = await service.rpc("merch_mark_order_paid_v1", {
        p_order_id: orderId,
        p_provider: "stripe",
        p_payment_ref: session.id,
        p_amount_paid_minor: total,
        p_item_net_minor: itemNetMinor(subtotal, total)
    });
    // 500 makes Stripe retry; an underpaid order is recorded with a note and needs a human.
    if (error) return NextResponse.json({error: error.message}, {status: error.message.includes("merch_underpaid") ? 200 : 500});
    return NextResponse.json({ok: true, result: data});
}
