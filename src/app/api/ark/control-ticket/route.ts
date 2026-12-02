import {NextResponse} from "next/server";
import {liveDev, liveDevUser, ticketAnswer} from "@/lib/ark-live-config";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST `{animalId}`: a control ticket for one of the signed-in reader's own animals (contract §2, §5; lane PC-WEB-UI),
 * minted by M1's `voyage_control_ticket_v1` with the reader's own token, answered in camelCase:
 * `{ok: true, ticket, expiresAt, island, animalId}` or `{ok: false, reason}` with the RPC's reason (`off`, `not_yours`,
 * `age`, `age_needed`, `egg`, ... `rate`, `no_key`). The ticket carries the user's id: it is never logged, and goes to
 * ark-control only in the first `control` frame.
 *
 * `getUser()` first; a cross-site request is refused (403 `cross_site`); signed out 401 `signed_out`; a body without an
 * animal uuid 400 `bad_request`.
 *
 * Development only: `ARK_LIVE_DEV=1` (`lib/ark-live-config.ts` liveDev) mints from a local ark-control's `/dev/ticket`
 * (its memory store) for the signed-in reader, with the body's `slug`, `zone` and `island`, so production's switch stays
 * off. With `ARK_LIVE_DEV_USER` as well, a signed-out localhost mints as that stand-in reader.
 */
export async function POST(request: Request) {
    if (request.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ok: false, reason: "cross_site"}, {status: 403, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    const signed = supabase ? (await supabase.auth.getUser().catch(() => null))?.data.user ?? null : null;
    const devUser = signed ? null : liveDevUser();
    const user = signed ?? (devUser ? {id: devUser} : null);
    if (!supabase || !user) return NextResponse.json({ok: false, reason: "signed_out"}, {status: 401, headers: HEADERS});
    const body = (await request.json().catch(() => null)) as {animalId?: unknown; slug?: unknown; zone?: unknown; island?: unknown} | null;
    const animalId = typeof body?.animalId === "string" && UUID.test(body.animalId) ? body.animalId.toLowerCase() : null;
    if (!animalId) return NextResponse.json({ok: false, reason: "bad_request"}, {status: 400, headers: HEADERS});

    if (liveDev()) {
        const text = (value: unknown, fallback: string) => (typeof value === "string" && /^[a-z0-9-]{1,60}$/.test(value) ? value : fallback);
        const query = new URLSearchParams({user: user.id, animal: animalId, slug: text(body?.slug, "red-fox"), zone: text(body?.zone, "grassland"), island: text(body?.island, "wild")});
        const minted = await fetch(`http://127.0.0.1:8787/dev/ticket?${query}`, {cache: "no-store"})
            .then((response) => response.json() as Promise<Record<string, unknown>>)
            .catch(() => null);
        if (!minted?.ok || typeof minted.ticket !== "string") return NextResponse.json({ok: false, reason: typeof minted?.reason === "string" ? minted.reason : "off"}, {headers: HEADERS});
        return NextResponse.json({ok: true, ticket: minted.ticket, expiresAt: String(minted.expires_at ?? ""), island: query.get("island"), animalId}, {headers: HEADERS});
    }

    if (!signed) return NextResponse.json({ok: false, reason: "signed_out"}, {status: 401, headers: HEADERS});
    const {data, error} = await supabase.rpc("voyage_control_ticket_v1", {p_animal_id: animalId});
    if (error) return NextResponse.json({ok: false, reason: "off"}, {headers: HEADERS});
    return NextResponse.json(ticketAnswer(data), {headers: HEADERS});
}
