import {NextRequest, NextResponse} from "next/server";
import {waitlistCsv, type WaitlistRow} from "@/lib/merch/waitlist-csv";
import {resolveAdminActor} from "@/lib/support-admin-auth";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * T-shirt shop operator tools (migration 20270126120000), service role only:
 *   orders    latest orders with their private shipping rows (self-fulfilment: the owner prints and posts them)
 *   status    merch_admin_set_order_status_v1: paid → printing → shipped (tracking required) → delivered, or refunded
 *   review    tees waiting for a human (face check not run) + recently skipped
 *   product   merch_admin_set_product_status_v1: approve (live) / hide
 *   waitlist  "Notify me" list counts (merch_waitlist_summary_v1, migration 20270126130000); available:false until applied
 *   waitlist_csv  the whole list as a CSV download
 */
type Body = {
    action?: "orders" | "status" | "review" | "product" | "waitlist" | "waitlist_csv";
    orderId?: string;
    status?: string;
    carrier?: string;
    trackingNumber?: string;
    trackingUrl?: string;
    note?: string;
    productId?: string;
    productStatus?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(message: string, status = 400) {
    return NextResponse.json({ok: false, error: message}, {status});
}

export async function POST(request: NextRequest) {
    const actor = await resolveAdminActor(request.cookies);
    if (!actor.authorized) return fail("Unauthorized", 401);
    const service = createSupabaseServiceClient();
    if (!service) return fail("Supabase service role is not configured.", 500);
    const actorName = actor.email ?? "shared-password";
    const body = (await request.json().catch(() => ({}))) as Body;

    switch (body.action ?? "orders") {
        case "orders": {
            const {data, error} = await service
                .from("merch_orders")
                .select("id, order_number, status, color, size, quantity, currency_code, total_minor, discount_minor, is_own_purchase, commission_minor, buyer_email, carrier, tracking_number, tracking_url, created_at, paid_at, shipped_at, delivered_at, admin_note, product:merch_products(capture_id, files), shipping:merch_order_shipping(*)")
                .neq("status", "pending_payment")
                .order("created_at", {ascending: false})
                .limit(200);
            if (error) return fail(error.message, 500);
            return NextResponse.json({ok: true, orders: data ?? []});
        }
        case "status": {
            if (!body.orderId || !UUID.test(body.orderId) || !body.status) return fail("orderId and status are required.");
            const {data, error} = await service.rpc("merch_admin_set_order_status_v1", {
                p_order_id: body.orderId,
                p_status: body.status,
                p_carrier: body.carrier ?? null,
                p_tracking_number: body.trackingNumber ?? null,
                p_tracking_url: body.trackingUrl ?? null,
                p_note: `${actorName}: ${body.status}${body.note ? ` (${body.note})` : ""}`
            });
            if (error) return fail(error.message);
            return NextResponse.json({ok: true, result: data});
        }
        case "review": {
            const {data, error} = await service
                .from("merch_products")
                .select("id, capture_id, status, status_reason, face_check, capture_grade, photo_crop_long_edge, effective_dpi, files, rendered_at")
                .in("status", ["review", "skipped"])
                .order("rendered_at", {ascending: false})
                .limit(100);
            if (error) return fail(error.message, 500);
            return NextResponse.json({ok: true, products: data ?? []});
        }
        case "product": {
            if (!body.productId || !UUID.test(body.productId) || !body.productStatus) return fail("productId and productStatus are required.");
            const {error} = await service.rpc("merch_admin_set_product_status_v1", {
                p_product_id: body.productId,
                p_status: body.productStatus,
                p_reason: `${actorName}`
            });
            if (error) return fail(error.message);
            return NextResponse.json({ok: true});
        }
        case "waitlist": {
            const {data, error} = await service.rpc("merch_waitlist_summary_v1");
            // Not applied yet: the page says so instead of failing.
            if (error) return NextResponse.json({ok: true, available: false, summary: null});
            return NextResponse.json({ok: true, available: true, summary: data});
        }
        case "waitlist_csv": {
            const rows: WaitlistRow[] = [];
            for (let page = 0; page < 100; page += 1) {
                const {data, error} = await service
                    .from("merch_waitlist")
                    .select("email, product_label, product_id, colour, size, user_id, source, locale, created_at, updated_at")
                    .order("created_at", {ascending: true})
                    .order("id", {ascending: true})
                    .range(page * 1000, page * 1000 + 999);
                if (error) return fail(error.message, 500);
                rows.push(...((data ?? []) as WaitlistRow[]));
                if ((data ?? []).length < 1000) break;
            }
            return new NextResponse(waitlistCsv(rows), {
                headers: {
                    "Content-Type": "text/csv; charset=utf-8",
                    "Content-Disposition": `attachment; filename="merch-waitlist-${new Date().toISOString().slice(0, 10)}.csv"`,
                    "Cache-Control": "private, no-store"
                }
            });
        }
        default:
            return fail("Unknown action.");
    }
}
