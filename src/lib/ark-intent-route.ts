/**
 * `/api/ark/intent`, the testable half: the cross-site guard, `getUser`, then the RPC under the reader's own JWT, as
 * `api/ark/control-ticket` does. The database makes every decision (ownership, age, caps, the live-steering lock);
 * this only checks the request's shape and the `bond_chat_intents` switch.
 */

import {isAppFeatureOn, type AppFeatureFlags} from "@/lib/app-feature-flags";
import {isAskIntentName} from "@/lib/ask-animaldex/intent-chip";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Client = {
    auth: {getUser: () => Promise<{data: {user: {id: string} | null}}>};
    rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: unknown}>;
};

export type ArkIntentDeps = {client: Client | null; flags: () => Promise<AppFeatureFlags>};
export type ArkIntentAnswer = {status: number; body: unknown};

const refuse = (status: number, code: string, reason: string): ArkIntentAnswer => ({status, body: {ok: false, code, reason}});

async function gate(request: Request, deps: ArkIntentDeps): Promise<ArkIntentAnswer | {client: Client}> {
    if (request.headers.get("sec-fetch-site") === "cross-site") return refuse(403, "not_here", "cross_site");
    const {client} = deps;
    const user = client ? (await client.auth.getUser().catch(() => null))?.data.user ?? null : null;
    if (!client || !user) return refuse(401, "not_here", "signed_out");
    if (!isAppFeatureOn(await deps.flags(), "bond_chat_intents")) return refuse(200, "not_now", "off");
    return {client};
}

export async function arkIntentPost(request: Request, deps: ArkIntentDeps): Promise<ArkIntentAnswer> {
    const gated = await gate(request, deps);
    if (!("client" in gated)) return gated;
    const body = (await request.json().catch(() => null)) as {capture_id?: unknown; intent?: unknown; request_id?: unknown} | null;
    const capture = typeof body?.capture_id === "string" && UUID.test(body.capture_id) ? body.capture_id.toLowerCase() : null;
    const requestId = typeof body?.request_id === "string" && UUID.test(body.request_id) ? body.request_id.toLowerCase() : null;
    const intent = body?.intent;
    if (!capture || !requestId || !isAskIntentName(intent)) return refuse(400, "not_now", "bad_request");
    const {data, error} = await gated.client.rpc("voyage_chat_intent_put_v1", {p_capture: capture, p_intent: intent, p_request: requestId});
    // The database's error text is never passed on; the chip offers the tap again.
    if (error || !data || typeof data !== "object") return refuse(200, "retry", "lock");
    return {status: 200, body: data};
}

export async function arkIntentGet(request: Request, deps: ArkIntentDeps): Promise<ArkIntentAnswer> {
    const gated = await gate(request, deps);
    if (!("client" in gated)) return gated;
    const raw = new URL(request.url).searchParams.get("capture_id") ?? "";
    if (!UUID.test(raw)) return refuse(400, "not_now", "bad_request");
    const {data, error} = await gated.client.rpc("voyage_chat_intents_for_v1", {p_capture: raw.toLowerCase()});
    if (error) return refuse(200, "retry", "lock");
    return {status: 200, body: {ok: true, intents: Array.isArray(data) ? data : (data as {intents?: unknown} | null)?.intents ?? []}};
}
