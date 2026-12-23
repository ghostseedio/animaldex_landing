import {NextResponse} from "next/server";
import {createSupabaseServiceClient} from "@/lib/supabase/server";
import {DEATH_FILM_BUCKET, DEATH_FILM_KINDS, isFilmEventId} from "@/lib/survival-moment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Asked for at most, waiting at once: the job films a few at a time. */
const WAITING = 100;
/** The scene films only what the public log still holds. */
const OLDEST_MS = 30 * 86_400_000;

/**
 * POST {id}: someone opened a moment with no film yet; it goes to the front of the films' job (a marker by event id in the
 * films' bucket, nothing about who asked). Only an event that can be filmed, of an animal that is somebody's. Answers
 * {asked}, and `none` when there will be no film; it never says whose animal it is.
 */
export async function POST(request: Request) {
    const no = (status: number) => NextResponse.json({asked: false, ...(status === 404 || status === 400 ? {none: true} : {})}, {status, headers: {"Cache-Control": "no-store"}});
    const body = await request.json().catch(() => null) as {id?: unknown} | null;
    const id = String(body?.id ?? "");
    if (!isFilmEventId(id)) return no(400);
    const supabase = createSupabaseServiceClient();
    if (!supabase) return no(503);
    const {data: event} = await supabase.from("voyage_events").select("id,kind,at,animal_id,other_animal_id").eq("id", id).maybeSingle();
    if (!event || !DEATH_FILM_KINDS.has(event.kind) || Date.now() - Date.parse(event.at) > OLDEST_MS) return no(404);
    const cast = [event.animal_id, event.other_animal_id].filter(Boolean);
    const {data: owned} = await supabase.from("voyage_animals").select("id").in("id", cast).not("owner_user_id", "is", null).limit(1);
    if (!owned?.length) return no(404);
    const files = supabase.storage.from(DEATH_FILM_BUCKET);
    // (Tried and given up by the job: some acts cannot be shown.)
    const {data: none} = await files.list("deaths/none", {limit: 1, search: `${id}.json`});
    if (none?.some((file) => file.name === `${id}.json`)) return no(404);
    const {data: waiting} = await files.list("deaths/requests", {limit: WAITING});
    if ((waiting?.length ?? 0) >= WAITING) return no(429);
    const {error} = await files.upload(`deaths/requests/${id}.json`, JSON.stringify({id}), {contentType: "application/json", upsert: true});
    if (error) {
        console.warn("[survival] a film could not be asked for", error.message.slice(0, 200));
        return no(503);
    }
    return NextResponse.json({asked: true}, {headers: {"Cache-Control": "no-store"}});
}
