import {createHmac} from "node:crypto";
import {NextRequest, NextResponse} from "next/server";
import {getMerchProduct} from "@/data/merch-shop";
import {checkRateLimit, getRequestIdentifier} from "@/lib/rate-limit";
import {isShopColor} from "@/lib/merch/shop";
import {getSupabaseServiceKey} from "@/lib/supabase-http";
import {createSupabaseServerClient, createSupabaseServiceClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/shop/notify — "Notify me when the T-shirts launch" (the shop opens as Coming soon, owner 12-11).
 * Honeypot + a per-IP limit here, then the service-role-only RPC merch_waitlist_join_v1 (app repo migration
 * 20270126130000), which validates again and rate-limits per IP hash / email / overall. Only a salted HASH of the IP is
 * passed on. Until that migration is applied the RPC does not exist and this answers 503 so the form says "Try again later".
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];

type Body = {email?: unknown; captureId?: unknown; color?: unknown; size?: unknown; locale?: unknown; website?: unknown};

function reply(ok: boolean, error: string | null, status: number) {
    return NextResponse.json(ok ? {ok: true} : {ok: false, error}, {status, headers: {"Cache-Control": "private, no-store"}});
}

function text(value: unknown, max: number) {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function ipHash(ip: string) {
    const salt = process.env.MERCH_WAITLIST_SALT || getSupabaseServiceKey() || "animaldex-merch-waitlist";
    return createHmac("sha256", salt).update(ip).digest("hex").slice(0, 32);
}

export async function POST(request: NextRequest) {
    const body = (await request.json().catch(() => ({}))) as Body;

    // Honeypot: a real visitor never fills the hidden field. Pretend it worked so bots learn nothing.
    if (text(body.website, 200)) return reply(true, null, 200);

    const email = text(body.email, 254).toLowerCase();
    if (email.length < 5 || !EMAIL.test(email)) return reply(false, "email_invalid", 400);

    const ip = getRequestIdentifier(request);
    if (!checkRateLimit(`merch-notify:${ip}`, 8, 10 * 60 * 1000).allowed) return reply(false, "rate_limited", 429);

    const color = text(body.color, 12).toLowerCase();
    if (color && !isShopColor(color)) return reply(false, "color_invalid", 400);
    const size = text(body.size, 4).toUpperCase();
    if (size && !SIZES.includes(size)) return reply(false, "size_invalid", 400);
    const captureId = text(body.captureId, 40);
    if (captureId && !UUID.test(captureId)) return reply(false, "capture_invalid", 400);
    const locale = text(body.locale, 12);

    const service = createSupabaseServiceClient();
    if (!service) return reply(false, "not_configured", 503);

    // A product the visitor is looking at: take its id and name from the shop data, never from the browser.
    let productId: string | null = null;
    let label: string | null = null;
    if (captureId) {
        const product = await getMerchProduct(captureId);
        if (product) {
            productId = product.product_id;
            label = product.species_name;
        }
    }

    // A signed-in visitor's account is attached (so the list can be matched to people later); signed out is fine.
    let userId: string | null = null;
    try {
        const {data} = (await createSupabaseServerClient()?.auth.getUser()) ?? {data: null};
        userId = data?.user?.id ?? null;
    } catch {
        userId = null;
    }

    const {error} = await service.rpc("merch_waitlist_join_v1", {
        p_email: email,
        p_product_id: productId,
        p_product_label: label,
        p_colour: color || null,
        p_size: size || null,
        p_user_id: userId,
        p_ip_hash: ipHash(ip),
        p_locale: locale || null,
        p_source: "merch"
    });
    if (error) {
        const message = `${error.code ?? ""} ${error.message ?? ""}`;
        if (message.includes("rate_limited")) return reply(false, "rate_limited", 429);
        if (message.includes("email_invalid")) return reply(false, "email_invalid", 400);
        if (message.includes("colour_invalid") || message.includes("size_invalid")) return reply(false, "choice_invalid", 400);
        // Function not there yet (migration not applied) or the database is unavailable.
        return reply(false, "not_ready", 503);
    }
    return reply(true, null, 200);
}
