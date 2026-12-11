import {timingSafeEqual} from "crypto";
import {NextRequest, NextResponse} from "next/server";
import {getSiteUrl} from "@/lib/site";
import {sendResendEmail} from "@/lib/support";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Sends the T-shirt order e-mails queued in merch_email_outbox (order confirmed, shipped with tracking, delivered,
 * refunded) through Resend; the outbox id is the idempotency key. Run every 10 minutes from the VM timer with the
 * other crons: POST with `Authorization: Bearer $CRON_SECRET`.
 */
type Row = {id: string; order_id: string; kind: string; to_email: string; payload: Record<string, unknown> | null; attempts: number};

function authorized(request: NextRequest) {
    const secret = process.env.CRON_SECRET?.trim();
    const header = request.headers.get("authorization")?.trim() ?? "";
    if (!secret) return false;
    const expected = Buffer.from(`Bearer ${secret}`);
    const actual = Buffer.from(header);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function escape(value: string) {
    return value.replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c] ?? c);
}

function renderMerchEmail(kind: string, payload: Record<string, unknown>, siteUrl: string): {subject: string; text: string} | null {
    const n = String(payload.order_number ?? "");
    const tracking = [payload.carrier, payload.tracking_number].filter(Boolean).join(" ");
    const link = typeof payload.tracking_url === "string" && payload.tracking_url ? `\n${payload.tracking_url}` : "";
    switch (kind) {
        case "order_confirmed":
            return {subject: `Your AnimalDex tee, order #${n}`, text: `Thank you! Your order #${n} is in. We print each tee to order and e-mail you when it ships.\n\nEvery animal has a lesson.\n${siteUrl}/shop`};
        case "order_shipped":
            return {subject: `Your AnimalDex tee is on its way (#${n})`, text: `Order #${n} has shipped.${tracking ? `\nTracking: ${tracking}` : ""}${link}\n\nEvery animal has a lesson.`};
        case "order_delivered":
            return {subject: `Delivered: AnimalDex tee #${n}`, text: `Order #${n} was delivered. Enjoy it, and meet the animal in the Ark: ${siteUrl}/ark`};
        case "order_refunded":
            return {subject: `Refund for AnimalDex order #${n}`, text: `We refunded order #${n}. It can take a few days to show on your card.`};
        default:
            return null;
    }
}

export async function POST(request: NextRequest) {
    if (!authorized(request)) return NextResponse.json({error: "unauthorized"}, {status: 401});
    const service = createSupabaseServiceClient();
    if (!service) return NextResponse.json({error: "Supabase is not configured."}, {status: 503});
    if (!process.env.RESEND_API_KEY?.trim()) return NextResponse.json({error: "RESEND_API_KEY is not set."}, {status: 503});
    const email = process.env.SUPPORT_FROM_EMAIL?.trim() || "support@animaldex.app";
    const siteUrl = getSiteUrl().replace(/\/$/, "");

    const {data, error} = await service
        .from("merch_email_outbox")
        .select("id, order_id, kind, to_email, payload, attempts")
        .is("sent_at", null)
        .lt("attempts", 8)
        .order("created_at")
        .limit(50);
    if (error) return NextResponse.json({error: error.message}, {status: 500});

    const results: {id: string; outcome: string}[] = [];
    for (const row of (data ?? []) as Row[]) {
        const mail = renderMerchEmail(row.kind, row.payload ?? {}, siteUrl);
        if (!mail) {
            await service.from("merch_email_outbox").update({attempts: 99, last_error: `unknown_kind:${row.kind}`}).eq("id", row.id);
            results.push({id: row.id, outcome: "skipped"});
            continue;
        }
        try {
            await sendResendEmail({
                from: `AnimalDex <${email}>`,
                replyTo: email,
                to: row.to_email,
                subject: mail.subject,
                text: mail.text,
                html: `<p>${escape(mail.text).replace(/\n/g, "<br>")}</p>`,
                idempotencyKey: `merch-email:${row.id}`
            });
            await service.from("merch_email_outbox").update({sent_at: new Date().toISOString(), attempts: row.attempts + 1}).eq("id", row.id);
            results.push({id: row.id, outcome: "sent"});
        } catch (problem) {
            await service.from("merch_email_outbox").update({attempts: row.attempts + 1, last_error: problem instanceof Error ? problem.message.slice(0, 300) : "send_failed"}).eq("id", row.id);
            results.push({id: row.id, outcome: "failed"});
        }
    }
    return NextResponse.json({ok: true, results});
}
